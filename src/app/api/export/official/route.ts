import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { computeMordadPayrollRow, isSupervisionUnit, sortWorkers, type WorkerSortMode } from "@/lib/domain";
import {
  JALALI_MONTHS,
  WEEKDAY_FA,
  getDaysInJalaliMonth,
  getJalaliWeekday,
  parseMonthKey,
} from "@/lib/jalali";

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

export async function GET(req: NextRequest) {
  const format = req.nextUrl.searchParams.get("format") === "mordad" ? "mordad" : "mehr";
  const monthKey = req.nextUrl.searchParams.get("monthKey") || "1405-07";
  const requestedUnitId = req.nextUrl.searchParams.get("unitId") || "all";
  const requestedEmpType = req.nextUrl.searchParams.get("empType") || "all";
  const rawSort = req.nextUrl.searchParams.get("sortBy") || "entryDate";
  const sortBy: WorkerSortMode = (["entryDate", "lastName", "firstName", "code"].includes(rawSort) ? rawSort : "entryDate") as WorkerSortMode;
  const includeZero = req.nextUrl.searchParams.get("includeZero") === "true";

  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "ADMIN_HR", "MANAGER"]);
  if (error || !user) return error!;

  const canHr = hasHrPrivileges(user) || user.role === "SITE_SUPERVISOR";
  if (format === "mordad" && !canHr) {
    // STRICT PRIVACY: Mordad payroll report is FORBIDDEN for regular SUPERVISOR!
    return NextResponse.json({ error: "دسترسی به گزارش حقوق و دستمزد برای این نقش مجاز نیست." }, { status: 403 });
  }

  const effectiveUnitId =
    user.role === "SUPERVISOR" && !canHr ? user.unitId || "__none__" : requestedUnitId;

  const { jy, jm } = parseMonthKey(monthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const monthName = JALALI_MONTHS[jm];

  const [settingsRow, units, workersRaw, records, holidays, payrollAdjs, workerRateHistory] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.unit.findMany(),
    prisma.worker.findMany({ orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    prisma.attendanceRecord.findMany({ where: { monthKey } }),
    prisma.customHoliday.findMany({ where: { monthKey } }),
    format === "mordad"
      ? prisma.workerMonthlyPayroll.findMany({ where: { monthKey } })
      : Promise.resolve([]),
    format === "mordad"
      ? prisma.workerRateHistory.findMany()
      : Promise.resolve([]),
  ]);

  const settings = {
    projectName: settingsRow?.projectName || "پروژه اجرایی نمونه",
    companyName: settingsRow?.companyName || "شرکت نمونه صنعتی",
    standardShiftHours: settingsRow?.standardShiftHours ?? 10,
    sigPreparer: settingsRow?.sigPreparer || "تهیه کننده",
    sigReviewer: settingsRow?.sigReviewer || "تایید کننده",
    sigApprover: settingsRow?.sigApprover || "تصویب کننده",
    payrollFormulaMode: settingsRow?.payrollFormulaMode || "base24",
    includeOvertimePay: settingsRow?.includeOvertimePay ?? true,
    overtimeCoeff: settingsRow?.overtimeCoeff ?? 1.4,
  };

  const unitMap = new Map(units.map((u) => [u.id, u.name]));
  const supervisionUnitIds = new Set(units.filter((u) => isSupervisionUnit(u)).map((u) => u.id));
  const activeRecordWorkerIds = new Set<string>();
  for (const r of records) {
    if (
      (r.status === "present" || r.status === "mission") && r.totalHours > 0 ||
      r.status === "leave" ||
      r.status === "absent"
    ) {
      activeRecordWorkerIds.add(r.workerId);
    }
  }
  const workers = sortWorkers(
    workersRaw.filter((w) => {
      if (format === "mordad" && supervisionUnitIds.has(w.unitId)) return false;
      if (effectiveUnitId !== "all" && w.unitId !== effectiveUnitId) return false;
      if (requestedEmpType !== "all" && w.empType !== requestedEmpType) return false;
      if (!includeZero) {
        const hasActivity = activeRecordWorkerIds.has(w.id);
        if (!hasActivity) return false;
        if (w.status === "inactive" && !hasActivity) return false;
      }
      return true;
    }),
    sortBy
  );

  const wb = XLSX.utils.book_new();

  if (format === "mehr") {
    // EXACT FORMAT: لیست حضور غیاب پرسنل کارگاه مرکزی مهر 1405.xlsx
    const unitSuffix = effectiveUnitId !== "all" ? ` — ${unitMap.get(effectiveUnitId) || ""}` : "";
    const recMap = new Map(records.map((r) => [`${r.workerId}__${r.jDay}`, r]));

    const row1 = [`لیست حضور و غیاب پرسنل ${settings.projectName} (${monthName} ماه ${jy})${unitSuffix}`];
    const row2: (string | number)[] = ["", "ایام هفته"];
    const row3: (string | number)[] = ["ردیف", "نام و نام خانوادگی"];
    for (let d = 1; d <= daysInM; d++) {
      row2.push(WEEKDAY_FA[getJalaliWeekday(jy, jm, d)]);
      row3.push(d);
    }
    row3.push("جمع کل", "عنوان شغلی");

    const aoa: (string | number)[][] = [row1, row2, row3];
    const lastDayCol = colLetter(1 + daysInM); // col C=2 -> C..AF for 30 days
    const sumColIdx = 2 + daysInM;
    const roleColIdx = sumColIdx + 1;

    workers.forEach((w, idx) => {
      const line: (string | number)[] = [idx + 1, `${w.lastName} ${w.firstName}`];
      for (let d = 1; d <= daysInM; d++) {
        const c = recMap.get(`${w.id}__${d}`);
        if (!c) line.push("");
        else if (c.status === "leave") line.push("م");
        else if (c.status === "absent") line.push("غ");
        else if (c.status === "settled") line.push("تسویه");
        else if (c.status === "mission") line.push(c.totalHours > 0 ? c.totalHours : 10);
        else line.push(c.totalHours > 0 ? c.totalHours : "");
      }
      line.push(0, w.role); // placeholder replaced by real =SUM formula below
      aoa.push(line);
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    // Inject real Excel SUM formulas into جمع کل column
    workers.forEach((w, idx) => {
      const rNum = 4 + idx;
      let sumHours = 0;
      for (let d = 1; d <= daysInM; d++) {
        const c = recMap.get(`${w.id}__${d}`);
        if (c && (c.status === "present" || c.status === "mission") && c.totalHours > 0) {
          sumHours += c.totalHours;
        }
      }
      const addr = `${colLetter(sumColIdx)}${rNum}`;
      ws[addr] = { t: "n", v: sumHours, f: `SUM(C${rNum}:${lastDayCol}${rNum})` };
    });

    // Signature row
    const sigRow = 5 + workers.length;
    ws[`C${sigRow}`] = { t: "s", v: settings.sigPreparer };
    const midCol = colLetter(Math.floor(daysInM / 2));
    ws[`${midCol}${sigRow}`] = { t: "s", v: settings.sigReviewer };
    ws[`${colLetter(sumColIdx - 3)}${sigRow}`] = { t: "s", v: settings.sigApprover };

    ws["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: roleColIdx } },
    ];
    ws["!cols"] = [
      { wch: 6 },
      { wch: 24 },
      ...Array.from({ length: daysInM }, () => ({ wch: 5.2 })),
      { wch: 10 },
      { wch: 18 },
    ];
    ws["!views"] = [{ RTL: true }];
    ws["!pageSetup"] = { orientation: "landscape", paperSize: 9, fitToWidth: 1, fitToHeight: 0 };

    XLSX.utils.book_append_sheet(wb, ws, `${monthName} ${jy}`);
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Attendance_MehrFormat_${monthKey}.xlsx"`,
      },
    });
  }

  // EXACT FORMAT: مرداد1405.xlsx (Payroll Sheet with Real Excel Formulas — ADMIN_HR & MANAGER ONLY)
  const recsByWorker = new Map<string, typeof records>();
  for (const r of records) {
    const arr = recsByWorker.get(r.workerId) || [];
    arr.push(r);
    recsByWorker.set(r.workerId, arr);
  }
  const adjMap = new Map(payrollAdjs.map((p) => [p.workerId, p]));

  const headerR4 = [
    "ردیف",
    "نام خانوادگی",
    "نام",
    "سمت",
    "حضور در کارگاه",
    "مرخصی کارگاهی",
    "جمع ایام کارکرد",
    "مرخصی استفاده شده",
    "",
    "غیبت",
    "اضافه‌کاری (س)",
    "مبلغ پایه ۲۴ روز (ریال)",
    "پاداش / مزایا (ریال)",
    "ناخالص دریافتی (ریال)",
    "بیمه (ریال)",
    "بیمه تکمیلی (ریال)",
    "مساعده (ریال)",
    "سایر کسورات / متفرقه (ریال)",
    "جمع کسورات (ریال)",
    `خالص حقوق پرداختی (ریال) ${monthName} ماه ${jy}`,
    "توضیحات",
  ];
  const headerR5 = ["", "", "", "", "", "", "", "استحقاقی", "استعلاجی", "", "", "", "", "", "", "", "", "", "", "", ""];
  const aoa: (string | number)[][] = [
    [settings.companyName],
    ["لیست حقوق پرسنل"],
    [`ماه: ${monthName}        گزارش کار پروژه: ${settings.projectName}        سال: ${jy}`],
    headerR4,
    headerR5,
  ];

  const computedRows = workers.map((w) =>
    computeMordadPayrollRow({
      worker: w,
      recordsForMonth: recsByWorker.get(w.id) || [],
      monthKey,
      daysInMonth: daysInM,
      settings,
      customHolidays: holidays,
      monthlyAdj: adjMap.get(w.id) || null,
      rateHistory: workerRateHistory,
    })
  );

  computedRows.forEach((cr, idx) => {
    const otherDed = cr.miscDeduction + cr.customDeductionsTotal;
    aoa.push([
      idx + 1,
      cr.worker.lastName,
      cr.worker.firstName,
      cr.worker.role,
      cr.presentDays,
      cr.workshopLeaveDays,
      cr.totalWorkedDays,
      cr.entitledLeave,
      cr.sickLeave,
      cr.absentDays,
      cr.overtimeHours,
      cr.baseSalary24Days,
      cr.bonus,
      cr.grossPay,
      cr.insuranceDeduction,
      cr.supplementaryInsurance,
      cr.advanceDeduction,
      otherDed,
      cr.totalDeductions,
      cr.netPay,
      cr.note,
    ]);
  });

  const lastDataRow = 5 + computedRows.length;
  const totalRowNum = lastDataRow + 1;
  aoa.push([
    "",
    "جمع کل",
    `${computedRows.length} نفر`,
    "",
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    settings.payrollFormulaMode === "month_days" ? `مبنای ${daysInM} روز ماه` : "مبنای ۲۴ روزه اقماری",
  ]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const otCoeff = Number(settings.overtimeCoeff) || 1.4;
  const sh = Number(settings.standardShiftHours) || 10;

  computedRows.forEach((cr, idx) => {
    const r = 6 + idx;
    // G: جمع ایام کارکرد = E + F
    ws[`G${r}`] = { t: "n", v: cr.totalWorkedDays, f: `E${r}+F${r}` };
    // N: ناخالص دریافتی
    const otPart = settings.includeOvertimePay ? `(L${r}/24/${sh})*K${r}*${otCoeff}` : "0";
    const grossFormula =
      settings.payrollFormulaMode === "month_days"
        ? `ROUND((L${r}/${daysInM})*MAX(0,G${r}-J${r})+${otPart}+M${r},0)`
        : `ROUND((L${r}/24)*E${r}+${otPart}+M${r},0)`;
    ws[`N${r}`] = { t: "n", v: cr.grossPay, f: grossFormula };
    // S: جمع کسورات = O + P + Q + R
    ws[`S${r}`] = { t: "n", v: cr.totalDeductions, f: `SUM(O${r}:R${r})` };
    // T: خالص حقوق پرداختی = MAX(0, N - S)
    ws[`T${r}`] = { t: "n", v: cr.netPay, f: `MAX(0,N${r}-S${r})` };
  });

  if (computedRows.length > 0) {
    for (const col of ["E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T"]) {
      let colSum = 0;
      computedRows.forEach((cr) => {
        if (col === "E") colSum += cr.presentDays;
        else if (col === "F") colSum += cr.workshopLeaveDays;
        else if (col === "G") colSum += cr.totalWorkedDays;
        else if (col === "H") colSum += cr.entitledLeave;
        else if (col === "I") colSum += cr.sickLeave;
        else if (col === "J") colSum += cr.absentDays;
        else if (col === "K") colSum += cr.overtimeHours;
        else if (col === "L") colSum += cr.baseSalary24Days;
        else if (col === "M") colSum += cr.bonus;
        else if (col === "N") colSum += cr.grossPay;
        else if (col === "O") colSum += cr.insuranceDeduction;
        else if (col === "P") colSum += cr.supplementaryInsurance;
        else if (col === "Q") colSum += cr.advanceDeduction;
        else if (col === "R") colSum += cr.miscDeduction + cr.customDeductionsTotal;
        else if (col === "S") colSum += cr.totalDeductions;
        else if (col === "T") colSum += cr.netPay;
      });
      ws[`${col}${totalRowNum}`] = { t: "n", v: colSum, f: `SUM(${col}6:${col}${lastDataRow})` };
    }
  }

  const sigRow = totalRowNum + 2;
  ws[`B${sigRow}`] = { t: "s", v: settings.sigPreparer };
  ws[`J${sigRow}`] = { t: "s", v: settings.sigReviewer };
  ws[`R${sigRow}`] = { t: "s", v: settings.sigApprover };

  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 20 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 20 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 20 } },
    { s: { r: 3, c: 7 }, e: { r: 3, c: 8 } }, // مرخصی استفاده شده
    ...([0, 1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((c) => ({
      s: { r: 3, c },
      e: { r: 4, c },
    }))),
  ];
  ws["!cols"] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 13 },
    { wch: 16 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 8.5 },
    { wch: 8.5 },
    { wch: 6.5 },
    { wch: 9.5 },
    { wch: 15 },
    { wch: 13 },
    { wch: 16 },
    { wch: 13 },
    { wch: 13 },
    { wch: 13 },
    { wch: 14 },
    { wch: 15 },
    { wch: 18 },
    { wch: 16 },
  ];
  ws["!views"] = [{ RTL: true }];
  ws["!pageSetup"] = { orientation: "landscape", paperSize: 9, fitToWidth: 1, fitToHeight: 0 };

  XLSX.utils.book_append_sheet(wb, ws, `حقوق ${monthName} ${jy}`);
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Payroll_MordadFormat_${monthKey}.xlsx"`,
    },
  });
}
