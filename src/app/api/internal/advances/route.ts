import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyInternalKey } from "@/lib/internal-auth";
import { getMonthTitleFa, monthKeyFrom, parseMonthKey } from "@/lib/jalali";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({
  externalRef: z.string().trim().min(2).max(80),
  workerCode: z.string().trim().min(1).max(40),
  amount: z.number().finite().min(0).max(100_000_000_000),
  jalaliYearMonth: z.string().regex(/^\d{4}-\d{2}$/, "فرمت ماه شمسی باید YYYY-MM باشد"),
  paidAt: z.string().max(64).optional().default(""),
  note: z.string().max(300).optional().default(""),
  action: z.enum(["upsert", "void"]),
});

interface StoredDeductionItem {
  title: string;
  amount: number;
  locked?: boolean;
  externalRef?: string;
  source?: string;
}

function parseRawDeductions(raw?: string | null): StoredDeductionItem[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x) => x && typeof x === "object")
      .map((x) => ({
        title: String(x.title || "").trim(),
        amount: Math.max(0, Math.round(Number(x.amount) || 0)),
        ...(x.locked ? { locked: true } : {}),
        ...(typeof x.externalRef === "string" && x.externalRef ? { externalRef: x.externalRef } : {}),
        ...(typeof x.source === "string" && x.source ? { source: x.source } : {}),
      }))
      .filter((it) => it.title.length > 0 || it.amount > 0);
  } catch {
    return [];
  }
}

function nextJalaliMonthKey(mk: string): string {
  const { jy, jm } = parseMonthKey(mk);
  if (jm >= 12) return monthKeyFrom(jy + 1, 1);
  return monthKeyFrom(jy, jm + 1);
}

