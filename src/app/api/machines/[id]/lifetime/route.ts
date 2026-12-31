import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { computeMachineryMonthBasis, resolveMachineMonthTerms } from "@/lib/domain";
import { sanitizeMachineForRole } from "@/lib/privacy";
import { getMonthTitleFa } from "@/lib/jalali";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  // ADMIN_HR and PANTRY are strictly forbidden from accessing machinery data
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "SUPERVISOR"]);
  if (error || !user) return error!;

  const { id } = await context.params;
  const machine = await prisma.machine.findUnique({ where: { id }, include: { unit: true } });
  if (!machine) return NextResponse.json({ error: "دستگاه یافت نشد." }, { status: 404 });
  if (user.role === "SUPERVISOR" && machine.unitId !== user.unitId) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به پرونده این دستگاه." }, { status: 403 });
  }
  const canSeeFinancials = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";

  const [logs, months, metaRows, rateHistory, settings] = await Promise.all([
    prisma.machineLog.findMany({ where: { machineId: id } }),
    prisma.monthState.findMany({ orderBy: { monthKey: "asc" } }),
    canSeeFinancials
      ? prisma.machineMonthlyMeta.findMany({ where: { machineId: id } })
      : Promise.resolve([]),
    canSeeFinancials
      ? prisma.machineRateHistory.findMany({ where: { machineId: id } })
      : Promise.resolve([]),
    prisma.systemSetting.findUnique({ where: { id: "default" }, select: { machineryMonthBasis: true } }),
  ]);
  const metaMap = new Map(metaRows.map((mr) => [mr.monthKey, mr]));

  const isLight = machine.category === "LIGHT";
  const basis = isLight ? 12 : 9;
  const byMonth = new Map<string, typeof logs>();
  for (const l of logs) {
    const arr = byMonth.get(l.monthKey) || [];
    arr.push(l);
    byMonth.set(l.monthKey, arr);
  }

  const rows = [];
  const grand = { hrs: 0, eq: 0, active: 0, stops: 0, ded: 0, pay: 0 };
  for (const m of months) {
    const mLogs = byMonth.get(m.monthKey) || [];
    if (!mLogs.length) continue;
    let hrs = 0, active = 0, stops = 0;
    for (const c of mLogs) {
      if (c.status === "active" && c.hours > 0) {
        active++;
        hrs += c.hours;
      } else if (c.status === "breakdown" || c.status === "standby") {
        stops++;
      }
    }
    const metaMapByKey = new Map(metaRows.map((mr) => [`${mr.machineId}__${mr.monthKey}`, mr]));
    const terms = canSeeFinancials
      ? resolveMachineMonthTerms(machine, metaMapByKey, m.monthKey, rateHistory)
      : { unitRate: 0, deduction: 0, note: "" };
    const rate = terms.unitRate;
    const eq = Math.round((hrs / basis) * 100) / 100;
    const ded = terms.deduction;
    const pay = !canSeeFinancials ? 0 : Math.max(0, Math.round((isLight ? eq : hrs) * rate - ded));
    if (hrs > 0 || active > 0 || stops > 0) {
      const mBasis = computeMachineryMonthBasis({
        monthKey: m.monthKey,
        category: machine.category,
        unitRate: rate,
        machineryMonthBasis: settings?.machineryMonthBasis,
      });
      rows.push({
        mk: m.monthKey,
        title: getMonthTitleFa(m.monthKey),
        hrs,
        eq,
        active,
        stops,
        ded,
        pay,
        rate,
        monthBasisDays: mBasis.monthBasisDays,
        basisLabel: mBasis.basisLabel,
        monthlyFullRate: canSeeFinancials ? mBasis.monthlyFullRate : 0,
      });
      grand.hrs += hrs; grand.eq += eq; grand.active += active; grand.stops += stops; grand.ded += ded; grand.pay += pay;
    }
  }
  grand.eq = Math.round(grand.eq * 100) / 100;

  return NextResponse.json({ machine: sanitizeMachineForRole(machine, user.role), basis, isLight, rows, grand });
}
