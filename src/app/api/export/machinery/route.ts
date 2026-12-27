import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { resolveMachineMonthTerms } from "@/lib/domain";
import { getDaysInJalaliMonth, normalizePersian, pad2, parseMonthKey } from "@/lib/jalali";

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
  const category = req.nextUrl.searchParams.get("category") === "HEAVY" ? "HEAVY" : "LIGHT";
  const ownership = req.nextUrl.searchParams.get("ownership") || "all";
  const unitFilter = req.nextUrl.searchParams.get("unitId") || "all";
  const typeFilter = normalizePersian(req.nextUrl.searchParams.get("type") || "").toLowerCase();
  const search = normalizePersian(req.nextUrl.searchParams.get("search") || "").toLowerCase();
  const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const includeZero = req.nextUrl.searchParams.get("includeZero") === "true";
  const isLight = category === "LIGHT";
  const basis = isLight ? 12 : 9;

  const [units, machines, logs, metaRows, machineRateHistory] = await Promise.all([
    prisma.unit.findMany(),
    prisma.machine.findMany({ where: { category }, orderBy: [{ ownershipType: "asc" }, { code: "asc" }] }),
    prisma.machineLog.findMany({ where: { monthKey } }),
    prisma.machineMonthlyMeta.findMany({ where: { monthKey } }),
    isSup ? Promise.resolve([]) : prisma.machineRateHistory.findMany(),
  ]);

  const unitMap = new Map(units.map((u) => [u.id, u.name]));
  const metaMap = new Map(metaRows.map((mr) => [mr.machineId, mr]));
  const { jy, jm } = parseMonthKey(monthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const logMap = new Map(logs.map((l) => [`${l.machineId}__${l.jDay}`, l]));
  const activeMachineIds = new Set<string>();
  for (const l of logs) {
    if (l.hours > 0 || l.status === "standby" || l.status === "breakdown") {
      activeMachineIds.add(l.machineId);
    }
  }

  const filtered = machines.filter((m) => {
    // STRICT RBAC: Supervisor may ONLY export their own unit's machinery
    if (user.role === "SUPERVISOR" && m.unitId !== user.unitId) return false;
    if (!includeZero && !activeMachineIds.has(m.id)) return false;
    if (ownership !== "all" && m.ownershipType !== ownership) return false;
    if (unitFilter !== "all" && m.unitId !== unitFilter) return false;
    if (typeFilter && typeFilter !== "all" && !normalizePersian(m.type).toLowerCase().includes(typeFilter)) return false;
    if (search) {
      const hay = normalizePersian(`${m.code} ${m.type} ${m.ownerName} ${m.operatorName}`).toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const header: (string | number)[] = ["ردیف", "کد", "نام مالک", "نوع دستگاه", "مالکیت", "واحد"];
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
      isLight ? "مبلغ واحد روزانه (ریال)" : "مبلغ واحد ساعتی (ریال)",
      "کسورات (ریال)",
      "مبلغ کل قابل پرداخت (ریال)"
    );
  }
  header.push("توضیحات");

  const dayTotals = new Array<number>(32).fill(0);
  let gA = 0, gH = 0, gEq = 0, gDed = 0, gPay = 0;
  let gNW = 0, gUN = 0, gRP = 0, gWT = 0;
  const rows: (string | number)[][] = [header];

  filtered.forEach((m, idx) => {
    let sH = 0, aD = 0, cNW = 0, cUN = 0, cRP = 0, cWT = 0;
    const line: (string | number)[] = [
      idx + 1,
      m.code,
      m.ownerName || m.operatorName || "",
      m.type,
      m.ownershipType === "RENTED" ? "استیجاری" : "شرکتی",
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
      line.push(rate, ded, payable);
    }
    line.push(note || "");
    rows.push(line);
  });

  const foot: (string | number)[] = ["جمع کل دوره", "", "", `${filtered.length} دستگاه`, "", ""];
  for (let d = 1; d <= 31; d++) foot.push(dayTotals[d] || "");
  foot.push(gA, gH, Math.round(gEq * 100) / 100, gNW, gUN, gRP, gWT);
  if (!isSup) {
    foot.push("-", gDed, gPay);
  }
  foot.push("");
  rows.push(foot);

  if (format === "xlsx") {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!views"] = [{ RTL: true }];
    XLSX.utils.book_append_sheet(wb, ws, isLight ? "روکش سبک" : "روکش سنگین");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Rookesh_${category}_${monthKey}.xlsx"`,
      },
    });
  }

  const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="Rookesh_${category}_${monthKey}.csv"`,
    },
  });
}
