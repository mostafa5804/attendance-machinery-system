import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import { g2j, monthKeyFrom } from "@/lib/jalali";
import { getPantryDailyData } from "@/lib/pantry";

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "شما دسترسی مشاهده پنل آبدارخانه را ندارید." }, { status: 403 });
  }

  const rawDateKey = req.nextUrl.searchParams.get("dateKey") || "";
  const { settings: _s, jy: _jy, jm: _jm, jd: _jd, ...payload } = await getPantryDailyData(rawDateKey);
  return NextResponse.json(payload);
}

const putSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  foodNote: z.string().max(1000).optional(),
  status: z.enum(["open", "finalized"]).optional(),
});

export async function PUT(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "شما دسترسی ثبت در پنل آبدارخانه را ندارید." }, { status: 403 });
  }

  const parsed = putSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "اطلاعات ارسالی نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  const [gy, gm, gd] = d.dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  const existingSummary = await prisma.pantryDaySummary.findUnique({ where: { dateKey: d.dateKey } });
  if (existingSummary?.status === "finalized" && !isFullAccess) {
    return NextResponse.json({ error: "آمار این روز نهایی شده است." }, { status: 423 });
  }
  if (d.status === "open" && existingSummary?.status === "finalized" && !isFullAccess) {
    return NextResponse.json({ error: "فقط مدیر سایت یا سرپرست کارگاه مجاز به بازگشایی است." }, { status: 403 });
  }

  const nextStatus = d.status ?? existingSummary?.status ?? "open";
  const keepFinalized = existingSummary?.status === "finalized" && nextStatus === "finalized";
  await prisma.pantryDaySummary.upsert({
    where: { dateKey: d.dateKey },
    update: {
      status: nextStatus,
      foodNote: d.foodNote !== undefined ? d.foodNote.trim() : existingSummary?.foodNote ?? "",
      finalizedBy: nextStatus === "finalized" ? (keepFinalized ? existingSummary?.finalizedBy || user.fullName : user.fullName) : "",
      finalizedAt: nextStatus === "finalized" ? (keepFinalized ? existingSummary?.finalizedAt || new Date() : new Date()) : null,
    },
    create: {
      dateKey: d.dateKey,
      monthKey,
      jYear: jy,
      jMonth: jm,
      jDay: jd,
      status: nextStatus,
      foodNote: d.foodNote?.trim() || "",
      finalizedBy: nextStatus === "finalized" ? user.fullName : "",
      finalizedAt: nextStatus === "finalized" ? new Date() : null,
    },
  });

  return NextResponse.json({ ok: true });
}
