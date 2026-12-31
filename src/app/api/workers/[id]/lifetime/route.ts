import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { computeMordadPayrollRow, isSupervisionUnit } from "@/lib/domain";
import { sanitizeWorkerForRole } from "@/lib/privacy";
import { getDaysInJalaliMonth, getMonthTitleFa, isHolidayOrFriday, parseMonthKey } from "@/lib/jalali";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser([
    "MANAGER",
    "SITE_SUPERVISOR",
    "ADMIN_HR",
    "SUPERVISOR",
  ]);
  if (error || !user) return error!;

  const canHr = hasHrPrivileges(user) || user.role === "SITE_SUPERVISOR";
  const { id } = await context.params;
  const worker = await prisma.worker.findUnique({ where: { id }, include: { unit: true } });
  if (!worker) return NextResponse.json({ error: "نیرو یافت نشد." }, { status: 404 });
  if (isSupervisionUnit(worker.unit)) {
    return NextResponse.json(
      { error: "برای پرسنل واحد نظارت فقط ثبت و نمایش حضور و غیاب فعال است و پرونده پرسنلی/مالی در دسترس نیست." },
      { status: 403 }
    );
  }
  if (user.role === "SUPERVISOR" && !canHr && worker.unitId !== user.unitId) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به پرونده این نیرو." }, { status: 403 });
  }

  const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  if (user.role === "SUPERVISOR" && !canHr && settings && settings.supervisorWorkerHistoryEnabled === false) {
    return NextResponse.json(
      { error: "مشاهده تاریخچه کارکرد تمام ماه‌ها توسط مدیر سایت غیرفعال شده است." },
      { status: 403 }
    );
  }

  const [records, months, holidays, history, guests, transfers, units, payrollRows, rateHistory] = await Promise.all([
    prisma.attendanceRecord.findMany({ where: { workerId: id } }),
    prisma.monthState.findMany({ orderBy: { monthKey: "asc" } }),
    prisma.customHoliday.findMany(),
    prisma.workerAssignmentHistory.findMany({ where: { workerId: id }, orderBy: { createdAt: "asc" } }),
    prisma.guestAssignment.findMany({ where: { kind: "worker", itemId: id }, orderBy: { dateKey: "asc" } }),
    prisma.transferRequest.findMany({ where: { kind: "worker" }, orderBy: { createdAt: "asc" } }),
    prisma.unit.findMany(),
    canHr ? prisma.workerMonthlyPayroll.findMany({ where: { workerId: id } }) : Promise.resolve([]),
    canHr ? prisma.workerRateHistory.findMany({ where: { workerId: id } }) : Promise.resolve([]),
  ]);

  const unitMap = new Map(units.map((u) => [u.id, u]));
  const payrollMap = new Map(payrollRows.map((p) => [p.monthKey, p]));
  const sh = settings?.standardShiftHours ?? 10;
  const payrollSettings = {
    standardShiftHours: sh,
    payrollFormulaMode: settings?.payrollFormulaMode ?? "base24",
    includeOvertimePay: settings?.includeOvertimePay ?? true,
    overtimeCoeff: settings?.overtimeCoeff ?? 1.4,
  };
  const byMonth = new Map<string, typeof records>();
  for (const r of records) {
    const arr = byMonth.get(r.monthKey) || [];
    arr.push(r);
    byMonth.set(r.monthKey, arr);
  }

  const rows: Array<{
    mk: string;
    title: string;
    reg: number;
    ot: number;
    hol: number;
    sum: number;
    eq: number;
    pres: number;
    abs: number;
    leave: number;
    mis: number;
    grossPay?: number;
    totalDeductions?: number;
    netPay?: number;
  }> = [];
  const grand: {
    reg: number;
    ot: number;
    hol: number;
    sum: number;
    eq: number;
    pres: number;
    abs: number;
    leave: number;
    mis: number;
    grossPay?: number;
    totalDeductions?: number;
    netPay?: number;
  } = { reg: 0, ot: 0, hol: 0, sum: 0, eq: 0, pres: 0, abs: 0, leave: 0, mis: 0, ...(canHr ? { grossPay: 0, totalDeductions: 0, netPay: 0 } : {}) };
  for (const m of months) {
    const recs = byMonth.get(m.monthKey) || [];
    if (!recs.length) continue;
    const { jy, jm } = parseMonthKey(m.monthKey);
    const maxD = getDaysInJalaliMonth(jy, jm);
    let reg = 0, ot = 0, hol = 0, sum = 0, pres = 0, abs = 0, leave = 0, mis = 0;
    for (const c of recs) {
      if (c.jDay > maxD) continue;
      const isH = isHolidayOrFriday(jy, jm, c.jDay, holidays);
      if (c.status === "absent") abs++;
      else if (c.status === "leave") leave++;
      else if (c.status === "mission") mis++;
      else if (c.status === "present" && c.totalHours > 0) pres++;
      if (c.totalHours > 0) {
        sum += c.totalHours;
        if (isH) hol += c.totalHours;
        else if (c.totalHours > sh) {
          reg += sh;
          ot += c.totalHours - sh;
        } else {
          reg += c.totalHours;
        }
      }
    }
    const eq = sum / sh;
    if (sum > 0 || abs > 0 || leave > 0 || mis > 0) {
      let grossPay: number | undefined;
      let totalDeductions: number | undefined;
      let netPay: number | undefined;
      if (canHr) {
        const pr = computeMordadPayrollRow({
          worker,
          recordsForMonth: recs,
          monthKey: m.monthKey,
          daysInMonth: maxD,
          settings: payrollSettings,
          customHolidays: holidays,
          monthlyAdj: payrollMap.get(m.monthKey) || null,
          rateHistory,
        });
        grossPay = pr.grossPay;
        totalDeductions = pr.totalDeductions;
        netPay = pr.netPay;
        grand.grossPay = (grand.grossPay || 0) + grossPay;
        grand.totalDeductions = (grand.totalDeductions || 0) + totalDeductions;
        grand.netPay = (grand.netPay || 0) + netPay;
      }
      rows.push({
        mk: m.monthKey,
        title: getMonthTitleFa(m.monthKey),
        reg, ot, hol, sum, eq, pres, abs, leave, mis,
        ...(canHr ? { grossPay, totalDeductions, netPay } : {}),
      });
      grand.reg += reg; grand.ot += ot; grand.hol += hol; grand.sum += sum; grand.eq += eq;
      grand.pres += pres; grand.abs += abs; grand.leave += leave; grand.mis += mis;
    }
  }

  const timeline: { from: string; to: string; unitName: string; note: string; kind: string }[] = [];
  for (const h of history) {
    timeline.push({
      from: h.fromDate,
      to: h.toDate,
      unitName: unitMap.get(h.unitId)?.name || h.unitId,
      note: h.note,
      kind: h.kind,
    });
  }
  for (const g of guests) {
    timeline.push({
      from: g.dateKey,
      to: g.dateKey,
      unitName: `${unitMap.get(g.toUnitId)?.name || g.toUnitId} (نیروی مهمان)`,
      note: "ثبت موقت ضد‌تکرار",
      kind: "guest",
    });
  }
  for (const tr of transfers) {
    const ids = JSON.parse(tr.itemIdsJson || "[]") as string[];
    if (ids.includes(id)) {
      const f1 = unitMap.get(tr.fromUnitId)?.name || tr.fromUnitId;
      const f2 = unitMap.get(tr.toUnitId)?.name || tr.toUnitId;
      timeline.push({
        from: tr.startDate || "—",
        to: tr.mode === "temp" ? tr.endDate || "موقت" : "دائم",
        unitName: `${f1} ← ${f2}`,
        note: `جابه‌جایی (${tr.status === "active" ? "فعال" : tr.status === "pending_counterpart" ? "منتظر مقصد" : tr.status === "pending_manager" ? "منتظر مدیر" : "بایگانی"})`,
        kind: "guest",
      });
    }
  }

  return NextResponse.json({
    worker: sanitizeWorkerForRole(worker, canHr ? "MANAGER" : user.role),
    hideFinancials: !canHr,
    rows,
    grand,
    timeline,
  });
}
