import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import {
  computeMachineryMonthBasis,
  getMachineGroupKey,
  getMachineGroupLabel,
  resolveMachineMonthTerms,
  sortMachinesByEntryDate,
} from "@/lib/domain";
import { getJalaliMonthDays, getMachineryMonthBasisDays, normalizePersian, pad2, parseMonthKey } from "@/lib/jalali";

function colLetter(index0: number): string {
  let n = index0 + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function setFormulaSumRow(ws: XLSX.WorkSheet, rowIdx0: number, firstDataRow1: number, lastDataRow1: number, sumCols0: number[]) {
  if (lastDataRow1 < firstDataRow1) return;
  for (const c of sumCols0) {
    const col = colLetter(c);
    const addr = `${col}${rowIdx0 + 1}`;
    ws[addr] = { t: "n", f: `SUM(${col}${firstDataRow1}:${col}${lastDataRow1})` };
  }
}

function csvCell(v: unknown): string {
  let s = String(v == null ? "" : v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: NextRequest) {
  // ADMIN_HR and PANTRY are strictly forbidden from exporting machinery data
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "SUPERVISOR"]);
  if (error || !user) return error!;
  const isSup = user.role === "SUPERVISOR";

  const monthKey = req.nextUrl.searchParams.get("monthKey") || "1405-08";
  const rawCategory = req.nextUrl.searchParams.get("category") || "LIGHT";
  const allCategories = rawCategory === "ALL";
  const category = rawCategory === "HEAVY" ? "HEAVY" : "LIGHT";
  const ownership = req.nextUrl.searchParams.get("ownership") || "all";
  const unitFilter = req.nextUrl.searchParams.get("unitId") || "all";
  const statusFilter = req.nextUrl.searchParams.get("status") || "all";
  const typeFilter = normalizePersian(req.nextUrl.searchParams.get("type") || "").toLowerCase();
  const search = normalizePersian(req.nextUrl.searchParams.get("search") || "").toLowerCase();
  const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const sheet = req.nextUrl.searchParams.get("sheet") || "matrix";
  const includeZero = req.nextUrl.searchParams.get("includeZero") === "true";
  const isLight = category === "LIGHT";
  const basis = isLight ? 12 : 9;

  const [units, machinesRaw, logs, metaRows, machineRateHistory, settings] = await Promise.all([
    prisma.unit.findMany(),
    prisma.machine.findMany({ where: allCategories ? {} : { category } }),
    prisma.machineLog.findMany({ where: { monthKey } }),
    prisma.machineMonthlyMeta.findMany({ where: { monthKey } }),
    isSup ? Promise.resolve([]) : prisma.machineRateHistory.findMany(),
    prisma.systemSetting.findUnique({ where: { id: "default" }, select: { machineryMonthBasis: true } }),
  ]);

  const unitMap = new Map(units.map((u) => [u.id, u.name]));
  const metaMap = new Map(metaRows.map((mr) => [mr.machineId, mr]));
  const { jy, jm } = parseMonthKey(monthKey);
  const daysInM = getJalaliMonthDays(jy, jm);
  const monthBasisDays = getMachineryMonthBasisDays(jy, jm, settings?.machineryMonthBasis);
  const logMap = new Map(logs.map((l) => [`${l.machineId}__${l.jDay}`, l]));
  const activeMachineIds = new Set<string>();
  for (const l of logs) {
    if (l.hours > 0 || l.status === "standby" || l.status === "breakdown" || l.status === "leave") {
      activeMachineIds.add(l.machineId);
    }
  }

  const filteredUnsorted = machinesRaw.filter((m) => {
    if (user.role === "SUPERVISOR" && m.unitId !== user.unitId) return false;
    if (sheet !== "roster" && !includeZero && !activeMachineIds.has(m.id)) return false;
    if (ownership !== "all" && m.ownershipType !== ownership) return false;
    if (unitFilter !== "all" && m.unitId !== unitFilter) return false;
    if (statusFilter === "active" && m.status === "inactive") return false;
    if (statusFilter === "inactive" && m.status !== "inactive") return false;
    if (typeFilter && typeFilter !== "all" && !normalizePersian(m.type).toLowerCase().includes(typeFilter)) return false;
    if (search) {
      const hay = normalizePersian(`${m.code} ${m.type} ${m.ownerName} ${m.operatorName}`).toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  // Transparent automatic numbering by Entry Date (oldest -> newest) grouped by Category & Ownership
  const filtered = sortMachinesByEntryDate(filteredUnsorted);

  // Roster Excel export (for Machinery Management page: ALL Light & Heavy machines grouped & numbered by Entry Date!)
  if (format === "xlsx" && sheet === "roster") {
    const rHeader: (string | number)[] = [
      "ردیف کل",
      "ردیف گروه",
      "گروه (رده / مالکیت)",
      "تاریخ ورود",
      "کد دستگاه",
      "نوع دستگاه",
      "نوع مالکیت",
      "مالک",
      "راننده",
      "واحد",
      "وضعیت",
      "تاریخ تسویه",
    ];
    if (!isSup) {
      rHeader.push("نرخ پایه (ریال)", "شماره شبا");
    }
    const rRows: (string | number)[][] = [rHeader];
    const groupCounters = new Map<string, number>();

    filtered.forEach((m, idx) => {
      const gk = getMachineGroupKey(m.category, m.ownershipType);
      const gIdx = (groupCounters.get(gk) || 0) + 1;
      groupCounters.set(gk, gIdx);
      const ownLbl =
        m.ownershipType === "RENTED"
          ? m.isKeyHandover
            ? "استیجاری (سوئیچ تحویل)"
            : "استیجاری"
          : "شرکتی";
      const line: (string | number)[] = [
        idx + 1,
        gIdx,
        getMachineGroupLabel(m.category, m.ownershipType),
        m.startDate || "—",
        m.code,
        m.type,
        ownLbl,
        m.ownerName || "",
        m.operatorName || "",
        unitMap.get(m.unitId) || "",
        m.status === "inactive" ? "تسویه‌شده" : "فعال",
        m.exitDate || "",
      ];
      if (!isSup) {
        line.push(Math.round(m.unitRate || 0), m.iban || "");
      }
      rRows.push(line);
    });
    const foot: (string | number)[] = ["جمع کل", "", `${filtered.length} دستگاه`, "", "", "", "", "", "", "", "", ""];
    if (!isSup) foot.push(0, "");
    rRows.push(foot);

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(rRows);
    ws["!views"] = [{ RTL: true }];
    if (!isSup) {
      setFormulaSumRow(ws, rRows.length - 1, 2, filtered.length + 1, [12]);
    }
    ws["!cols"] = [
      { wch: 9 }, { wch: 10 }, { wch: 18 }, { wch: 12 }, { wch: 12 }, { wch: 24 },
      { wch: 20 }, { wch: 20 }, { wch: 18 }, { wch: 18 }, { wch: 10 }, { wch: 12 },
      ...(!isSup ? [{ wch: 16 }, { wch: 28 }] : []),
    ];
    XLSX.utils.book_append_sheet(wb, ws, "فهرست کل ماشین‌آلات");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Machinery_Roster_${monthKey}.xlsx"`,
      },
    });
  }

  const header: (string | number)[] = ["ردیف کل", "ردیف گروه", "گروه", "تاریخ ورود", "کد", "نام مالک", "نوع دستگاه", "مالکیت", "واحد"];
  for (let d = 1; d <= 31; d++) header.push(pad2(d));
  header.push(
    "تعداد روز فعال",
    "جمع کل ساعت",
    isLight ? "جمع کارکرد (روز ۱۲ ساعته)" : "معادل روز (۹ ساعته)",
    "نبود کار",
    "نبود دستگاه",
    "تعمیرات",
    "شرایط جوی"
  );
  if (!isSup) {
    header.push(
      `مبنای ماه (${monthBasisDays} روز)`,
      isLight ? "مبلغ واحد روزانه (ریال)" : "مبلغ واحد ساعتی (ریال)",
      `نرخ ماهانه کامل (${monthBasisDays} روز — ریال)`,
      "کسورات (ریال)",
      "مبلغ کل قابل پرداخت (ریال)"
    );
  }
  header.push("توضیحات");

  const dayTotals = new Array<number>(32).fill(0);
  let gA = 0, gH = 0, gEq = 0, gDed = 0, gPay = 0;
  let gNW = 0, gUN = 0, gRP = 0, gWT = 0;
  const rows: (string | number)[][] = [header];
  const groupCounters = new Map<string, number>();

  filtered.forEach((m, idx) => {
    const gk = getMachineGroupKey(m.category, m.ownershipType);
    const gIdx = (groupCounters.get(gk) || 0) + 1;
    groupCounters.set(gk, gIdx);

    let sH = 0, aD = 0, cNW = 0, cUN = 0, cRP = 0, cWT = 0;
    const ownLbl =
      m.ownershipType === "RENTED"
        ? m.isKeyHandover
          ? "استیجاری (سوئیچ تحویل)"
          : "استیجاری"
        : "شرکتی";
    const line: (string | number)[] = [
      idx + 1,
      gIdx,
      getMachineGroupLabel(m.category, m.ownershipType),
      m.startDate || "—",
      m.code,
      m.ownerName || m.operatorName || "",
      m.type,
      ownLbl,
      unitMap.get(m.unitId) || "",
    ];
    for (let d = 1; d <= 31; d++) {
      const c = logMap.get(`${m.id}__${d}`);
      if (!c || d > daysInM) {
        line.push("");
        continue;
      }
      if (c.stopNoWork) cNW++;
      if (c.stopUnavailable) cUN++;
      if (c.stopRepair) cRP++;
      if (c.stopWeather) cWT++;

      if (c.status === "standby") line.push("ا");
      else if (c.status === "leave") line.push("مر");
      else if (c.status === "breakdown") line.push("خ");
      else if (c.hours > 0) {
        line.push(c.hours);
        sH += c.hours;
        dayTotals[d] += c.hours;
        aD++;
      } else line.push("");
    }
    const meta = metaMap.get(m.id);
    const metaMapByKey = new Map(metaRows.map((mr) => [`${mr.machineId}__${mr.monthKey}`, mr]));
    const terms = isSup
      ? { unitRate: 0, deduction: 0, note: "" }
      : resolveMachineMonthTerms(m, metaMapByKey, monthKey, machineRateHistory);
    const rate = terms.unitRate;
    const ded = terms.deduction;
    const note = meta ? meta.note : monthKey === "1405-08" ? m.monthNote : "";
    const eqDays = Math.round((sH / basis) * 100) / 100;
    const payable = isLight ? Math.round(eqDays * rate - ded) : Math.round(sH * rate - ded);
    gA += aD; gH += sH; gEq += eqDays; gDed += ded; gPay += payable;
    gNW += cNW; gUN += cUN; gRP += cRP; gWT += cWT;
    line.push(aD, sH, eqDays, cNW, cUN, cRP, cWT);
    if (!isSup) {
      const mBasis = computeMachineryMonthBasis({
        monthKey,
        category: m.category,
        unitRate: rate,
        machineryMonthBasis: settings?.machineryMonthBasis,
      });
      line.push(mBasis.monthBasisDays, rate, mBasis.monthlyFullRate, ded, payable);
    }
    line.push(note || "");
    rows.push(line);
  });

  const foot: (string | number)[] = ["جمع کل دوره", "", "", "", "", "", `${filtered.length} دستگاه`, "", ""];
  for (let d = 1; d <= 31; d++) foot.push(dayTotals[d] || 0);
  foot.push(gA, gH, Math.round(gEq * 100) / 100, gNW, gUN, gRP, gWT);
  if (!isSup) {
    foot.push(monthBasisDays, "-", "-", gDed, gPay);
  }
  foot.push("");
  rows.push(foot);

  if (format === "xlsx") {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!views"] = [{ RTL: true }];
    // Real Excel SUM formulas for day columns (9..39), stats (40..46), and deductions/payable (50, 51)
    const sumCols: number[] = [];
    for (let c = 9; c <= 46; c++) sumCols.push(c);
    if (!isSup) sumCols.push(50, 51);
    setFormulaSumRow(ws, rows.length - 1, 2, filtered.length + 1, sumCols);
    XLSX.utils.book_append_sheet(wb, ws, isLight ? "روکش سبک" : "روکش سنگین");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Rookesh_${category}_${monthKey}.xlsx"`,
      },
    });
  }

  const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="Rookesh_${category}_${monthKey}.csv"`,
    },
  });
}
