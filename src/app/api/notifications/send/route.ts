import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { notifyUsers } from "@/lib/webpush";

const schema = z.object({
  targetMode: z.enum(["all_supervisors", "units", "users"]),
  unitIds: z.array(z.string()).optional(),
  userIds: z.array(z.string()).optional(),
  category: z.enum(["reminder", "warning", "birthday", "general"]).default("general"),
  title: z.string().min(2).max(120),
  body: z.string().min(2).max(1000),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;
  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  if (!isFullAccess && !hasHrPrivileges(user)) {
    return NextResponse.json({ error: "فقط مدیر سایت، سرپرست کارگاه و اداری مجاز به ارسال پیام هستند." }, { status: 403 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "عنوان و متن پیام الزامی است." }, { status: 400 });
  }
  const d = parsed.data;

  let targetUserIds: string[] = [];
  if (d.targetMode === "all_supervisors") {
    const sups = await prisma.user.findMany({
      where: { isActive: true, role: { in: ["SUPERVISOR", "SITE_SUPERVISOR"] } },
      select: { id: true },
    });
    targetUserIds = sups.map((u) => u.id);
  } else if (d.targetMode === "units" && d.unitIds?.length) {
    const sups = await prisma.user.findMany({
      where: { isActive: true, unitId: { in: d.unitIds } },
      select: { id: true },
    });
    targetUserIds = sups.map((u) => u.id);
  } else if (d.targetMode === "users" && d.userIds?.length) {
    targetUserIds = d.userIds;
  }

  if (targetUserIds.length === 0) {
    return NextResponse.json({ error: "هیچ گیرنده‌ای برای این انتخاب یافت نشد." }, { status: 400 });
  }

  const res = await notifyUsers({
    userIds: targetUserIds,
    category: d.category,
    title: d.title.trim(),
    body: d.body.trim(),
    senderName: user.fullName,
    sendPush: true,
  });

  await prisma.auditLog.create({
    data: {
      type: "alert",
      actor: user.fullName,
      detail: `ارسال اعلان (${d.category}) به ${res.created} کاربر (Web Push ارسال‌شده: ${res.pushSent}): ${d.title.trim()}`,
    },
  });

  return NextResponse.json({ ok: true, recipients: res.created, pushSent: res.pushSent });
}
