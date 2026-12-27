import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

export async function PATCH(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  const { id } = await context.params;

  await prisma.userNotification.updateMany({
    where: { id, userId: user.id },
    data: { isRead: true, readAt: new Date() },
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  const { id } = await context.params;

  const now = new Date();
  await prisma.userNotification.updateMany({
    where: { id, userId: user.id },
    data: { isRead: true, readAt: now, dismissedAt: now },
  });
  return NextResponse.json({ ok: true });
}
