import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getLockInfo } from "@/lib/domain";
import { g2j, monthKeyFrom } from "@/lib/jalali";

const schema = z.object({
  unitId: z.string().min(1),
  machineId: z.string().min(1),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["active", "standby", "breakdown", "leave"]),
  hours: z.number().min(0).max(24),
  stopNoWork: z.boolean().optional(),
  stopUnavailable: z.boolean().optional(),
  stopRepair: z.boolean().optional(),
  stopWeather: z.boolean().optional(),
  note: z.string().max(300).optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "داده‌های ماشین‌آلات نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  if (user.role === "SUPERVISOR" && user.unitId !== d.unitId) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به این واحد." }, { status: 403 });
  }

  const [gy, gm, gd] = d.dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  const isAllManager = (user.role === "MANAGER" || user.role === "SITE_SUPERVISOR") && d.unitId === "all";
  const [settings, monthState, unlock, machine, guest] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.monthState.findUnique({ where: { monthKey } }),
    isAllManager ? Promise.resolve(null) : prisma.slotUnlock.findUnique({ where: { unitId_dateKey: { unitId: d.unitId, dateKey: d.dateKey } } }),
    prisma.machine.findUnique({ where: { id: d.machineId } }),
    prisma.guestAssignment.findUnique({
      where: { dateKey_kind_itemId: { dateKey: d.dateKey, kind: "machine", itemId: d.machineId } },
    }),
  ]);
  if (!machine) return NextResponse.json({ error: "دستگاه یافت نشد." }, { status: 404 });

  if (!isAllManager && guest && guest.toUnitId !== d.unitId) {
    return NextResponse.json(
      { error: `قفل ضد‌تکرار: دستگاه ${machine.type} در این تاریخ به‌عنوان کمکی در واحد دیگری ثبت شده است.` },
      { status: 409 }
    );
  }
  if (user.role === "SUPERVISOR" && machine.unitId !== d.unitId && (!guest || guest.toUnitId !== d.unitId)) {
    return NextResponse.json({ error: "این دستگاه متعلق به واحد شما نیست." }, { status: 403 });
  }

  const lockInfo = getLockInfo({
    dateKey: d.dateKey,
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

  const recUnitId = isAllManager ? (guest ? guest.toUnitId : machine.unitId) : d.unitId;
  const saved = await prisma.machineLog.upsert({
    where: {
      machineId_monthKey_jDay: { machineId: machine.id, monthKey, jDay: jd },
    },
    update: {
      status: d.status,
      hours: d.hours,
      stopNoWork: Boolean(d.stopNoWork),
      stopUnavailable: Boolean(d.stopUnavailable),
      stopRepair: Boolean(d.stopRepair),
      stopWeather: Boolean(d.stopWeather),
      note: d.note ?? "",
      dateKey: d.dateKey,
      recordedUnitId: recUnitId,
      updatedById: user.id,
    },
    create: {
      machineId: machine.id,
      monthKey,
      jYear: jy,
      jMonth: jm,
      jDay: jd,
      dateKey: d.dateKey,
      status: d.status,
      hours: d.hours,
      stopNoWork: Boolean(d.stopNoWork),
      stopUnavailable: Boolean(d.stopUnavailable),
      stopRepair: Boolean(d.stopRepair),
      stopWeather: Boolean(d.stopWeather),
      note: d.note ?? "",
      recordedUnitId: recUnitId,
      updatedById: user.id,
    },
  });

  if (lockInfo.isMonthLocked && (user.role === "MANAGER" || user.role === "SITE_SUPERVISOR")) {
    await prisma.auditLog.create({
      data: {
        type: "save",
        actor: user.fullName,
        detail: `اصلاح مستقیم ماشین‌آلات با اختیار کامل در ماه قفل‌شده ${monthKey} (${machine.type}، روز ${jd}).`,
      },
    });
  }

  return NextResponse.json({ ok: true, log: saved });
}
