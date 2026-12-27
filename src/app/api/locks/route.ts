import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const postSchema = z.object({
  unitId: z.string().min(1),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().min(1),
  durationMinutes: z.number().int().min(5).max(10080).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "دلیل بازگشایی الزامی است." }, { status: 400 });

  const { unitId, dateKey, reason, durationMinutes } = parsed.data;
  const expiresAt = durationMinutes ? new Date(Date.now() + durationMinutes * 60_000) : null;
  const unlock = await prisma.slotUnlock.upsert({
    where: { unitId_dateKey: { unitId, dateKey } },
    update: { reason: reason.trim(), unlockedBy: user.fullName, unlockedAt: new Date(), expiresAt },
    create: { unitId, dateKey, reason: reason.trim(), unlockedBy: user.fullName, expiresAt },
  });
  await prisma.auditLog.create({
    data: {
      type: "unlock",
      actor: user.fullName,
      detail: `بازگشایی قفل ${unitId} (${dateKey})${durationMinutes ? ` با فرجه ${durationMinutes} دقیقه` : " (بدون محدودیت زمانی)"}: ${reason.trim()}.`,
    },
  });
  return NextResponse.json({ ok: true, unlock });
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const unitId = req.nextUrl.searchParams.get("unitId") || "";
  const dateKey = req.nextUrl.searchParams.get("dateKey") || "";
  if (!unitId || !dateKey) return NextResponse.json({ error: "پارامتر ناقص است." }, { status: 400 });

  await prisma.slotUnlock.deleteMany({ where: { unitId, dateKey } });
  // Also expire any active timed UnlockRequest for this unit/date so countdown timers immediately stop
  await prisma.unlockRequest.updateMany({
    where: {
      unitId,
      dateKey,
      status: "approved_unlock",
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    data: {
      expiresAt: new Date(),
      reviewNote: "فرجه توسط مدیر پیش از موعد بسته شد.",
    },
  });
  await prisma.auditLog.create({
    data: { type: "unlock", actor: user.fullName, detail: `قفل مجدد ${unitId} (${dateKey}).` },
  });
  return NextResponse.json({ ok: true });
}
