import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getMonthTitleFa } from "@/lib/jalali";

export const dynamic = "force-dynamic";

const moveSchema = z.object({
  workerId: z.string().min(1),
  externalRef: z.string().min(1).max(80),
  fromMonthKey: z.string().regex(/^\d{4}-\d{2}$/),
  toMonthKey: z.string().regex(/^\d{4}-\d{2}$/),
  amount: z.number().min(0).max(100_000_000_000).optional(),
  title: z.string().max(120).optional(),
  note: z.string().max(250).optional().default(""),
});

interface StoredItem {
  title: string;
  amount: number;
  locked?: boolean;
  externalRef?: string;
  source?: string;
  manualOverride?: boolean;
  overrideBy?: string;
  overrideAt?: string;
}

function parseItems(raw?: string | null): StoredItem[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((x) => x && typeof x === "object");
  } catch {
    return [];
  }
}

export async function POST(req: NextRequest) {
  // ONLY MANAGER / SITE_SUPERVISOR can override or move synced advance deductions
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;

  const parsed = moveSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "اطلاعات انتقال نامعتبر است." },
      { status: 400 }
    );
  }
  const d = parsed.data;
  if (d.fromMonthKey === d.toMonthKey) {
    return NextResponse.json(
      { error: "ماه مقصد باید متفاوت از ماه فعلی باشد." },
      { status: 400 }
    );
  }

  const worker = await prisma.worker.findUnique({
    where: { id: d.workerId },
    select: { id: true, code: true, fullName: true },
  });
  if (!worker) {
    return NextResponse.json({ error: "پرسنل یافت نشد." }, { status: 404 });
  }

  const nowIso = new Date().toISOString();

  const out = await prisma.$transaction(async (tx) => {
    const fromPayroll = await tx.workerMonthlyPayroll.findUnique({
      where: { workerId_monthKey: { workerId: d.workerId, monthKey: d.fromMonthKey } },
    });
    const fromItems = parseItems(fromPayroll?.deductionItemsJson);
    const existingItem = fromItems.find((it) => it.externalRef === d.externalRef);

    const remainingFrom = fromItems.filter((it) => it.externalRef !== d.externalRef);
    if (fromPayroll) {
      await tx.workerMonthlyPayroll.update({
        where: { id: fromPayroll.id },
        data: { deductionItemsJson: JSON.stringify(remainingFrom) },
      });
    }

    const toPayroll = await tx.workerMonthlyPayroll.findUnique({
      where: { workerId_monthKey: { workerId: d.workerId, monthKey: d.toMonthKey } },
    });
    const toItems = parseItems(toPayroll?.deductionItemsJson).filter(
      (it) => it.externalRef !== d.externalRef
    );

    const movedItem: StoredItem = {
      title: (d.title?.trim() || existingItem?.title || `مساعده — سند #${d.externalRef}`).trim(),
      amount: Math.max(
        0,
        Math.round(d.amount !== undefined ? d.amount : Number(existingItem?.amount) || 0)
      ),
      locked: true,
      externalRef: d.externalRef,
      source: existingItem?.source || "nasr-anbar",
      manualOverride: true,
      overrideBy: user.fullName,
      overrideAt: nowIso,
    };
    toItems.push(movedItem);

    await tx.workerMonthlyPayroll.upsert({
      where: { workerId_monthKey: { workerId: d.workerId, monthKey: d.toMonthKey } },
      update: { deductionItemsJson: JSON.stringify(toItems) },
      create: {
        workerId: d.workerId,
        monthKey: d.toMonthKey,
        deductionItemsJson: JSON.stringify(toItems),
      },
    });

    await tx.externalAdvanceSync.updateMany({
      where: { externalRef: d.externalRef },
      data: {
        monthKey: d.toMonthKey,
        amount: movedItem.amount,
        manualOverride: true,
        overrideBy: user.fullName,
        overrideAt: new Date(),
        overrideNote:
          d.note.trim() ||
          `انتقال دستی توسط ${user.fullName} از ${getMonthTitleFa(d.fromMonthKey)} به ${getMonthTitleFa(d.toMonthKey)}`,
      },
    });

    await tx.auditLog.create({
      data: {
        type: "settings",
        actor: user.fullName,
        detail: `انتقال دستی کسورات مساعده «${movedItem.title}» (${worker.fullName}) از ${getMonthTitleFa(d.fromMonthKey)} به ${getMonthTitleFa(d.toMonthKey)} به مبلغ ${movedItem.amount.toLocaleString("en-US")} ریال (manualOverride=true).`,
      },
    });

    return { movedItem, fromMonthKey: d.fromMonthKey, toMonthKey: d.toMonthKey };
  });

  return NextResponse.json({ ok: true, ...out });
}
