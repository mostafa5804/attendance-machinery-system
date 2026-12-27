import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const patchSchema = z.object({
  name: z.string().min(1).optional(),
  supervisorName: z.string().min(1).optional(),
  supervisorWorkerId: z.string().nullable().optional(),
  phone: z.string().optional(),
  location: z.string().optional(),
  status: z.enum(["active", "inactive"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;

  const { id } = await context.params;
  const existing = await prisma.unit.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "واحد یافت نشد." }, { status: 404 });
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "داده نامعتبر است." }, { status: 400 });

  let nextSupName = parsed.data.supervisorName?.trim() ?? existing.supervisorName;
  const nextSupWid =
    parsed.data.supervisorWorkerId !== undefined ? parsed.data.supervisorWorkerId : existing.supervisorWorkerId;
  if (parsed.data.supervisorWorkerId) {
    const w = await prisma.worker.findUnique({
      where: { id: parsed.data.supervisorWorkerId },
      select: { fullName: true },
    });
    if (w) nextSupName = w.fullName;
  }

  const updated = await prisma.unit.update({
    where: { id },
    data: {
      name: parsed.data.name?.trim() ?? existing.name,
      supervisorName: nextSupName,
      supervisorWorkerId: nextSupWid,
      phone: parsed.data.phone?.trim() ?? existing.phone,
      location: parsed.data.location?.trim() ?? existing.location,
      status: parsed.data.status ?? existing.status,
    },
  });
  await prisma.auditLog.create({
    data: { type: "settings", actor: user.fullName, detail: `ویرایش واحد: ${updated.name}.` },
  });
  return NextResponse.json({ ok: true, unit: updated });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const { id } = await context.params;

  const existing = await prisma.unit.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "واحد یافت نشد." }, { status: 404 });

  const [wCnt, mCnt, uCnt] = await Promise.all([
    prisma.worker.count({ where: { unitId: id } }),
    prisma.machine.count({ where: { unitId: id } }),
    prisma.user.count({ where: { unitId: id } }),
  ]);
  if (wCnt > 0 || mCnt > 0 || uCnt > 0) {
    return NextResponse.json(
      { error: `این واحد دارای ${wCnt} نیرو، ${mCnt} دستگاه و ${uCnt} کاربر منتسب است. ابتدا آن‌ها را به واحد دیگری منتقل کنید.` },
      { status: 409 }
    );
  }

  try {
    await prisma.unit.delete({ where: { id } });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "P2003") {
      return NextResponse.json(
        { error: "این واحد دارای سوابق ثبت‌شده (کارکرد، جابه‌جایی یا درخواست بازگشایی) است و قابل حذف نیست. می‌توانید وضعیت آن را به غیرفعال تغییر دهید." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "خطا در حذف واحد." }, { status: 400 });
  }
  await prisma.auditLog.create({
    data: { type: "settings", actor: user.fullName, detail: `حذف واحد خالی: ${existing.name}.` },
  });
  return NextResponse.json({ ok: true });
}
