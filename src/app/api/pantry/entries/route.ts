import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import { g2j, monthKeyFrom } from "@/lib/jalali";

const postSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  section: z.enum(["client", "guest"]),
  fullName: z.string().min(1).max(120),
  count: z.number().int().min(1).max(500).default(1),
  hostUnitId: z.string().optional(),
  note: z.string().max(250).optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "فقط آبدارخانه و مدیر مجاز به ثبت کارفرما و مهمان هستند." }, { status: 403 });
  }

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "نام و تعداد معتبر الزامی است." }, { status: 400 });
  }
  const d = parsed.data;
  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  const summary = await prisma.pantryDaySummary.findUnique({ where: { dateKey: d.dateKey } });
  if (summary?.status === "finalized" && !isFullAccess) {
    return NextResponse.json({ error: "آمار این روز نهایی شده است." }, { status: 423 });
  }

  const [gy, gm, gd] = d.dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  const created = await prisma.pantryManualEntry.create({
    data: {
      dateKey: d.dateKey,
      monthKey,
      jYear: jy,
      jMonth: jm,
      jDay: jd,
      section: d.section,
      fullName: d.fullName.trim(),
      count: d.count,
      hostUnitId: d.hostUnitId?.trim() || null,
      note: d.note?.trim() || "",
      createdBy: user.fullName,
    },
  });

  return NextResponse.json({ ok: true, entry: created });
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "شناسه الزامی است." }, { status: 400 });

  const existing = await prisma.pantryManualEntry.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "مورد یافت نشد." }, { status: 404 });

  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  const summary = await prisma.pantryDaySummary.findUnique({ where: { dateKey: existing.dateKey } });
  if (summary?.status === "finalized" && !isFullAccess) {
    return NextResponse.json({ error: "آمار این روز نهایی شده است." }, { status: 423 });
  }

  await prisma.pantryManualEntry.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
