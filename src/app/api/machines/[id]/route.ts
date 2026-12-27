import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { sanitizeMachineForRole } from "@/lib/privacy";

const patchSchema = z.object({
  category: z.enum(["LIGHT", "HEAVY"]).optional(),
  ownershipType: z.enum(["RENTED", "COMPANY"]).optional(),
  isKeyHandover: z.boolean().optional(),
  type: z.string().min(1).optional(),
  code: z.string().min(1).optional(),
  ownerName: z.string().optional(),
  operatorName: z.string().optional(),
  unitId: z.string().min(1).optional(),
  unitRate: z.number().min(0).optional(),
  deduction: z.number().min(0).optional(),
  monthNote: z.string().optional(),
  status: z.enum(["active", "inactive"]).optional(),
  bankName: z.string().optional(),
  iban: z.string().optional(),
  startDate: z.string().optional(),
  exitDate: z.string().optional(),
  exitReason: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const { id } = await context.params;
  const existing = await prisma.machine.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "دستگاه یافت نشد." }, { status: 404 });
  if (user.role === "SUPERVISOR" && existing.unitId !== user.unitId) {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات نامعتبر است." }, { status: 400 });
  const d = parsed.data;

  let updated;
  try {
    updated = await prisma.machine.update({
      where: { id },
      data: {
        category: d.category ?? existing.category,
        ownershipType: d.ownershipType ?? existing.ownershipType,
        isKeyHandover:
          (d.ownershipType ?? existing.ownershipType) === "RENTED"
            ? d.isKeyHandover ?? existing.isKeyHandover
            : false,
        type: d.type?.trim() ?? existing.type,
        code: d.code?.trim() ?? existing.code,
        ownerName: d.ownerName?.trim() ?? existing.ownerName,
        operatorName: d.operatorName?.trim() ?? existing.operatorName,
        unitId: user.role === "SUPERVISOR" ? existing.unitId : d.unitId ?? existing.unitId,
        unitRate: user.role === "SUPERVISOR" ? existing.unitRate : d.unitRate != null ? Math.round(d.unitRate) : existing.unitRate,
        deduction: user.role === "SUPERVISOR" ? existing.deduction : d.deduction != null ? Math.round(d.deduction) : existing.deduction,
        monthNote: d.monthNote ?? existing.monthNote,
        status: user.role === "SUPERVISOR" ? existing.status : d.status ?? existing.status,
        bankName: user.role === "SUPERVISOR" ? existing.bankName : d.bankName?.trim() ?? existing.bankName,
        iban: user.role === "SUPERVISOR" ? existing.iban : d.iban?.trim() ?? existing.iban,
        startDate: user.role === "SUPERVISOR" ? existing.startDate : d.startDate?.trim() ?? existing.startDate,
        exitDate: user.role === "SUPERVISOR" ? existing.exitDate : d.exitDate?.trim() ?? existing.exitDate,
        exitReason: user.role === "SUPERVISOR" ? existing.exitReason : d.exitReason?.trim() ?? existing.exitReason,
      },
    });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "P2002") {
      return NextResponse.json({ error: "کد دستگاه تکراری است." }, { status: 409 });
    }
    return NextResponse.json({ error: "خطا در ویرایش مشخصات دستگاه." }, { status: 400 });
  }

  let logMsg = `ویرایش مشخصات دستگاه: ${updated.type} (${updated.code}).`;
  if (d.status === "inactive" && existing.status === "active") {
    logMsg = `کسر/تسویه دستگاه: ${updated.type} (${updated.code}) — ${d.exitReason || "تسویه"} (${d.exitDate || ""}).`;
  } else if (d.status === "active" && existing.status === "inactive") {
    logMsg = `بازگشت به کار دستگاه: ${updated.type} (${updated.code}).`;
  }
  await prisma.auditLog.create({
    data: {
      type: "machine",
      actor: user.fullName,
      detail: logMsg,
    },
  });
  return NextResponse.json({ ok: true, machine: sanitizeMachineForRole(updated, user.role) });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const { id } = await context.params;

  const existing = await prisma.machine.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "دستگاه یافت نشد." }, { status: 404 });

  const logCount = await prisma.machineLog.count({ where: { machineId: id } });
  if (logCount > 0) {
    return NextResponse.json(
      { error: "این دستگاه دارای سابقه کارکرد ثبت‌شده است. برای حفظ صورت‌وضعیت‌ها، وضعیت آن را به غیرفعال تغییر دهید." },
      { status: 409 }
    );
  }

  await prisma.machine.delete({ where: { id } });
  await prisma.auditLog.create({
    data: { type: "machine", actor: user.fullName, detail: `حذف دستگاه (بدون سابقه): ${existing.type} (${existing.code}).` },
  });
  return NextResponse.json({ ok: true });
}
