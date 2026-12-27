import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, requireUser } from "@/lib/auth";

const patchSchema = z.object({
  fullName: z.string().min(1).optional(),
  role: z.enum(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER", "ADMIN_HR", "PANTRY"]).optional(),
  unitId: z.string().nullable().optional(),
  workerId: z.string().nullable().optional(),
  hasHrAccess: z.boolean().optional(),
  hasPantryAccess: z.boolean().optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(4).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const { id } = await context.params;
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "کاربر یافت نشد." }, { status: 404 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات نامعتبر است." }, { status: 400 });
  const d = parsed.data;

  if (id === user.id && d.isActive === false) {
    return NextResponse.json({ error: "امکان غیرفعال کردن حساب خودتان وجود ندارد." }, { status: 400 });
  }

  const willLoseManager =
    existing.role === "MANAGER" &&
    existing.isActive &&
    ((d.role && d.role !== "MANAGER") || d.isActive === false);
  if (willLoseManager) {
    const activeManagers = await prisma.user.count({ where: { role: "MANAGER", isActive: true } });
    if (activeManagers <= 1) {
      return NextResponse.json(
        { error: "حداقل یک حساب مدیر سایت فعال باید در سامانه باقی بماند." },
        { status: 400 }
      );
    }
  }

  const nextRole = d.role ?? existing.role;
  const updated = await prisma.user.update({
    where: { id },
    data: {
      fullName: d.fullName?.trim() ?? existing.fullName,
      role: nextRole,
      unitId: nextRole === "SUPERVISOR" ? (d.unitId !== undefined ? d.unitId : existing.unitId) : null,
      workerId: d.workerId !== undefined ? d.workerId : existing.workerId,
      hasHrAccess:
        nextRole === "SUPERVISOR" || nextRole === "SITE_SUPERVISOR"
          ? d.hasHrAccess !== undefined
            ? d.hasHrAccess
            : existing.hasHrAccess
          : false,
      hasPantryAccess:
        nextRole === "PANTRY"
          ? true
          : d.hasPantryAccess !== undefined
          ? d.hasPantryAccess
          : existing.hasPantryAccess,
      isActive: d.isActive !== undefined ? d.isActive : existing.isActive,
      ...(d.password
        ? {
            passwordHash: await hashPassword(d.password),
            mustChangePassword: id === user.id ? false : true,
          }
        : {}),
    },
    select: { id: true, username: true, fullName: true, role: true, unitId: true, workerId: true, hasHrAccess: true, hasPantryAccess: true, isActive: true, mustChangePassword: true },
  });
  await prisma.auditLog.create({
    data: {
      type: "settings",
      actor: user.fullName,
      detail: `به‌روزرسانی حساب کاربری ${updated.username}${d.password ? " (تغییر رمز عبور)" : ""}.`,
    },
  });
  return NextResponse.json({ ok: true, user: updated });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const { id } = await context.params;
  if (id === user.id) {
    return NextResponse.json({ error: "امکان حذف حساب کاربری فعال خودتان وجود ندارد." }, { status: 400 });
  }
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "کاربر یافت نشد." }, { status: 404 });

  if (existing.role === "MANAGER" && existing.isActive) {
    const activeManagers = await prisma.user.count({ where: { role: "MANAGER", isActive: true } });
    if (activeManagers <= 1) {
      return NextResponse.json(
        { error: "امکان حذف آخرین مدیر سایت فعال وجود ندارد." },
        { status: 400 }
      );
    }
  }

  await prisma.user.delete({ where: { id } });
  await prisma.auditLog.create({
    data: {
      type: "settings",
      actor: user.fullName,
      detail: `حذف حساب کاربری ${existing.username} (${existing.fullName}).`,
    },
  });
  return NextResponse.json({ ok: true });
}
