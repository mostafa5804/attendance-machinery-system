import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { isSupervisionUnit, resolveEffectiveWorkerSalary, sortWorkers, type WorkerSortMode } from "@/lib/domain";
import { getDaysInJalaliMonth, isHolidayOrFriday, normalizePersian, parseMonthKey } from "@/lib/jalali";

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

function csvCell(v: unknown): string {
  let s = String(v == null ? "" : v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function setFormulaSumRow(ws: XLSX.WorkSheet, rowIdx0: number, firstDataRow1: number, lastDataRow1: number, sumCols0: number[]) {
  if (lastDataRow1 < firstDataRow1) return;
  for (const c of sumCols0) {
    const col = colLetter(c);
    const addr = `${col}${rowIdx0 + 1}`;
    ws[addr] = { t: "n", f: `SUM(${col}${firstDataRow1}:${col}${lastDataRow1})` };
  }
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;

  const monthKey = req.nextUrl.searchParams.get("monthKey") || "1405-07";
  const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const sheet = req.nextUrl.searchParams.get("sheet") || "matrix";
  const canHr = hasHrPrivileges(user) || user.role === "SITE_SUPERVISOR";
  // STRICT PRIVACY: Regular Supervisors CANNOT export payroll/PII sheet!
  if (!canHr && sheet === "payroll") {
    return NextResponse.json({ error: "دسترسی به اطلاعات حقوق و شخصی برای سرپرست مجاز نیست." }, { status: 403 });
  }
  const unitFilter = req.nextUrl.searchParams.get("unitId") || "all";
  const statusFilter = req.nextUrl.searchParams.get("status") || "all";
  const empTypeFilter = req.nextUrl.searchParams.get("empType") || "all";
  const rawSort = req.nextUrl.searchParams.get("sortBy") || "entryDate";
  const sortBy: WorkerSortMode = (["entryDate", "lastName", "firstName", "code"].includes(rawSort) ? rawSort : "entryDate") as WorkerSortMode;
  const search = normalizePersian(req.nextUrl.searchParams.get("search") || "").toLowerCase();

  const [settings, units, workers, records, holidays, workerRateHistory] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.unit.findMany(),
    prisma.worker.findMany({ orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    prisma.attendanceRecord.findMany({ where: { monthKey } }),
    prisma.customHoliday.findMany({ where: { monthKey } }),
    canHr ? prisma.workerRateHistory.findMany() : Promise.resolve([]),
  ]);

  const unitMap = new Map(units.map((u) => [u.id, u.name]));
  const supervisionUnitIds = new Set(units.filter((u) => isSupervisionUnit(u)).map((u) => u.id));
  const sh = settings?.standardShiftHours ?? 10;
  const { jy, jm } = parseMonthKey(monthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const recMap = new Map(records.map((r) => [`${r.workerId}__${r.jDay}`, r]));

  const filteredWorkers = sortWorkers(
    workers.filter((w) => {
      if (user.role === "SUPERVISOR" && !canHr && w.unitId !== user.unitId) return false;
      if (unitFilter !== "all" && w.unitId !== unitFilter) return false;
      if (statusFilter === "active" && w.status === "inactive") return false;
      if (statusFilter === "inactive" && w.status !== "inactive") return false;
      if (empTypeFilter !== "all" && w.empType !== empTypeFilter) return false;
      if (search) {
        const hay = normalizePersian(`${w.fullName} ${w.code} ${w.role} ${w.empType}`).toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    }),
    sortBy
  );

  // Roster-only Excel export (for Personnel Management page)
  if (format === "xlsx" && sheet === "roster") {
    const rosterHeader: (string | number)[] = [
      "ردیف",
      "کد پرسنلی",
      "نام و نام خانوادگی",
      "نوع",
      "سمت",
      "واحد",
      "وضعیت",
      "تاریخ ورود",
      "تاریخ تسویه",
    ];
    if (canHr) {
      rosterHeader.push("کد ملی", "تلفن", "بانک", "شماره شبا", "پایه ۲۴ روز (ریال)");
    }
    const rosterRows: (string | number)[][] = [rosterHeader];
    filteredWorkers.forEach((w, idx) => {
      const isSupUnit = supervisionUnitIds.has(w.unitId);
      const line: (string | number)[] = [
        idx + 1,
        w.code,
        w.fullName,
        w.empType,
        w.role,
        unitMap.get(w.unitId) || "",
        w.status === "inactive" ? "تسویه‌شده" : "فعال",
        w.startDate || "",
        w.exitDate || "",
      ];
      if (canHr) {
        const sal = isSupUnit ? 0 : resolveEffectiveWorkerSalary(w, monthKey, workerRateHistory);
        line.push(
          isSupUnit ? "" : w.nationalId || "",
          isSupUnit ? "" : w.phone || "",
          isSupUnit ? "" : w.bankName || "",
          isSupUnit ? "" : w.iban || "",
          sal > 0 ? Math.round(sal) : 0
        );
      }
      rosterRows.push(line);
    });
    const foot: (string | number)[] = ["جمع کل", `${filteredWorkers.length} نفر`, "", "", "", "", "", "", ""];
    if (canHr) foot.push("", "", "", "", 0);
    rosterRows.push(foot);

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(rosterRows);
    ws["!views"] = [{ RTL: true }];
    if (canHr) {
      setFormulaSumRow(ws, rosterRows.length - 1, 2, filteredWorkers.length + 1, [13]);
    }
    ws["!cols"] = [
      { wch: 7 }, { wch: 12 }, { wch: 24 }, { wch: 10 }, { wch: 18 }, { wch: 20 }, { wch: 11 }, { wch: 12 }, { wch: 12 },
      ...(canHr ? [{ wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 28 }, { wch: 18 }] : []),
    ];
    XLSX.utils.book_append_sheet(wb, ws, "فهرست کل نفرات");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Personnel_Roster_${monthKey}.xlsx"`,
      },
    });
  }

  const matrixHeader: (string | number)[] = ["ردیف", "کد", "نام خانوادگی", "نام", "نوع", "سمت", "واحد"];
  for (let d = 1; d <= 31; d++) matrixHeader.push(String(d));
  matrixHeader.push("ساعت عادی", "اضافه‌کاری", "جمعه/تعطیل", "جمع کل ساعتی", "معادل روز", "نرخ حضور٪", "توضیحات");

  const payrollHeader: (string | number)[] = [
    "ردیف",
    "کد پرسنلی",
    "نام و نام خانوادگی",
    "نوع",
    "سمت",
    "واحد",
    "کد ملی",
    "بانک",
    "شماره شبا",
    "مبلغ پایه ۲۴ روز (ریال)",
    "حضور (روز)",
    "مرخصی کارگاهی (م)",
    "غیبت (غ)",
    "مأموریت",
    "ساعات عادی",
    "اضافه‌کاری",
    "جمعه/تعطیل",
    "معادل روز",
  ];

  const matrixRows: (string | number)[][] = [matrixHeader];
  const payrollRows: (string | number)[][] = [payrollHeader];
  let payrollIdx = 0;

  filteredWorkers.forEach((w, idx) => {
    let reg = 0, ot = 0, hol = 0, worked = 0, leaveDays = 0, absentDays = 0, missionDays = 0;
    const uName = unitMap.get(w.unitId) || "";
    const line: (string | number)[] = [idx + 1, w.code, w.lastName, w.firstName, w.empType, w.role, uName];
    for (let d = 1; d <= 31; d++) {
      const c = recMap.get(`${w.id}__${d}`);
      if (!c || d > daysInM) {
        line.push("-");
        continue;
      }
      if (c.status === "absent") {
        line.push("غ");
        absentDays++;
      } else if (c.status === "leave") {
        line.push("م");
        leaveDays++;
      } else if (c.status === "settled") {
        line.push("تسویه");
      } else if (c.status === "mission") {
        line.push("مأ");
        missionDays++;
      } else {
        line.push(c.totalHours > 0 ? c.totalHours : "-");
      }

      const h = c.status === "present" || c.status === "mission" ? c.totalHours : 0;
      if (h > 0) {
        worked++;
        if (isHolidayOrFriday(jy, jm, d, holidays)) hol += h;
        else if (h > sh) {
          reg += sh;
          ot += h - sh;
        } else reg += h;
      }
    }
    const sum = reg + ot + hol;
    const eq = Number((sum / sh).toFixed(1));
    const rate = daysInM > 0 ? Math.round((worked / daysInM) * 100) : 0;
    line.push(reg, ot, hol, sum, eq, `${rate}%`, w.status === "inactive" ? `کسرشده (${w.exitDate || "-"})` : w.monthNote || "");
    matrixRows.push(line);

    // Supervision unit is strictly excluded from Payroll sheet
    if (!supervisionUnitIds.has(w.unitId)) {
      payrollIdx++;
      const effSalary = canHr ? resolveEffectiveWorkerSalary(w, monthKey, workerRateHistory) : 0;
      payrollRows.push([
        payrollIdx,
        w.code,
        w.fullName,
        w.empType,
        w.role,
        uName,
        w.nationalId || "",
        w.bankName || "",
        w.iban || "",
        effSalary > 0 ? Math.round(effSalary) : 0,
        worked,
        leaveDays,
        absentDays,
        missionDays,
        reg,
        ot,
        hol,
        eq,
      ]);
    }
  });

  if (format === "xlsx") {
    // Add formula-driven SUM footer row to matrix sheet
    const mFoot: (string | number)[] = ["جمع کل", `${filteredWorkers.length} نفر`, "", "", "", "", ""];
    for (let d = 1; d <= 31; d++) mFoot.push(0);
    mFoot.push(0, 0, 0, 0, 0, "", "");
    matrixRows.push(mFoot);

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet(matrixRows);
    ws1["!views"] = [{ RTL: true }];
    const mSumCols: number[] = [];
    for (let c = 7; c <= 42; c++) mSumCols.push(c); // days 1..31 + reg, ot, hol, sum, eq
    setFormulaSumRow(ws1, matrixRows.length - 1, 2, filteredWorkers.length + 1, mSumCols);
    XLSX.utils.book_append_sheet(wb, ws1, "کارکرد پرسنل");

    if (canHr) {
      const pFoot: (string | number)[] = ["جمع کل", `${payrollIdx} نفر`, "", "", "", "", "", "", "", 0, 0, 0, 0, 0, 0, 0, 0, 0];
      payrollRows.push(pFoot);
      const ws2 = XLSX.utils.aoa_to_sheet(payrollRows);
      ws2["!views"] = [{ RTL: true }];
      setFormulaSumRow(ws2, payrollRows.length - 1, 2, payrollIdx + 1, [9, 10, 11, 12, 13, 14, 15, 16, 17]);
      XLSX.utils.book_append_sheet(wb, ws2, "خلاصه حقوق و اداری");
    }

    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Karkard_Personnel_${monthKey}.xlsx"`,
      },
    });
  }

  const targetRows = sheet === "payroll" ? payrollRows : matrixRows;
  const csv = "\uFEFF" + targetRows.map((r) => r.map(csvCell).join(",")).join("\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="Karkard_${sheet}_${monthKey}.csv"`,
    },
  });
}
