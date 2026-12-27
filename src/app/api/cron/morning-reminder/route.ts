import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cleanupOldNotifications, notifyUsers } from "@/lib/webpush";

function getTehranTodayDateKey(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
}

export async function POST(req: NextRequest) {
  const secret = (process.env.CRON_SECRET || "").trim();
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!secret || token !== secret) {
    return NextResponse.json({ error: "Unauthorized cron trigger" }, { status: 401 });
  }

  const cleaned = await cleanupOldNotifications();
  const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  if (settings && settings.pantryReminderEnabled === false) {
    return NextResponse.json({ ok: true, skipped: "disabled_in_settings", cleaned });
  }

  const todayKey = getTehranTodayDateKey();
  const [activeUnits, submissions, supervisors] = await Promise.all([
    prisma.unit.findMany({ where: { status: "active" }, select: { id: true, name: true } }),
    prisma.dailySubmission.findMany({ where: { dateKey: todayKey }, select: { unitId: true } }),
    prisma.user.findMany({
      where: { isActive: true, role: "SUPERVISOR", muteReminders: false },
      select: { id: true, unitId: true, fullName: true },
    }),
  ]);

  const submittedUnits = new Set(submissions.map((s) => s.unitId));
  const activeUnitSet = new Set(activeUnits.map((u) => u.id));
  const targetUserIds = supervisors
    .filter((sup) => sup.unitId && activeUnitSet.has(sup.unitId) && !submittedUnits.has(sup.unitId))
    .map((sup) => sup.id);

  const res = await notifyUsers({
    userIds: targetUserIds,
    category: "reminder",
    title: "یادآوری ساعت ۰۹:۰۰ — ثبت کارکرد و ناهار امروز",
    body: "یادآوری: لطفاً لیست حضور و غیاب و ناهار امروز واحد خود را ثبت کنید.",
    linkTab: "attendance",
    senderName: "سیستم یادآور خودکار",
    sendPush: true,
  });

  return NextResponse.json({
    ok: true,
    dateKey: todayKey,
    notifiedUsers: res.created,
    pushSent: res.pushSent,
    cleanedOldNotifications: cleaned,
  });
}
