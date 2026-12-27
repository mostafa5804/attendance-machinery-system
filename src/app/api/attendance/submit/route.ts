import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getLockInfo } from "@/lib/domain";
import { formatJalaliShortFromParts, g2j, monthKeyFrom } from "@/lib/jalali";

const schema = z.object({
  unitId: z.string().min(1),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totalHours: z.number().optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400 });
  }
  const { unitId, dateKey, totalHours } = parsed.data;
  if (user.role === "SUPERVISOR" && user.unitId !== unitId) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به این واحد." }, { status: 403 });
  }

  const [gy, gm, gd] = dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  const isAllManager = (user.role === "MANAGER" || user.role === "SITE_SUPERVISOR") && unitId === "all";
  if (isAllManager) {
    const [settings, activeUnits, allActiveWorkers, guestsOnDay, existingRecs] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { id: "default" } }),
      prisma.unit.findMany({ where: { status: "active" } }),
      prisma.worker.findMany({ where: { status: "active" }, select: { id: true, unitId: true } }),
      prisma.guestAssignment.findMany({ where: { dateKey, kind: "worker" } }),
      prisma.attendanceRecord.findMany({ where: { monthKey, jDay: jd }, select: { workerId: true, status: true } }),
    ]);
    const stdHours = settings?.standardShiftHours ?? 10;
    const guestMap = new Map(guestsOnDay.map((g) => [g.itemId, g.toUnitId]));
    const existingSet = new Set(existingRecs.filter((r) => r.status !== "unlogged").map((r) => r.workerId));
    const missing = allActiveWorkers.filter((w) => !existingSet.has(w.id));

    await prisma.$transaction(async (tx) => {
      for (const w of missing) {
        const ru = guestMap.get(w.id) || w.unitId;
        await tx.attendanceRecord.upsert({
          where: { workerId_monthKey_jDay: { workerId: w.id, monthKey, jDay: jd } },
          update: { status: "present", baseHours: stdHours, overtime: 0, totalHours: stdHours, dateKey, recordedUnitId: ru, updatedById: user.id },
          create: { workerId: w.id, monthKey, jYear: jy, jMonth: jm, jDay: jd, dateKey, status: "present", baseHours: stdHours, overtime: 0, totalHours: stdHours, note: "", recordedUnitId: ru, updatedById: user.id },
        });
      }
      for (const u of activeUnits) {
        await tx.dailySubmission.upsert({
          where: { unitId_dateKey: { unitId: u.id, dateKey } },
          update: { submittedBy: user.fullName, submittedAt: new Date(), monthKey, jDay: jd },
          create: { unitId: u.id, dateKey, monthKey, jDay: jd, submittedBy: user.fullName },
        });
      }
      await tx.auditLog.create({
        data: {
          type: "save",
          actor: user.fullName,
          detail: `ثبت نهایی کل کارگاه برای روز ${formatJalaliShortFromParts(jm, jd)} (${activeUnits.length} واحد، ${missing.length} نفر ذخیره خودکار).`,
        },
      });
    });
    return NextResponse.json({ ok: true, autoFilledCount: missing.length });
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

  const stdHours = settings?.standardShiftHours ?? 10;

  // Auto-persist default "present" records for any unlogged active/guest workers of this unit
  // so clicking "ثبت کارکرد روز" never leaves "-" holes in the monthly matrix!
  const [homeWorkers, guestsOnDay, existingRecs] = await Promise.all([
    prisma.worker.findMany({ where: { unitId, status: "active" }, select: { id: true } }),
    prisma.guestAssignment.findMany({ where: { dateKey, kind: "worker" } }),
    prisma.attendanceRecord.findMany({
      where: { monthKey, jDay: jd },
      select: { workerId: true, status: true },
    }),
  ]);

  const loanedOutIds = new Set(guestsOnDay.filter((g) => g.toUnitId !== unitId).map((g) => g.itemId));
  const guestInIds = guestsOnDay.filter((g) => g.toUnitId === unitId).map((g) => g.itemId);
  const existingSet = new Set(existingRecs.filter((r) => r.status !== "unlogged").map((r) => r.workerId));

  const targetWorkerIds = Array.from(
    new Set([
      ...homeWorkers.filter((w) => !loanedOutIds.has(w.id)).map((w) => w.id),
      ...guestInIds,
    ])
  ).filter((wid) => !existingSet.has(wid));

  const sub = await prisma.$transaction(async (tx) => {
    for (const wid of targetWorkerIds) {
      await tx.attendanceRecord.upsert({
        where: { workerId_monthKey_jDay: { workerId: wid, monthKey, jDay: jd } },
        update: {
          status: "present",
          baseHours: stdHours,
          overtime: 0,
          totalHours: stdHours,
          dateKey,
          recordedUnitId: unitId,
          updatedById: user.id,
        },
        create: {
          workerId: wid,
          monthKey,
          jYear: jy,
          jMonth: jm,
          jDay: jd,
          dateKey,
          status: "present",
          baseHours: stdHours,
          overtime: 0,
          totalHours: stdHours,
          note: "",
          recordedUnitId: unitId,
          updatedById: user.id,
        },
      });
    }

    const s = await tx.dailySubmission.upsert({
      where: { unitId_dateKey: { unitId, dateKey } },
      update: { submittedBy: user.fullName, submittedAt: new Date(), monthKey, jDay: jd },
      create: { unitId, dateKey, monthKey, jDay: jd, submittedBy: user.fullName },
    });

    await tx.auditLog.create({
      data: {
        type: "save",
        actor: user.fullName,
        detail: `ثبت نهایی کارکرد روز ${formatJalaliShortFromParts(jm, jd)} برای ${unit.name}${totalHours != null ? ` (${totalHours} ساعت)` : ""}${targetWorkerIds.length ? ` — ذخیره خودکار ${targetWorkerIds.length} نفر حاضر` : ""}.`,
      },
    });

    return s;
  });

  return NextResponse.json({ ok: true, submission: sub, autoFilledCount: targetWorkerIds.length });
}
