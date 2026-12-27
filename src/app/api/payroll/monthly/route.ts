import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { getMonthTitleFa } from "@/lib/jalali";

const customItemSchema = z.object({
  title: z.string().max(100),
  amount: z.number().min(0).max(100000000000),
});

const rowSchema = z.object({
  workerId: z.string().min(1),
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  entitledLeave: z.number().min(0).max(31).optional(),
  sickLeave: z.number().min(0).max(31).optional(),
  insuranceDeduction: z.number().min(0).optional(),
  supplementaryInsurance: z.number().min(0).optional(),
  advanceDeduction: z.number().min(0).optional(),
  miscDeduction: z.number().min(0).optional(),
  deductionItemsJson: z.string().max(4000).optional(),
  bonus: z.number().min(0).optional(),
  note: z.string().max(400).optional(),
});

function sanitizeDeductionItemsJson(raw?: string): string | undefined {
  if (raw === undefined) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return "[]";
    const cleaned = parsed
      .slice(0, 20)
      .map((it) => customItemSchema.safeParse(it))
      .filter((r) => r.success)
      .map((r) => ({
        title: r.data!.title.trim(),
        amount: Math.max(0, Math.round(r.data!.amount)),
      }))
      .filter((it) => it.title.length > 0 || it.amount > 0);
    return JSON.stringify(cleaned);
  } catch {
    return "[]";
  }
}

export async function PATCH(req: NextRequest) {
  // STRICT PRIVACY: Regular Supervisors are strictly forbidden from payroll/deduction adjustments
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;
  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  if (!isFullAccess && !hasHrPrivileges(user)) {
    return NextResponse.json({ error: "دسترسی به ویرایش اطلاعات حقوق و کسورات برای سرپرست مجاز نیست." }, { status: 403 });
  }

  const parsed = rowSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "داده‌های حقوق و کسورات نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  if (!isFullAccess) {
    const monthState = await prisma.monthState.findUnique({ where: { monthKey: d.monthKey } });
    if (monthState?.isLocked) {
      return NextResponse.json({ error: "این ماه قفل نهایی شده است و امکان ویرایش حقوق وجود ندارد." }, { status: 423 });
    }
  }
  const worker = await prisma.worker.findUnique({ where: { id: d.workerId }, select: { id: true, fullName: true } });
  if (!worker) return NextResponse.json({ error: "نیرو یافت نشد." }, { status: 404 });

  const existing = await prisma.workerMonthlyPayroll.findUnique({
    where: { workerId_monthKey: { workerId: d.workerId, monthKey: d.monthKey } },
  });

  const cleanItemsJson = sanitizeDeductionItemsJson(d.deductionItemsJson);

  const saved = await prisma.workerMonthlyPayroll.upsert({
    where: { workerId_monthKey: { workerId: d.workerId, monthKey: d.monthKey } },
    update: {
      entitledLeave: d.entitledLeave !== undefined ? d.entitledLeave : existing?.entitledLeave ?? 0,
      sickLeave: d.sickLeave !== undefined ? d.sickLeave : existing?.sickLeave ?? 0,
      insuranceDeduction:
        d.insuranceDeduction !== undefined ? Math.round(d.insuranceDeduction) : existing?.insuranceDeduction ?? 0,
      supplementaryInsurance:
        d.supplementaryInsurance !== undefined
          ? Math.round(d.supplementaryInsurance)
          : existing?.supplementaryInsurance ?? 0,
      advanceDeduction:
        d.advanceDeduction !== undefined ? Math.round(d.advanceDeduction) : existing?.advanceDeduction ?? 0,
      miscDeduction: d.miscDeduction !== undefined ? Math.round(d.miscDeduction) : existing?.miscDeduction ?? 0,
      deductionItemsJson: cleanItemsJson !== undefined ? cleanItemsJson : existing?.deductionItemsJson ?? "[]",
      bonus: d.bonus !== undefined ? Math.round(d.bonus) : existing?.bonus ?? 0,
      note: d.note !== undefined ? d.note : existing?.note ?? "",
    },
    create: {
      workerId: d.workerId,
      monthKey: d.monthKey,
      entitledLeave: d.entitledLeave ?? 0,
      sickLeave: d.sickLeave ?? 0,
      insuranceDeduction: d.insuranceDeduction != null ? Math.round(d.insuranceDeduction) : 0,
      supplementaryInsurance: d.supplementaryInsurance != null ? Math.round(d.supplementaryInsurance) : 0,
      advanceDeduction: d.advanceDeduction != null ? Math.round(d.advanceDeduction) : 0,
      miscDeduction: d.miscDeduction != null ? Math.round(d.miscDeduction) : 0,
      deductionItemsJson: cleanItemsJson ?? "[]",
      bonus: d.bonus != null ? Math.round(d.bonus) : 0,
      note: d.note ?? "",
    },
  });

  await prisma.auditLog.create({
    data: {
      type: "settings",
      actor: user.fullName,
      detail: `به‌روزرسانی حقوق و کسورات (بیمه/تکمیلی/مساعده/متفرقه) ${worker.fullName} در ${getMonthTitleFa(d.monthKey)}.`,
    },
  });

  return NextResponse.json({ ok: true, payroll: saved });
}

