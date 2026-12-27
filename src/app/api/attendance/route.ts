import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getLockInfo } from "@/lib/domain";
import { g2j, monthKeyFrom } from "@/lib/jalali";

const recordSchema = z.object({
  workerId: z.string().min(1),
  status: z.enum(["present", "absent", "leave", "mission", "settled"]),
  baseHours: z.number().min(0).max(24).optional(),
  overtime: z.number().min(0).max(16).optional(),
  note: z.string().max(300).optional(),
});

const payloadSchema = z.object({
  unitId: z.string().min(1),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  records: z.array(recordSchema).min(1),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const body = await req.json().catch(() => null);
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "داده‌های ارسالی نامعتبر است." }, { status: 400 });
  }
  const { unitId, dateKey, records } = parsed.data;

  // Supervisors can ONLY edit their own unit
  if (user.role === "SUPERVISOR" && user.unitId !== unitId) {
    return NextResponse.json(
      { error: "شما فقط مجاز به ثبت کارکرد واحد خودتان هستید." },
      { status: 403 }
    );
  }

  const [gy, gm, gd] = dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  const isAllManager = (user.role === "MANAGER" || user.role === "SITE_SUPERVISOR") && unitId === "all";
  const [settings, monthState, unlock, guests] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.monthState.findUnique({ where: { monthKey } }),
    isAllManager ? Promise.resolve(null) : prisma.slotUnlock.findUnique({ where: { unitId_dateKey: { unitId, dateKey } } }),
    prisma.guestAssignment.findMany({ where: { dateKey, kind: "worker" } }),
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
    return NextResponse.json(
      {
        error: lockInfo.isMonthLocked
          ? "این ماه قفل نهایی شده است و امکان ویرایش وجود ندارد."
          : "مهلت ۴۸ ساعته ویرایش این روز به پایان رسیده است.",
      },
      { status: 423 }
    );
  }
  if (lockInfo.isMonthLocked && user.role !== "MANAGER" && user.role !== "SITE_SUPERVISOR") {
    return NextResponse.json(
      { error: "این ماه قفل نهایی شده است. ابتدا قفل ماه را بازگشایی کنید." },
      { status: 423 }
    );
  }

  const stdHours = settings?.standardShiftHours ?? 10;
  const guestMap = new Map(guests.map((g) => [g.itemId, g]));

  // Anti-Duplicate Guard check — validate ALL rows before writing inside transaction
  const workerIds = records.map((r) => r.workerId);
  const dbWorkers = await prisma.worker.findMany({ where: { id: { in: workerIds } } });
  const workerMap = new Map(dbWorkers.map((w) => [w.id, w]));

  const validatedWrites: Array<{
    workerId: string;
    status: string;
    baseHours: number;
    overtime: number;
    totalHours: number;
    note: string;
    recUnitId: string;
  }> = [];

  for (const r of records) {
    const w = workerMap.get(r.workerId);
    if (!w) continue;
    const g = guestMap.get(w.id);

    // If loaned out as guest to ANOTHER unit on this dateKey, block duplicate logging from home unit!
    if (!isAllManager && g && g.toUnitId !== unitId) {
      return NextResponse.json(
        {
          error: `قفل ضد‌تکرار: ${w.fullName} در این تاریخ به‌عنوان نیروی مهمان در واحد دیگری ثبت شده است.`,
        },
        { status: 409 }
      );
    }
    // Supervisors can only log workers belonging to their unit OR assigned as guest TO their unit
    if (user.role === "SUPERVISOR" && w.unitId !== unitId && (!g || g.toUnitId !== unitId)) {
      return NextResponse.json(
        { error: `${w.fullName} متعلق به واحد شما نیست.` },
        { status: 403 }
      );
    }

    const isZero = r.status === "absent" || r.status === "leave" || r.status === "settled";
    const baseHours = isZero ? 0 : r.baseHours ?? stdHours;
    const overtime = isZero ? 0 : r.overtime ?? 0;
    const totalHours = isZero ? 0 : baseHours + overtime;
    const recUnitId = isAllManager ? (g ? g.toUnitId : w.unitId) : unitId;

    validatedWrites.push({
      workerId: w.id,
      status: r.status,
      baseHours,
      overtime,
      totalHours,
      note: r.note ?? "",
      recUnitId,
    });
  }

  await prisma.$transaction(async (tx) => {
    for (const vw of validatedWrites) {
      await tx.attendanceRecord.upsert({
        where: {
          workerId_monthKey_jDay: { workerId: vw.workerId, monthKey, jDay: jd },
        },
        update: {
          status: vw.status,
          baseHours: vw.baseHours,
          overtime: vw.overtime,
          totalHours: vw.totalHours,
          note: vw.note,
          dateKey,
          recordedUnitId: vw.recUnitId,
          updatedById: user.id,
        },
        create: {
          workerId: vw.workerId,
          monthKey,
          jYear: jy,
          jMonth: jm,
          jDay: jd,
          dateKey,
          status: vw.status,
          baseHours: vw.baseHours,
          overtime: vw.overtime,
          totalHours: vw.totalHours,
          note: vw.note,
          recordedUnitId: vw.recUnitId,
          updatedById: user.id,
        },
      });
    }
    if (lockInfo.isMonthLocked && (user.role === "MANAGER" || user.role === "SITE_SUPERVISOR")) {
      await tx.auditLog.create({
        data: {
          type: "save",
          actor: user.fullName,
          detail: `اصلاح مستقیم با اختیار کامل در ماه قفل‌شده ${monthKey} (روز ${jd}، ${validatedWrites.length} نفر).`,
        },
      });
    }
  });

  return NextResponse.json({ ok: true, count: validatedWrites.length });
}
