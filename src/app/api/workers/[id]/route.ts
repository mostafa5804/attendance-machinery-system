import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { todayJalaliStr } from "@/lib/jalali";

const patchSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  code: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  empType: z.enum(["پرسنل", "نظارت", "مشاور", "کرمان"]).optional(),
  unitId: z.string().min(1).optional(),
  phone: z.string().optional(),
  nationalId: z.string().optional(),
  birthDate: z.string().optional(),
  bankName: z.string().optional(),
  iban: z.string().optional(),
  baseSalary24Days: z.number().nullable().optional(),
  startDate: z.string().optional(),
  status: z.enum(["active", "inactive"]).optional(),
  exitDate: z.string().optional(),
  exitReason: z.string().optional(),
  monthNote: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;
  if (user.role !== "MANAGER" && user.role !== "SITE_SUPERVISOR" && !hasHrPrivileges(user)) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به ویرایش نیرو." }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.worker.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "نیرو یافت نشد." }, { status: 404 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "داده‌های ویرایش نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  const fn = d.firstName?.trim() ?? existing.firstName;
  const ln = d.lastName?.trim() ?? existing.lastName;
  const fullName = `${fn} ${ln}`;

  let updated;
  try {
    updated = await prisma.worker.update({
      where: { id },
      data: {
        firstName: fn,
        lastName: ln,
        fullName,
        code: d.code?.trim() ?? existing.code,
        role: d.role?.trim() ?? existing.role,
        empType: d.empType ?? existing.empType,
        unitId: d.unitId ?? existing.unitId,
        phone: d.phone?.trim() ?? existing.phone,
        nationalId: d.nationalId?.trim() ?? existing.nationalId,
        birthDate: d.birthDate?.trim() ?? existing.birthDate,
        bankName: d.bankName?.trim() ?? existing.bankName,
        iban: d.iban?.trim() ?? existing.iban,
        baseSalary24Days: d.baseSalary24Days !== undefined ? d.baseSalary24Days : existing.baseSalary24Days,
        startDate: d.startDate?.trim() ?? existing.startDate,
        status: d.status ?? existing.status,
        exitDate: d.exitDate ?? existing.exitDate,
        exitReason: d.exitReason ?? existing.exitReason,
        monthNote: d.monthNote ?? existing.monthNote,
      },
    });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "P2002") {
      return NextResponse.json({ error: "کد پرسنلی تکراری است." }, { status: 409 });
    }
    return NextResponse.json({ error: "خطا در ویرایش اطلاعات نیرو." }, { status: 400 });
  }

  if (d.unitId && d.unitId !== existing.unitId) {
    const todayJ = todayJalaliStr();
    await prisma.workerAssignmentHistory.updateMany({
      where: { workerId: id, toDate: "امروز" },
      data: { toDate: todayJ, kind: "hist" },
    });
    await prisma.workerAssignmentHistory.create({
      data: {
        workerId: id,
        unitId: d.unitId,
        fromDate: todayJ,
        toDate: "امروز",
        note: "انتقال واحد توسط مدیر سایت",
        kind: "current",
      },
    });
  }

  let logMsg = `ویرایش اطلاعات نیرو: ${fullName}.`;
  if (d.status === "inactive" && existing.status === "active") {
    logMsg = `کسر نیرو (تسویه): ${fullName} — ${d.exitReason || "تسویه"} (${d.exitDate || ""}).`;
  } else if (d.status === "active" && existing.status === "inactive") {
    logMsg = `بازگشت به کار نیرو: ${fullName}.`;
  }
  await prisma.auditLog.create({
    data: { type: "worker", actor: user.fullName, detail: logMsg },
  });

  return NextResponse.json({ ok: true, worker: updated });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const { id } = await context.params;

  const existing = await prisma.worker.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "نیرو یافت نشد." }, { status: 404 });

  const attCount = await prisma.attendanceRecord.count({ where: { workerId: id } });
  if (attCount > 0) {
    return NextResponse.json(
      { error: "این نیرو دارای سابقه کارکرد ثبت‌شده است. برای حفظ اسناد، به‌جای حذف از گزینه «تسویه / کسر نیرو» استفاده کنید." },
      { status: 409 }
    );
  }

  await prisma.worker.delete({ where: { id } });
  await prisma.auditLog.create({
    data: { type: "worker", actor: user.fullName, detail: `حذف نیرو (بدون سابقه کارکرد): ${existing.fullName} (${existing.code}).` },
  });
  return NextResponse.json({ ok: true });
}