export async function POST(req: NextRequest) {
  const authErr = verifyInternalKey(req);
  if (authErr) return authErr;

  const body = await req.json().catch(() => null);
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "داده ورودی نامعتبر است." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (data.action === "upsert" && data.amount <= 0) {
    return NextResponse.json(
      { error: "مبلغ مساعده برای ثبت باید بیشتر از صفر باشد." },
      { status: 400 }
    );
  }

  const worker = await prisma.worker.findUnique({
    where: { code: data.workerCode },
    select: { id: true, code: true, fullName: true },
  });
  if (!worker) {
    return NextResponse.json(
      { error: `پرسنلی با کد ${data.workerCode} در سامانه کارکرد یافت نشد.` },
      { status: 404 }
    );
  }

  const roundedAmount = Math.round(data.amount);
  const label = `مساعده — سند #${data.externalRef}`;

  const result = await prisma.$transaction(async (tx) => {
    const existingSync = await tx.externalAdvanceSync.findUnique({
      where: { externalRef: data.externalRef },
    });

    if (data.action === "void") {
      if (!existingSync) {
        return {
          ok: true,
          action: "void" as const,
          status: "VOIDED" as const,
          externalRef: data.externalRef,
          workerCode: worker.code,
          targetMonth: data.jalaliYearMonth,
          deferredToNextMonth: false,
          alreadyVoided: true,
        };
      }

      const targetMk = existingSync.monthKey;
      const payroll = await tx.workerMonthlyPayroll.findUnique({
        where: { workerId_monthKey: { workerId: existingSync.workerId, monthKey: targetMk } },
      });

      if (payroll) {
        const items = parseRawDeductions(payroll.deductionItemsJson).filter(
          (it) => it.externalRef !== data.externalRef && it.title !== label
        );
        await tx.workerMonthlyPayroll.update({
          where: { id: payroll.id },
          data: { deductionItemsJson: JSON.stringify(items) },
        });
      }

      await tx.externalAdvanceSync.update({
        where: { id: existingSync.id },
        data: { status: "VOIDED" },
      });

      await tx.auditLog.create({
        data: {
          type: "settings",
          actor: "سامانه انبار (همگام‌سازی خودکار)",
          detail: `ابطال ردیف کسورات «${label}» برای ${worker.fullName} (${worker.code}) در ${getMonthTitleFa(targetMk)}.`,
        },
      });

      return {
        ok: true,
        action: "void" as const,
        status: "VOIDED" as const,
        externalRef: data.externalRef,
        workerCode: worker.code,
        targetMonth: targetMk,
        deferredToNextMonth: existingSync.deferredToNextMonth,
        alreadyVoided: existingSync.status === "VOIDED",
      };
    }

    // action === "upsert"
    // Respect manual override made by MANAGER/SITE_SUPERVISOR in Karkard — never silently overwrite!
    if (existingSync && existingSync.manualOverride) {
      return {
        ok: true,
        action: "upsert" as const,
        status: existingSync.status as "ACTIVE" | "VOIDED",
        externalRef: data.externalRef,
        workerCode: existingSync.workerCode,
        targetMonth: existingSync.monthKey,
        originalMonth: existingSync.originalMonthKey,
        deferredToNextMonth: existingSync.deferredToNextMonth,
        amount: existingSync.amount,
        label,
        manualOverridePreserved: true,
        overrideBy: existingSync.overrideBy,
      };
    }
    let targetMonthKey =
      existingSync && existingSync.status === "ACTIVE"
        ? existingSync.monthKey
        : data.jalaliYearMonth;

    // If not already placed in an active month, check if requested month is locked/closed
    if (!existingSync || existingSync.status !== "ACTIVE") {
      for (let i = 0; i < 12; i++) {
        const ms = await tx.monthState.findUnique({ where: { monthKey: targetMonthKey } });
        if (!ms || !ms.isLocked) break;
        targetMonthKey = nextJalaliMonthKey(targetMonthKey);
      }
    }

    const deferredToNextMonth = targetMonthKey !== data.jalaliYearMonth;

    // If worker changed on an existing active sync, clean old worker's payroll row
    if (existingSync && existingSync.status === "ACTIVE" && existingSync.workerId !== worker.id) {
      const oldPayroll = await tx.workerMonthlyPayroll.findUnique({
        where: {
          workerId_monthKey: { workerId: existingSync.workerId, monthKey: existingSync.monthKey },
        },
      });
      if (oldPayroll) {
        const oldItems = parseRawDeductions(oldPayroll.deductionItemsJson).filter(
          (it) => it.externalRef !== data.externalRef && it.title !== label
        );
        await tx.workerMonthlyPayroll.update({
          where: { id: oldPayroll.id },
          data: { deductionItemsJson: JSON.stringify(oldItems) },
        });
      }
    }

    const existingPayroll = await tx.workerMonthlyPayroll.findUnique({
      where: { workerId_monthKey: { workerId: worker.id, monthKey: targetMonthKey } },
    });

    const items = parseRawDeductions(existingPayroll?.deductionItemsJson);
    const lockedEntry: StoredDeductionItem = {
      title: label,
      amount: roundedAmount,
      locked: true,
      externalRef: data.externalRef,
      source: "nasr-anbar",
    };

    const idx = items.findIndex((it) => it.externalRef === data.externalRef || it.title === label);
    if (idx >= 0) {
      items[idx] = lockedEntry;
    } else {
      items.push(lockedEntry);
    }

    await tx.workerMonthlyPayroll.upsert({
      where: { workerId_monthKey: { workerId: worker.id, monthKey: targetMonthKey } },
      update: {
        deductionItemsJson: JSON.stringify(items),
      },
      create: {
        workerId: worker.id,
        monthKey: targetMonthKey,
        deductionItemsJson: JSON.stringify(items),
      },
    });

    await tx.externalAdvanceSync.upsert({
      where: { externalRef: data.externalRef },
      update: {
        workerId: worker.id,
        workerCode: worker.code,
        monthKey: targetMonthKey,
        originalMonthKey: data.jalaliYearMonth,
        deferredToNextMonth,
        amount: roundedAmount,
        paidAt: data.paidAt || "",
        note: data.note || "",
        status: "ACTIVE",
      },
      create: {
        externalRef: data.externalRef,
        workerId: worker.id,
        workerCode: worker.code,
        monthKey: targetMonthKey,
        originalMonthKey: data.jalaliYearMonth,
        deferredToNextMonth,
        amount: roundedAmount,
        paidAt: data.paidAt || "",
        note: data.note || "",
        status: "ACTIVE",
      },
    });

    await tx.auditLog.create({
      data: {
        type: "settings",
        actor: "سامانه انبار (همگام‌سازی خودکار)",
        detail: `ثبت/به‌روزرسانی خودکار «${label}» برای ${worker.fullName} (${worker.code}) به مبلغ ${roundedAmount.toLocaleString("en-US")} ریال در ${getMonthTitleFa(targetMonthKey)}${
          deferredToNextMonth ? ` (منتقل‌شده از ماه بسته‌شده ${getMonthTitleFa(data.jalaliYearMonth)})` : ""
        }.`,
      },
    });

    return {
      ok: true,
      action: "upsert" as const,
      status: "ACTIVE" as const,
      externalRef: data.externalRef,
      workerCode: worker.code,
      targetMonth: targetMonthKey,
      originalMonth: data.jalaliYearMonth,
      deferredToNextMonth,
      amount: roundedAmount,
      label,
    };
  });

  return NextResponse.json(result);
}
