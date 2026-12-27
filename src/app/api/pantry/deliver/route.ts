import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import { g2j, monthKeyFrom } from "@/lib/jalali";

const deliverSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workerId: z.string().min(1).optional(),
  unitId: z.string().min(1).optional(),
  delivered: z.boolean(),
  deliveredAll: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "شما دسترسی ثبت تحویل غذا را ندارید." }, { status: 403 });
  }

  const parsed = deliverSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "اطلاعات ارسالی نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";

  const summary = await prisma.pantryDaySummary.findUnique({ where: { dateKey: d.dateKey } });
  if (summary?.status === "finalized" && !isFullAccess) {
    return NextResponse.json(
      { error: "آمار این روز نهایی شده است و امکان تغییر وضعیت تحویل وجود ندارد." },
      { status: 423 }
    );
  }

  const [gy, gm, gd] = d.dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);
  const now = d.delivered ? new Date() : null;
  const by = d.delivered ? user.fullName : "";

  if (d.deliveredAll && d.unitId) {
    const [attRecords, workers, guests] = await Promise.all([
      prisma.attendanceRecord.findMany({
        where: { dateKey: d.dateKey, status: "present" },
        select: { workerId: true, recordedUnitId: true },
      }),
      prisma.worker.findMany({ select: { id: true, unitId: true } }),
      prisma.guestAssignment.findMany({ where: { dateKey: d.dateKey, kind: "worker" } }),
    ]);
    const workerUnit = new Map(workers.map((w) => [w.id, w.unitId]));
    const guestUnit = new Map(guests.map((g) => [g.itemId, g.toUnitId]));

    const targetIds = Array.from(
      new Set(
        attRecords
          .filter((r) => (r.recordedUnitId || guestUnit.get(r.workerId) || workerUnit.get(r.workerId)) === d.unitId)
          .map((r) => r.workerId)
      )
    );

    await prisma.$transaction(
      targetIds.map((wid) =>
        prisma.pantryMealDelivery.upsert({
          where: { dateKey_workerId: { dateKey: d.dateKey, workerId: wid } },
          update: { delivered: d.delivered, deliveredAt: now, deliveredBy: by },
          create: {
            dateKey: d.dateKey,
            monthKey,
            jYear: jy,
            jMonth: jm,
            jDay: jd,
            workerId: wid,
            delivered: d.delivered,
            deliveredAt: now,
            deliveredBy: by,
          },
        })
      )
    );
    return NextResponse.json({
      ok: true,
      count: targetIds.length,
      deliveredAt: now ? now.toISOString() : null,
      deliveredBy: by,
    });
  }

  if (!d.workerId) {
    return NextResponse.json({ error: "شناسه نیرو الزامی است." }, { status: 400 });
  }

  const saved = await prisma.pantryMealDelivery.upsert({
    where: { dateKey_workerId: { dateKey: d.dateKey, workerId: d.workerId } },
    update: { delivered: d.delivered, deliveredAt: now, deliveredBy: by },
    create: {
      dateKey: d.dateKey,
      monthKey,
      jYear: jy,
      jMonth: jm,
      jDay: jd,
      workerId: d.workerId,
      delivered: d.delivered,
      deliveredAt: now,
      deliveredBy: by,
    },
  });

  return NextResponse.json({
    ok: true,
    workerId: saved.workerId,
    delivered: saved.delivered,
    deliveredAt: saved.deliveredAt ? saved.deliveredAt.toISOString() : null,
    deliveredBy: saved.deliveredBy,
  });
}
