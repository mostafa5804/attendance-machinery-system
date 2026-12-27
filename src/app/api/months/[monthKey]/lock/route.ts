import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getDaysInJalaliMonth, getMonthTitleFa, parseMonthKey } from "@/lib/jalali";

const schema = z.object({
  locked: z.boolean(),
  reason: z.string().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ monthKey: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;

  const { monthKey } = await context.params;
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return NextResponse.json({ error: "فرمت ماه نامعتبر است." }, { status: 400 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400 });
  const { jy, jm } = parseMonthKey(monthKey);
  const daysInMonth = getDaysInJalaliMonth(jy, jm);

  const ms = await prisma.monthState.upsert({
    where: { monthKey },
    update: {
      isLocked: parsed.data.locked,
      lockedBy: parsed.data.locked ? user.fullName : null,
      lockedAt: parsed.data.locked ? new Date() : null,
      lockReason: parsed.data.reason || (parsed.data.locked ? "قفل نهایی توسط مدیر" : "بازگشایی قفل ماه"),
    },
    create: {
      monthKey,
      jYear: jy,
      jMonth: jm,
      daysInMonth,
      isLocked: parsed.data.locked,
      lockedBy: parsed.data.locked ? user.fullName : null,
      lockedAt: parsed.data.locked ? new Date() : null,
      lockReason: parsed.data.reason || "",
    },
  });

  await prisma.auditLog.create({
    data: {
      type: "settings",
      actor: user.fullName,
      detail: `${parsed.data.locked ? "قفل نهایی" : "بازگشایی قفل"} ماه ${getMonthTitleFa(monthKey)}${parsed.data.reason ? ` (${parsed.data.reason})` : ""}.`,
    },
  });
  return NextResponse.json({ ok: true, monthState: ms });
}
