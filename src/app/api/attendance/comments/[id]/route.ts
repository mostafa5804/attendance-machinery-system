import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { parseMonthKey } from "@/lib/jalali";

const patchSchema = z.object({
  applyStatus: z.enum(["pending", "applied", "rejected"]),
  applyToAttendance: z.boolean().optional(),
  overrideStatus: z.enum(["present", "absent", "leave", "mission"]).optional(),
  overrideOvertime: z.number().min(0).max(16).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;
  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  if (!isFullAccess && !hasHrPrivileges(user)) {
    return NextResponse.json({ error: "فقط مدیر سایت، سرپرست کارگاه و اداری مجاز به تغییر وضعیت اعمال کامنت هستند." }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.attendanceComment.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "کامنت یافت نشد." }, { status: 404 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "وضعیت ارسالی نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;

  // Apply directly to AttendanceRecord when Manager/SiteSupervisor approves with a suggested/override status
  const effStatus = d.overrideStatus || (existing.suggestedStatus as "present" | "absent" | "leave" | "mission" | "");
  const shouldApplyAtt = d.applyStatus === "applied" && d.applyToAttendance !== false && Boolean(effStatus);

  if (shouldApplyAtt && !isFullAccess) {
    return NextResponse.json(
      { error: "اعمال تغییر مستقیم روی کارکرد کارگاه فقط توسط مدیر سایت یا سرپرست کارگاه مجاز است." },
      { status: 403 }
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.attendanceComment.update({
      where: { id },
      data: {
        applyStatus: d.applyStatus,
        reviewedBy: user.fullName,
        reviewedAt: new Date(),
      },
    });

    if (shouldApplyAtt && effStatus) {
      const settings = await tx.systemSetting.findUnique({ where: { id: "default" } });
      const stdHours = settings?.standardShiftHours ?? 10;
      const { jy, jm } = parseMonthKey(existing.monthKey);
      const isWorked = effStatus === "present" || effStatus === "mission";
      const baseH = isWorked ? stdHours : 0;
      const ot = isWorked ? (d.overrideOvertime ?? existing.suggestedOvertime ?? 0) : 0;
      const totalH = baseH + ot;
      const worker = await tx.worker.findUnique({ where: { id: existing.workerId }, select: { unitId: true, fullName: true } });

      await tx.attendanceRecord.upsert({
        where: {
          workerId_monthKey_jDay: {
            workerId: existing.workerId,
            monthKey: existing.monthKey,
            jDay: existing.jDay,
          },
        },
        update: {
          status: effStatus,
          baseHours: baseH,
          overtime: ot,
          totalHours: totalH,
          dateKey: existing.dateKey,
          note: `اصلاح از کامنت (${user.fullName}): ${existing.body.slice(0, 120)}`,
          updatedById: user.id,
        },
        create: {
          workerId: existing.workerId,
          monthKey: existing.monthKey,
          jYear: jy,
          jMonth: jm,
          jDay: existing.jDay,
          dateKey: existing.dateKey,
          status: effStatus,
          baseHours: baseH,
          overtime: ot,
          totalHours: totalH,
          note: `اصلاح از کامنت (${user.fullName}): ${existing.body.slice(0, 120)}`,
          recordedUnitId: worker?.unitId || null,
          updatedById: user.id,
        },
      });

      await tx.auditLog.create({
        data: {
          type: "save",
          actor: user.fullName,
          detail: `اعمال کامنت کارکرد روی ${worker?.fullName || existing.workerId} (روز ${existing.jDay} — ${existing.monthKey}) ← ${effStatus}.`,
        },
      });
    }
  });

  return NextResponse.json({ ok: true, appliedToAttendance: shouldApplyAtt });
}
