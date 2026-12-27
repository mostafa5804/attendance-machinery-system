import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const schema = z.object({
  status: z.enum(["new", "review", "progress", "done"]),
  note: z.string().max(300).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ alertId: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;

  const { alertId } = await context.params;
  const isMachAlert = alertId.startsWith("brk_") || alertId.startsWith("std_");
  if (user.role === "ADMIN_HR" && isMachAlert) {
    return NextResponse.json({ error: "دسترسی به هشدارهای ماشین‌آلات مجاز نیست." }, { status: 403 });
  }
  if (user.role === "SUPERVISOR" && user.unitId) {
    if (alertId.startsWith("miss_") || alertId.startsWith("unl_")) {
      if (!alertId.includes(user.unitId)) {
        return NextResponse.json({ error: "دسترسی به هشدار واحد دیگر مجاز نیست." }, { status: 403 });
      }
    } else if (alertId.startsWith("brk_") || alertId.startsWith("std_")) {
      const mId = alertId.split("_").slice(1, -1).join("_") || alertId.slice(4);
      const mach = await prisma.machine.findUnique({ where: { id: mId }, select: { unitId: true } });
      if (mach && mach.unitId !== user.unitId) {
        return NextResponse.json({ error: "دسترسی به هشدار دستگاه واحد دیگر مجاز نیست." }, { status: 403 });
      }
    }
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "داده نامعتبر است." }, { status: 400 });

  const lbl: Record<string, string> = {
    new: "جدید",
    review: "بررسی شد",
    progress: "در حال پیگیری",
    done: "تأیید‌شده",
  };
  const fu = await prisma.alertFollowUp.upsert({
    where: { alertId },
    update: { status: parsed.data.status, note: parsed.data.note?.trim() || "", updatedBy: user.fullName },
    create: { alertId, status: parsed.data.status, note: parsed.data.note?.trim() || "", updatedBy: user.fullName },
  });
  await prisma.auditLog.create({
    data: {
      type: "alert",
      actor: user.fullName,
      detail: `تغییر وضعیت هشدار به «${lbl[parsed.data.status]}»${parsed.data.note ? ` — ${parsed.data.note.trim()}` : ""}.`,
    },
  });
  return NextResponse.json({ ok: true, followUp: fu });
}
