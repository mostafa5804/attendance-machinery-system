import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { cleanupOldNotifications } from "@/lib/webpush";

export async function GET() {
  const { user, error } = await requireUser();
  if (error || !user) return error!;

  // Periodic lightweight cleanup (fire-and-forget safe)
  cleanupOldNotifications().catch(() => null);

  const items = await prisma.userNotification.findMany({
    where: { userId: user.id, dismissedAt: null },
    orderBy: { createdAt: "desc" },
    take: 60,
  });

  const unreadCount = items.filter((n) => !n.isRead).length;
  return NextResponse.json({
    unreadCount,
    notifications: items.map((n) => ({
      id: n.id,
      category: n.category,
      title: n.title,
      body: n.body,
      linkTab: n.linkTab,
      senderName: n.senderName,
      isRead: n.isRead,
      readAt: n.readAt ? n.readAt.toISOString() : null,
      createdAt: n.createdAt.toISOString(),
    })),
  });
}

const patchSchema = z.object({
  action: z.enum(["read_all", "clear_read", "clear_all"]),
});

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "عملیات نامعتبر است." }, { status: 400 });
  }
  const now = new Date();
  if (parsed.data.action === "read_all") {
    await prisma.userNotification.updateMany({
      where: { userId: user.id, isRead: false, dismissedAt: null },
      data: { isRead: true, readAt: now },
    });
  } else if (parsed.data.action === "clear_read") {
    await prisma.userNotification.updateMany({
      where: { userId: user.id, isRead: true, dismissedAt: null },
      data: { dismissedAt: now },
    });
  } else if (parsed.data.action === "clear_all") {
    await prisma.userNotification.updateMany({
      where: { userId: user.id, dismissedAt: null },
      data: { isRead: true, readAt: now, dismissedAt: now },
    });
  }

  return NextResponse.json({ ok: true });
}
