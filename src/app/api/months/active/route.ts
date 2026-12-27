import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getMonthTitleFa } from "@/lib/jalali";

const schema = z.object({ monthKey: z.string().regex(/^\d{4}-\d{2}$/) });

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "فرمت ماه نامعتبر است." }, { status: 400 });

  await prisma.systemSetting.upsert({
    where: { id: "default" },
    update: { activeMonthKey: parsed.data.monthKey },
    create: { id: "default", activeMonthKey: parsed.data.monthKey },
  });
  await prisma.auditLog.create({
    data: {
      type: "settings",
      actor: user.fullName,
      detail: `تعیین ماه فعال سرپرستان: ${getMonthTitleFa(parsed.data.monthKey)}.`,
    },
  });
  return NextResponse.json({ ok: true, activeMonthKey: parsed.data.monthKey });
}
