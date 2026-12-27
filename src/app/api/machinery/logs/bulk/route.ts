import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getLockInfo } from "@/lib/domain";
import { g2j, monthKeyFrom, pad2 } from "@/lib/jalali";

const schema = z.object({
  unitId: z.string().min(1),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.enum(["LIGHT", "HEAVY", "ALL"]).default("ALL"),
  action: z.enum(["mark_all_active", "copy_yesterday"]),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400 });
  const { unitId, dateKey, category, action } = parsed.data;
  if (user.role === "SUPERVISOR" && user.unitId !== unitId) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به این واحد." }, { status: 403 });
  }

  const [gy, gm, gd] = dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  const isAllScope = (user.role === "MANAGER" || user.role === "SITE_SUPERVISOR") && unitId === "all";
  const [settings, monthState, unlock] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.monthState.findUnique({ where: { monthKey } }),
    isAllScope ? Promise.resolve(null) : prisma.slotUnlock.findUnique({ where: { unitId_dateKey: { unitId, dateKey } } }),
  ]);

  const lockInfo = getLockInfo({
    dateKey,
    lockHours: settings?.lockHours ?? 48,
    unlock: unlock
      ? {
          unitId: unlock.unitId,
          dateKey: unlock.dateKey,
          reason: unlock.reason,
          unlockedBy: unlock.unlockedBy,
          unlockedAt: unlock.unlockedAt.toISOString(),
          expiresAt: unlock.expiresAt ? unlock.expiresAt.toISOString() : null,
        }
      : null,
    monthLocked: Boolean(monthState?.isLocked),
  });
  if (lockInfo.isLocked && user.role !== "MANAGER" && user.role !== "SITE_SUPERVISOR") {
    return NextResponse.json({ error: "این روز قفل شده است." }, { status: 423 });
  }
  if (lockInfo.isMonthLocked && user.role !== "MANAGER" && user.role !== "SITE_SUPERVISOR") {
    return NextResponse.json({ error: "این ماه قفل نهایی شده است." }, { status: 423 });
  }

  const [homeMachines, guests] = await Promise.all([
    prisma.machine.findMany({
      where: { ...(isAllScope ? {} : { unitId }), status: "active", ...(category !== "ALL" ? { category } : {}) },
      select: { id: true, category: true, unitId: true },
    }),
    prisma.guestAssignment.findMany({ where: { dateKey, kind: "machine" } }),
  ]);
  const loanedOutIds = new Set(isAllScope ? [] : guests.filter((g) => g.toUnitId !== unitId).map((g) => g.itemId));
  const guestInIds = isAllScope ? [] : guests.filter((g) => g.toUnitId === unitId).map((g) => g.itemId);
  const guestMachines = guestInIds.length
    ? await prisma.machine.findMany({
        where: { id: { in: guestInIds }, ...(category !== "ALL" ? { category } : {}) },
        select: { id: true, category: true, unitId: true },
      })
    : [];

  const targets = [
    ...homeMachines.filter((m) => !loanedOutIds.has(m.id)),
    ...guestMachines,
  ];
  if (!targets.length) {
    return NextResponse.json({ ok: true, count: 0 });
  }

  const yDate = new Date(Date.UTC(gy, gm - 1, gd) - 86400000);
  const yKey = `${yDate.getUTCFullYear()}-${pad2(yDate.getUTCMonth() + 1)}-${pad2(yDate.getUTCDate())}`;
  const yLogs =
    action === "copy_yesterday"
      ? await prisma.machineLog.findMany({
          where: { dateKey: yKey, machineId: { in: targets.map((t) => t.id) } },
        })
      : [];
  const yMap = new Map(yLogs.map((l) => [l.machineId, l]));

  let count = 0;
  await prisma.$transaction(async (tx) => {
    for (const m of targets) {
      const defH = m.category === "LIGHT" ? 12 : 9;
      if (action === "copy_yesterday") {
        const prev = yMap.get(m.id);
        if (!prev) continue;
        await tx.machineLog.upsert({
          where: { machineId_monthKey_jDay: { machineId: m.id, monthKey, jDay: jd } },
          update: {
            status: prev.status,
            hours: prev.hours,
            stopNoWork: prev.stopNoWork,
            stopUnavailable: prev.stopUnavailable,
            stopRepair: prev.stopRepair,
            stopWeather: prev.stopWeather,
            note: prev.note,
            dateKey,
            recordedUnitId: isAllScope ? m.unitId : unitId,
            updatedById: user.id,
          },
          create: {
            machineId: m.id,
            monthKey,
            jYear: jy,
            jMonth: jm,
            jDay: jd,
            dateKey,
            status: prev.status,
            hours: prev.hours,
            stopNoWork: prev.stopNoWork,
            stopUnavailable: prev.stopUnavailable,
            stopRepair: prev.stopRepair,
            stopWeather: prev.stopWeather,
            note: prev.note,
            recordedUnitId: isAllScope ? m.unitId : unitId,
            updatedById: user.id,
          },
        });
        count++;
      } else {
        await tx.machineLog.upsert({
          where: { machineId_monthKey_jDay: { machineId: m.id, monthKey, jDay: jd } },
          update: {
            status: "active",
            hours: defH,
            stopNoWork: false,
            stopUnavailable: false,
            stopRepair: false,
            stopWeather: false,
            dateKey,
            recordedUnitId: isAllScope ? m.unitId : unitId,
            updatedById: user.id,
          },
          create: {
            machineId: m.id,
            monthKey,
            jYear: jy,
            jMonth: jm,
            jDay: jd,
            dateKey,
            status: "active",
            hours: defH,
            stopNoWork: false,
            stopUnavailable: false,
            stopRepair: false,
            stopWeather: false,
            note: "",
            recordedUnitId: isAllScope ? m.unitId : unitId,
            updatedById: user.id,
          },
        });
        count++;
      }
    }
  });

  return NextResponse.json({ ok: true, count });
}