const bulkSchema = z.object({
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  rows: z.array(rowSchema.omit({ monthKey: true })).min(1).max(500),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;
  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  if (!isFullAccess && !hasHrPrivileges(user)) {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }

  const parsed = bulkSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "لیست کسورات ارسالی نامعتبر است." }, { status: 400 });
  }
  const { monthKey, rows } = parsed.data;
  if (!isFullAccess) {
    const ms = await prisma.monthState.findUnique({ where: { monthKey } });
    if (ms?.isLocked) {
      return NextResponse.json({ error: "این ماه قفل نهایی شده است." }, { status: 423 });
    }
  }

  const existingRows = await prisma.workerMonthlyPayroll.findMany({ where: { monthKey } });
  const existingMap = new Map(existingRows.map((r) => [r.workerId, r]));

  await prisma.$transaction(async (tx) => {
    for (const d of rows) {
      const existing = existingMap.get(d.workerId);
      const cleanItemsJson = sanitizeDeductionItemsJson(d.deductionItemsJson);
      await tx.workerMonthlyPayroll.upsert({
        where: { workerId_monthKey: { workerId: d.workerId, monthKey } },
        update: {
          entitledLeave: d.entitledLeave !== undefined ? d.entitledLeave : existing?.entitledLeave ?? 0,
          sickLeave: d.sickLeave !== undefined ? d.sickLeave : existing?.sickLeave ?? 0,
          insuranceDeduction:
            d.insuranceDeduction !== undefined ? Math.round(d.insuranceDeduction) : existing?.insuranceDeduction ?? 0,
          supplementaryInsurance:
            d.supplementaryInsurance !== undefined
              ? Math.round(d.supplementaryInsurance)
              : existing?.supplementaryInsurance ?? 0,
          advanceDeduction:
            d.advanceDeduction !== undefined ? Math.round(d.advanceDeduction) : existing?.advanceDeduction ?? 0,
          miscDeduction: d.miscDeduction !== undefined ? Math.round(d.miscDeduction) : existing?.miscDeduction ?? 0,
          deductionItemsJson: cleanItemsJson !== undefined ? cleanItemsJson : existing?.deductionItemsJson ?? "[]",
          bonus: d.bonus !== undefined ? Math.round(d.bonus) : existing?.bonus ?? 0,
          note: d.note !== undefined ? d.note : existing?.note ?? "",
        },
        create: {
          workerId: d.workerId,
          monthKey,
          entitledLeave: d.entitledLeave ?? 0,
          sickLeave: d.sickLeave ?? 0,
          insuranceDeduction: d.insuranceDeduction != null ? Math.round(d.insuranceDeduction) : 0,
          supplementaryInsurance: d.supplementaryInsurance != null ? Math.round(d.supplementaryInsurance) : 0,
          advanceDeduction: d.advanceDeduction != null ? Math.round(d.advanceDeduction) : 0,
          miscDeduction: d.miscDeduction != null ? Math.round(d.miscDeduction) : 0,
          deductionItemsJson: cleanItemsJson ?? "[]",
          bonus: d.bonus != null ? Math.round(d.bonus) : 0,
          note: d.note ?? "",
        },
      });
    }
    await tx.auditLog.create({
      data: {
        type: "settings",
        actor: user.fullName,
        detail: `ثبت گروهی کسورات و تعدیلات حقوقی برای ${rows.length} نفر در ${getMonthTitleFa(monthKey)}.`,
      },
    });
  });

  return NextResponse.json({ ok: true, count: rows.length });
}
