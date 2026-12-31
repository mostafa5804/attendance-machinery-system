import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { isSupervisionUnit } from "@/lib/domain";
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

function extractLockedItems(existingRaw?: string | null): Array<{ title: string; amount: number; locked: true; externalRef?: string; source?: string }> {
  if (!existingRaw) return [];
  try {
    const parsed = JSON.parse(existingRaw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((it) => it && typeof it === "object" && (it.locked === true || typeof it.externalRef === "string"))
      .map((it) => ({
        title: String(it.title || "").trim(),
        amount: Math.max(0, Math.round(Number(it.amount) || 0)),
        locked: true as const,
        ...(typeof it.externalRef === "string" && it.externalRef ? { externalRef: it.externalRef } : {}),
        ...(typeof it.source === "string" && it.source ? { source: it.source } : {}),
      }));
  } catch {
    return [];
  }
}

function sanitizeDeductionItemsJson(
  raw?: string,
  existingRaw?: string | null,
  allowLockedOverride = false,
  actorName = ""
): { json: string; overriddenRefs: { externalRef: string; amount: number; deleted: boolean }[] } | undefined {
  if (raw === undefined) return undefined;
  const lockedExisting = extractLockedItems(existingRaw);
  const existingByRef = new Map(lockedExisting.filter((x) => x.externalRef).map((x) => [x.externalRef!, x]));
  const overriddenRefs: { externalRef: string; amount: number; deleted: boolean }[] = [];
  const nowIso = new Date().toISOString();

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { json: JSON.stringify(lockedExisting), overriddenRefs };

    if (allowLockedOverride) {
      const seenRefs = new Set<string>();
      const cleaned = parsed.slice(0, 30).reduce((acc: Array<Record<string, unknown>>, it: Record<string, unknown>) => {
        if (!it || typeof it !== "object") return acc;
        const title = String(it.title || "").trim().slice(0, 120);
        const amount = Math.max(0, Math.round(Number(it.amount) || 0));
        if (!title && amount <= 0) return acc;
        const extRef = typeof it.externalRef === "string" && it.externalRef ? it.externalRef : undefined;
        if (extRef) {
          seenRefs.add(extRef);
          const prev = existingByRef.get(extRef);
          const changed = !prev || prev.amount !== amount || prev.title !== title;
          if (changed) overriddenRefs.push({ externalRef: extRef, amount, deleted: false });
          acc.push({
            title,
            amount,
            locked: true,
            externalRef: extRef,
            source: typeof it.source === "string" ? it.source : "nasr-anbar",
            ...(changed || it.manualOverride
              ? { manualOverride: true, overrideBy: actorName || String(it.overrideBy || ""), overrideAt: nowIso }
              : {}),
          });
        } else {
          acc.push({ title, amount });
        }
        return acc;
      }, []);

      for (const [ref] of existingByRef) {
        if (!seenRefs.has(ref)) {
          overriddenRefs.push({ externalRef: ref, amount: 0, deleted: true });
        }
      }
      return { json: JSON.stringify(cleaned), overriddenRefs };
    }

    const manualCleaned = parsed
      .filter((it) => !(it && typeof it === "object" && (it.locked === true || typeof it.externalRef === "string")))
      .slice(0, 20)
      .map((it) => customItemSchema.safeParse(it))
      .filter((r) => r.success)
      .map((r) => ({
        title: r.data!.title.trim(),
        amount: Math.max(0, Math.round(r.data!.amount)),
      }))
      .filter((it) => it.title.length > 0 || it.amount > 0);
    return { json: JSON.stringify([...lockedExisting, ...manualCleaned]), overriddenRefs };
  } catch {
    return { json: JSON.stringify(lockedExisting), overriddenRefs };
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
  const worker = await prisma.worker.findUnique({
    where: { id: d.workerId },
    select: { id: true, fullName: true, unit: { select: { code: true, name: true } } },
  });
  if (!worker) return NextResponse.json({ error: "نیرو یافت نشد." }, { status: 404 });
  if (isSupervisionUnit(worker.unit)) {
    return NextResponse.json({ error: "ثبت حقوق و کسورات برای پرسنل واحد نظارت غیرفعال است." }, { status: 403 });
  }

  const existing = await prisma.workerMonthlyPayroll.findUnique({
    where: { workerId_monthKey: { workerId: d.workerId, monthKey: d.monthKey } },
  });

  const cleanResult = sanitizeDeductionItemsJson(d.deductionItemsJson, existing?.deductionItemsJson, isFullAccess, user.fullName);
  const cleanItemsJson = cleanResult?.json;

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

  if (isFullAccess && cleanResult && cleanResult.overriddenRefs.length > 0) {
    for (const ov of cleanResult.overriddenRefs) {
      await prisma.externalAdvanceSync.updateMany({
        where: { externalRef: ov.externalRef },
        data: {
          manualOverride: true,
          overrideBy: user.fullName,
          overrideAt: new Date(),
          ...(ov.deleted ? { status: "VOIDED", overrideNote: `حذف دستی توسط ${user.fullName}` } : { amount: ov.amount, overrideNote: `ویرایش دستی توسط ${user.fullName}` }),
        },
      });
    }
  }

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

  const targetWorkers = await prisma.worker.findMany({
    where: { id: { in: rows.map((r) => r.workerId) } },
    select: { id: true, unit: { select: { code: true, name: true } } },
  });
  const supervisionWorkerIds = new Set(targetWorkers.filter((w) => isSupervisionUnit(w.unit)).map((w) => w.id));
  const allowedRows = rows.filter((r) => !supervisionWorkerIds.has(r.workerId));
  if (allowedRows.length === 0) {
    return NextResponse.json({ error: "ثبت حقوق و کسورات برای پرسنل واحد نظارت مجاز نیست." }, { status: 403 });
  }

  const existingRows = await prisma.workerMonthlyPayroll.findMany({ where: { monthKey } });
  const existingMap = new Map(existingRows.map((r) => [r.workerId, r]));

  await prisma.$transaction(async (tx) => {
    for (const d of allowedRows) {
      const existing = existingMap.get(d.workerId);
      const cleanItemsJson = sanitizeDeductionItemsJson(d.deductionItemsJson, existing?.deductionItemsJson, isFullAccess, user.fullName)?.json;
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
