import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getLockInfo } from "@/lib/domain";
import { formatJalaliShortFromParts, g2j, monthKeyFrom } from "@/lib/jalali";

const schema = z.object({
  unitId: z.string().min(1),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.enum(["LIGHT", "HEAVY", "ALL"]).default("ALL"),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400 });
  const { unitId, dateKey, category } = parsed.data;

  if (user.role === "SUPERVISOR" && user.unitId !== unitId) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به این واحد." }, { status: 403 });
  }

  const [gy, gm, gd] = dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  const isAllManager = (user.role === "MANAGER" || user.role === "SITE_SUPERVISOR") && unitId === "all";
  if (isAllManager) {
    const [allActiveMachines, guests, existingLogs] = await Promise.all([
      prisma.machine.findMany({
        where: { status: "active", ...(category !== "ALL" ? { category } : {}) },
        select: { id: true, category: true, unitId: true },
      }),
      prisma.guestAssignment.findMany({ where: { dateKey, kind: "machine" } }),
      prisma.machineLog.findMany({ where: { monthKey, jDay: jd }, select: { machineId: true, status: true } }),
    ]);
    const guestMap = new Map(guests.map((g) => [g.itemId, g.toUnitId]));
    const existingSet = new Set(existingLogs.filter((l) => l.status !== "unlogged").map((l) => l.machineId));
    const targets = allActiveMachines.filter((m) => !existingSet.has(m.id));

    await prisma.$transaction(async (tx) => {
      for (const m of targets) {
        const defH = m.category === "LIGHT" ? 12 : 9;
        const ru = guestMap.get(m.id) || m.unitId;
        await tx.machineLog.upsert({
          where: { machineId_monthKey_jDay: { machineId: m.id, monthKey, jDay: jd } },
          update: { status: "active", hours: defH, stopNoWork: false, stopUnavailable: false, stopRepair: false, stopWeather: false, dateKey, recordedUnitId: ru, updatedById: user.id },
          create: { machineId: m.id, monthKey, jYear: jy, jMonth: jm, jDay: jd, dateKey, status: "active", hours: defH, stopNoWork: false, stopUnavailable: false, stopRepair: false, stopWeather: false, note: "", recordedUnitId: ru, updatedById: user.id },
        });
      }
      await tx.auditLog.create({
        data: {
          type: "save",
          actor: user.fullName,
          detail: `ثبت نهایی ماشین‌آلات کل کارگاه روز ${formatJalaliShortFromParts(jm, jd)} (${targets.length} دستگاه ذخیره خودکار).`,
        },
      });
    });
    return NextResponse.json({ ok: true, autoFilledCount: targets.length });
  }

  const [settings, monthState, unlock, unit] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.monthState.findUnique({ where: { monthKey } }),
    prisma.slotUnlock.findUnique({ where: { unitId_dateKey: { unitId, dateKey } } }),
    prisma.unit.findUnique({ where: { id: unitId } }),
  ]);
  if (!unit) return NextResponse.json({ error: "واحد یافت نشد." }, { status: 404 });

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

  const [homeMachines, guests, existingLogs] = await Promise.all([
    prisma.machine.findMany({
      where: { unitId, status: "active", ...(category !== "ALL" ? { category } : {}) },
      select: { id: true, category: true },
    }),
    prisma.guestAssignment.findMany({ where: { dateKey, kind: "machine" } }),
    prisma.machineLog.findMany({ where: { monthKey, jDay: jd }, select: { machineId: true, status: true } }),
  ]);

  const loanedOutIds = new Set(guests.filter((g) => g.toUnitId !== unitId).map((g) => g.itemId));
  const guestInIds = guests.filter((g) => g.toUnitId === unitId).map((g) => g.itemId);
  const guestMachines = guestInIds.length
    ? await prisma.machine.findMany({
        where: { id: { in: guestInIds }, ...(category !== "ALL" ? { category } : {}) },
        select: { id: true, category: true },
      })
    : [];
  const existingSet = new Set(existingLogs.filter((l) => l.status !== "unlogged").map((l) => l.machineId));

  const targets = [
    ...homeMachines.filter((m) => !loanedOutIds.has(m.id)),
    ...guestMachines,
  ].filter((m) => !existingSet.has(m.id));

  await prisma.$transaction(async (tx) => {
    for (const m of targets) {
      const defH = m.category === "LIGHT" ? 12 : 9;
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
          recordedUnitId: unitId,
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
          recordedUnitId: unitId,
          updatedById: user.id,
        },
      });
    }
    await tx.auditLog.create({
      data: {
        type: "save",
        actor: user.fullName,
        detail: `ثبت نهایی ماشین‌آلات روز ${formatJalaliShortFromParts(jm, jd)} برای ${unit.name} (${targets.length} دستگاه ذخیره خودکار).`,
      },
    });
  });

  return NextResponse.json({ ok: true, autoFilledCount: targets.length });
}
