import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getMonthTitleFa } from "@/lib/jalali";

const schema = z.object({
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  unitRate: z.number().min(0).nullable().optional(),
  deduction: z.number().min(0).optional(),
  note: z.string().max(400).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER"]);
  if (error || !user) return error!;

  const { id } = await context.params;
  const machine = await prisma.machine.findUnique({ where: { id } });
  if (!machine) return NextResponse.json({ error: "دستگاه یافت نشد." }, { status: 404 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "داده‌های مالی ماهانه نامعتبر است." }, { status: 400 });
  const d = parsed.data;

  const existing = await prisma.machineMonthlyMeta.findUnique({
    where: { machineId_monthKey: { machineId: id, monthKey: d.monthKey } },
  });

  const saved = await prisma.machineMonthlyMeta.upsert({
    where: { machineId_monthKey: { machineId: id, monthKey: d.monthKey } },
    update: {
      unitRate: d.unitRate !== undefined ? (d.unitRate == null ? null : Math.round(d.unitRate)) : existing?.unitRate ?? null,
      deduction: d.deduction !== undefined ? Math.round(d.deduction) : existing?.deduction ?? 0,
      note: d.note !== undefined ? d.note : existing?.note ?? "",
    },
    create: {
      machineId: id,
      monthKey: d.monthKey,
      unitRate: d.unitRate != null ? Math.round(d.unitRate) : null,
      deduction: d.deduction != null ? Math.round(d.deduction) : 0,
      note: d.note ?? "",
    },
  });

  await prisma.auditLog.create({
    data: {
      type: "machine",
      actor: user.fullName,
      detail: `ویرایش نرخ/کسورات ماهانه ${machine.type} (${machine.code}) در ${getMonthTitleFa(d.monthKey)}.`,
    },
  });

  return NextResponse.json({ ok: true, meta: saved });
}
