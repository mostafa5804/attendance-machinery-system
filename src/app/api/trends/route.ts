import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { resolveEffectiveMachineRate } from "@/lib/domain";
import { getMonthTitleFa } from "@/lib/jalali";

export async function GET() {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;
  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  if (!isFullAccess && !hasHrPrivileges(user)) {
    return NextResponse.json({ error: "شما دسترسی مشاهده روند مقایسه ماهانه را ندارید." }, { status: 403 });
  }

  const isHr = !isFullAccess;
  const [settings, months, attRecords, machLogs, machines, metaRows, machineRateHistory] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.monthState.findMany({ orderBy: { monthKey: "asc" } }),
    prisma.attendanceRecord.findMany({
      select: { monthKey: true, status: true, totalHours: true },
    }),
    isHr
      ? Promise.resolve([])
      : prisma.machineLog.findMany({
          select: {
            machineId: true,
            monthKey: true,
            status: true,
            hours: true,
            stopNoWork: true,
            stopUnavailable: true,
            stopRepair: true,
            stopWeather: true,
          },
        }),
    isHr
      ? Promise.resolve([])
      : prisma.machine.findMany({
          select: { id: true, code: true, type: true, ownershipType: true, ownerName: true, category: true, unitRate: true, deduction: true },
        }),
    isHr ? Promise.resolve([]) : prisma.machineMonthlyMeta.findMany(),
    isHr ? Promise.resolve([]) : prisma.machineRateHistory.findMany(),
  ]);

  const sh = settings?.standardShiftHours ?? 10;
  const machMap = new Map(machines.map((m) => [m.id, m]));
  const metaMap = new Map(metaRows.map((mr) => [`${mr.machineId}__${mr.monthKey}`, mr]));

  const attAgg = new Map<string, { pHours: number; pOt: number; pPres: number; pPossible: number }>();
  for (const r of attRecords) {
    if (r.status === "unlogged") continue;
    const cur = attAgg.get(r.monthKey) || { pHours: 0, pOt: 0, pPres: 0, pPossible: 0 };
    cur.pPossible++;
    if (r.status === "present" || r.status === "mission") cur.pPres++;
    cur.pHours += r.totalHours;
    if (r.totalHours > sh) cur.pOt += r.totalHours - sh;
    attAgg.set(r.monthKey, cur);
  }

  const machAgg = new Map<
    string,
    {
      lightPay: number;
      heavyPay: number;
      lightHrs: number;
      heavyHrs: number;
      rentedHrs: number;
      companyHrs: number;
    }
  >();
  const downtimeSummary = {
    stopNoWork: 0,
    stopUnavailable: 0,
    stopRepair: 0,
    stopWeather: 0,
    rentedActiveHrs: 0,
    companyActiveHrs: 0,
    rentedTotalPay: 0,
  };
  const perMachineStops = new Map<
    string,
    { id: string; code: string; type: string; ownerName: string; ownershipType: string; breakdown: number; standby: number; repair: number }
  >();

  for (const l of machLogs) {
    const m = machMap.get(l.machineId);
    if (!m) continue;
    if (l.stopNoWork) downtimeSummary.stopNoWork++;
    if (l.stopUnavailable) downtimeSummary.stopUnavailable++;
    if (l.stopRepair) downtimeSummary.stopRepair++;
    if (l.stopWeather) downtimeSummary.stopWeather++;

    if (l.status === "breakdown" || l.status === "standby" || l.stopRepair) {
      const pm = perMachineStops.get(m.id) || {
        id: m.id,
        code: m.code,
        type: m.type,
        ownerName: m.ownerName,
        ownershipType: m.ownershipType,
        breakdown: 0,
        standby: 0,
        repair: 0,
      };
      if (l.status === "breakdown") pm.breakdown++;
      if (l.status === "standby") pm.standby++;
      if (l.stopRepair) pm.repair++;
      perMachineStops.set(m.id, pm);
    }

    if (l.status !== "active" || l.hours <= 0) continue;
    const cur = machAgg.get(l.monthKey) || {
      lightPay: 0,
      heavyPay: 0,
      lightHrs: 0,
      heavyHrs: 0,
      rentedHrs: 0,
      companyHrs: 0,
    };
    const meta = metaMap.get(`${m.id}__${l.monthKey}`);
    const rate = meta && meta.unitRate != null ? Number(meta.unitRate) : resolveEffectiveMachineRate(m, l.monthKey, machineRateHistory);
    if (m.ownershipType === "RENTED") {
      cur.rentedHrs += l.hours;
      downtimeSummary.rentedActiveHrs += l.hours;
    } else {
      cur.companyHrs += l.hours;
      downtimeSummary.companyActiveHrs += l.hours;
    }

    if (m.category === "HEAVY") {
      cur.heavyHrs += l.hours;
      const amt = Math.round(l.hours * rate);
      cur.heavyPay += amt;
      if (m.ownershipType === "RENTED") downtimeSummary.rentedTotalPay += amt;
    } else {
      cur.lightHrs += l.hours;
      const amt = Math.round((l.hours / 12) * rate);
      cur.lightPay += amt;
      if (m.ownershipType === "RENTED") downtimeSummary.rentedTotalPay += amt;
    }
    machAgg.set(l.monthKey, cur);
  }

  const rows = months.map((m) => {
    const a = attAgg.get(m.monthKey) || { pHours: 0, pOt: 0, pPres: 0, pPossible: 0 };
    const mc = machAgg.get(m.monthKey) || { lightPay: 0, heavyPay: 0, lightHrs: 0, heavyHrs: 0, rentedHrs: 0, companyHrs: 0 };
    return {
      mk: m.monthKey,
      title: getMonthTitleFa(m.monthKey),
      pHours: Math.round(a.pHours),
      pOt: Math.round(a.pOt),
      attRate: a.pPossible ? Math.round((a.pPres / a.pPossible) * 100) : 0,
      lightPay: mc.lightPay,
      heavyPay: mc.heavyPay,
      lightHrs: Math.round(mc.lightHrs),
      heavyHrs: Math.round(mc.heavyHrs),
      rentedHrs: Math.round(mc.rentedHrs),
      companyHrs: Math.round(mc.companyHrs),
    };
  });

  const topDowntimeMachines = Array.from(perMachineStops.values())
    .sort((a, b) => (b.breakdown * 2 + b.repair * 2 + b.standby) - (a.breakdown * 2 + a.repair * 2 + a.standby))
    .slice(0, 8);

  return NextResponse.json({
    rows,
    isHrOnly: isHr,
    downtimeSummary: isHr
      ? null
      : {
          ...downtimeSummary,
          rentedActiveHrs: Math.round(downtimeSummary.rentedActiveHrs),
          companyActiveHrs: Math.round(downtimeSummary.companyActiveHrs),
        },
    topDowntimeMachines: isHr ? [] : topDowntimeMachines,
  });
}
