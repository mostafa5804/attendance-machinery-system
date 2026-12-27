import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { parseMonthKey } from "@/lib/jalali";

const postSchema = z.object({
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  jDay: z.number().int().min(1).max(31),
  title: z.string().min(1).max(120),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات تعطیلی نامعتبر است." }, { status: 400 });
  const { monthKey, jDay, title } = parsed.data;
  const { jy, jm } = parseMonthKey(monthKey);

  const hol = await prisma.customHoliday.upsert({
    where: { monthKey_jDay: { monthKey, jDay } },
    update: { title: title.trim() },
    create: { monthKey, jYear: jy, jMonth: jm, jDay, title: title.trim() },
  });
  await prisma.auditLog.create({
    data: { type: "settings", actor: user.fullName, detail: `افزودن تعطیلی رسمی ${monthKey}/${jDay}: ${title.trim()}.` },
  });
  return NextResponse.json({ ok: true, holiday: hol });
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const monthKey = req.nextUrl.searchParams.get("monthKey") || "";
  const jDay = Number(req.nextUrl.searchParams.get("jDay"));
  if (!monthKey || !jDay) return NextResponse.json({ error: "پارامتر ناقص است." }, { status: 400 });

  await prisma.customHoliday.deleteMany({ where: { monthKey, jDay } });
  return NextResponse.json({ ok: true });
}
