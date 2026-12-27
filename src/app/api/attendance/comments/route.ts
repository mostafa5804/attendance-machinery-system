import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { g2j, jalaliToDateKey, monthKeyFrom, parseMonthKey, toFa } from "@/lib/jalali";
import { notifyUsers } from "@/lib/webpush";

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (user.role === "PANTRY") {
    return NextResponse.json({ comments: [] });
  }

  const monthKey = req.nextUrl.searchParams.get("monthKey") || "";
  const workerId = req.nextUrl.searchParams.get("workerId") || "";

  const where: Record<string, unknown> = {};
  if (/^\d{4}-\d{2}$/.test(monthKey)) where.monthKey = monthKey;
  if (workerId) where.workerId = workerId;

  const isSupOnly = user.role === "SUPERVISOR" && !hasHrPrivileges(user);
  if (isSupOnly && user.unitId) {
    const unitWorkers = await prisma.worker.findMany({
      where: { unitId: user.unitId },
      select: { id: true },
    });
    where.workerId = workerId ? workerId : { in: unitWorkers.map((w) => w.id) };
  }

  const comments = await prisma.attendanceComment.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  return NextResponse.json({
    comments: comments.map((c) => ({
      id: c.id,
      workerId: c.workerId,
      monthKey: c.monthKey,
      jDay: c.jDay,
      dateKey: c.dateKey,
      authorId: c.authorId,
      authorName: c.authorName,
      authorRole: c.authorRole,
      body: c.body,
      suggestedStatus: c.suggestedStatus,
      suggestedOvertime: c.suggestedOvertime,
      applyStatus: c.applyStatus,
      reviewedBy: c.reviewedBy,
      reviewedAt: c.reviewedAt ? c.reviewedAt.toISOString() : null,
      createdAt: c.createdAt.toISOString(),
    })),
  });
}

const postSchema = z.object({
  workerId: z.string().min(1),
  monthKey: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  jDay: z.number().int().min(1).max(31).optional(),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  body: z.string().min(2).max(600),
  suggestedStatus: z.enum(["", "present", "absent", "leave", "mission"]).optional(),
  suggestedOvertime: z.number().min(0).max(16).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER", "ADMIN_HR"]);
  if (error || !user) return error!;

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "متن یادداشت/کامنت نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  const worker = await prisma.worker.findUnique({ where: { id: d.workerId } });
  if (!worker) return NextResponse.json({ error: "نیرو یافت نشد." }, { status: 404 });

  if (user.role === "SUPERVISOR" && !hasHrPrivileges(user) && worker.unitId !== user.unitId) {
    return NextResponse.json({ error: "فقط مجاز به ثبت کامنت برای نفرات واحد خودتان هستید." }, { status: 403 });
  }

  let mk = d.monthKey || "";
  let jd = d.jDay || 1;
  let dk = d.dateKey || "";
  if (dk && (!mk || !d.jDay)) {
    const [gy, gm, gd] = dk.split("-").map(Number);
    const [jy, jm, jDay] = g2j(gy, gm, gd);
    mk = monthKeyFrom(jy, jm);
    jd = jDay;
  } else if (mk && d.jDay && !dk) {
    const { jy, jm } = parseMonthKey(mk);
    dk = jalaliToDateKey(jy, jm, jd);
  }
  if (!mk || !dk) {
    return NextResponse.json({ error: "تاریخ سلول مشخص نیست." }, { status: 400 });
  }

  const created = await prisma.attendanceComment.create({
    data: {
      workerId: worker.id,
      monthKey: mk,
      jDay: jd,
      dateKey: dk,
      authorId: user.id,
      authorName: user.fullName,
      authorRole: user.role,
      body: d.body.trim(),
      suggestedStatus: d.suggestedStatus || "",
      suggestedOvertime: d.suggestedOvertime ?? null,
      applyStatus: "pending",
    },
  });

  // Notify unit supervisor (and manager/site supervisor if authored by supervisor)
  const targetUsers = await prisma.user.findMany({
    where: {
      isActive: true,
      id: { not: user.id },
      OR: [
        { role: "SUPERVISOR", unitId: worker.unitId },
        ...(user.role === "SUPERVISOR" ? [{ role: { in: ["MANAGER", "SITE_SUPERVISOR"] } }] : []),
      ],
    },
    select: { id: true },
  });

  if (targetUsers.length > 0) {
    await notifyUsers({
      userIds: targetUsers.map((u) => u.id),
      category: "comment",
      title: `کامنت کارکرد برای ${worker.fullName} (روز ${toFa(jd)})`,
      body: `${user.fullName}: ${d.body.trim()}`,
      linkTab: "monthly",
      senderName: user.fullName,
      sendPush: true,
    });
  }

  return NextResponse.json({ ok: true, comment: created });
}
