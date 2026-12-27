import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";

function parseJalaliMonthFromDate(dateStr: string): string | null {
  const clean = dateStr.trim().replace(/-/g, "/");
  const m = /^(\d{4})\/(\d{1,2})(?:\/(\d{1,2}))?$/.exec(clean);
  if (!m) return null;
  const jy = Number(m[1]);
  const jm = Number(m[2]);
  if (jy < 1390 || jy > 1450 || jm < 1 || jm > 12) return null;
  return `${jy}-${String(jm).padStart(2, "0")}`;
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;

  const kind = req.nextUrl.searchParams.get("kind") === "machine" ? "machine" : "worker";
  const itemId = req.nextUrl.searchParams.get("itemId") || "";

  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  if (kind === "machine" && !isFullAccess) {
    return NextResponse.json({ error: "فقط مدیر سایت یا سرپرست کارگاه مجاز به مشاهده تاریخچه نرخ ماشین‌آلات است." }, { status: 403 });
  }
  if (kind === "worker" && !isFullAccess && !hasHrPrivileges(user)) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به تاریخچه حقوق." }, { status: 403 });
  }

  if (kind === "worker") {
    const rows = await prisma.workerRateHistory.findMany({
      where: itemId ? { workerId: itemId } : undefined,
      orderBy: [{ effectiveFromMonth: "desc" }, { effectiveFromDate: "desc" }],
    });
    return NextResponse.json({ rows });
  }

  const rows = await prisma.machineRateHistory.findMany({
    where: itemId ? { machineId: itemId } : undefined,
    orderBy: [{ effectiveFromMonth: "desc" }, { effectiveFromDate: "desc" }],
  });
  return NextResponse.json({ rows });
}

const singleSchema = z.object({
  mode: z.literal("single"),
  kind: z.enum(["worker", "machine"]),
  itemId: z.string().min(1),
  effectiveFromDate: z.string().min(6),
  amount: z.number().min(0),
  reason: z.string().max(250).optional(),
});

const bulkSchema = z.object({
  mode: z.literal("bulk"),
  kind: z.enum(["worker", "machine"]),
  effectiveFromDate: z.string().min(6),
  changeType: z.enum(["percent", "fixed"]),
  value: z.number(),
  filter: z.string().default("all"), // all | پرسنل | نظارت | مشاور | کرمان | LIGHT | HEAVY
  reason: z.string().max(250).optional(),
});

const postSchema = z.discriminatedUnion("mode", [singleSchema, bulkSchema]);

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "اطلاعات تغییر نرخ نامعتبر است." }, { status: 400 });
  }

  const d = parsed.data;
  const effMonth = parseJalaliMonthFromDate(d.effectiveFromDate);
  if (!effMonth) {
    return NextResponse.json({ error: "فرمت تاریخ شمسی نامعتبر است (مثال صحیح: 1406/01/01)." }, { status: 400 });
  }
  const effDateNorm = d.effectiveFromDate.trim().replace(/-/g, "/");

  if (d.mode === "single") {
    if (d.kind === "worker") {
      const w = await prisma.worker.findUnique({ where: { id: d.itemId } });
      if (!w) return NextResponse.json({ error: "نیرو یافت نشد." }, { status: 404 });
      const created = await prisma.$transaction(async (tx) => {
        await tx.workerRateHistory.deleteMany({
          where: { workerId: w.id, effectiveFromDate: effDateNorm },
        });
        return tx.workerRateHistory.create({
          data: {
            workerId: w.id,
            effectiveFromDate: effDateNorm,
            effectiveFromMonth: effMonth,
            baseSalary24Days: Math.round(d.amount),
            reason: d.reason?.trim() || "تغییر حقوق",
            createdBy: user.fullName,
          },
        });
      });
      await prisma.auditLog.create({
        data: {
          type: "settings",
          actor: user.fullName,
          detail: `ثبت حقوق جدید ${w.fullName} از تاریخ ${effDateNorm}: ${Math.round(d.amount).toLocaleString("en-US")} ریال.`,
        },
      });
      return NextResponse.json({ ok: true, row: created });
    } else {
      const m = await prisma.machine.findUnique({ where: { id: d.itemId } });
      if (!m) return NextResponse.json({ error: "دستگاه یافت نشد." }, { status: 404 });
      const created = await prisma.$transaction(async (tx) => {
        await tx.machineRateHistory.deleteMany({
          where: { machineId: m.id, effectiveFromDate: effDateNorm },
        });
        return tx.machineRateHistory.create({
          data: {
            machineId: m.id,
            effectiveFromDate: effDateNorm,
            effectiveFromMonth: effMonth,
            unitRate: Math.round(d.amount),
            reason: d.reason?.trim() || "تغییر نرخ دستگاه",
            createdBy: user.fullName,
          },
        });
      });
      await prisma.auditLog.create({
        data: {
          type: "settings",
          actor: user.fullName,
          detail: `ثبت نرخ جدید ${m.type} (${m.code}) از تاریخ ${effDateNorm}: ${Math.round(d.amount).toLocaleString("en-US")} ریال.`,
        },
      });
      return NextResponse.json({ ok: true, row: created });
    }
  }

  // BULK ANNUAL RAISE / RATE REVISION
  if (d.kind === "worker") {
    const workers = await prisma.worker.findMany({
      where: {
        status: "active",
        ...(d.filter !== "all" ? { empType: d.filter } : {}),
      },
    });
    const prevRates = await prisma.workerRateHistory.findMany();
    let count = 0;
    await prisma.$transaction(async (tx) => {
      for (const w of workers) {
        const hist = prevRates
          .filter((r) => r.workerId === w.id && r.effectiveFromMonth < effMonth)
          .sort((a, b) => a.effectiveFromMonth.localeCompare(b.effectiveFromMonth));
        const curBase = hist.length ? hist[hist.length - 1].baseSalary24Days : Number(w.baseSalary24Days) || 0;
        if (curBase <= 0 && d.changeType === "percent") continue;
        const nextVal =
          d.changeType === "percent"
            ? Math.max(0, Math.round(curBase * (1 + d.value / 100)))
            : Math.max(0, Math.round(curBase + d.value));
        await tx.workerRateHistory.deleteMany({
          where: { workerId: w.id, effectiveFromDate: effDateNorm },
        });
        await tx.workerRateHistory.create({
          data: {
            workerId: w.id,
            effectiveFromDate: effDateNorm,
            effectiveFromMonth: effMonth,
            baseSalary24Days: nextVal,
            reason: d.reason?.trim() || `افزایش گروهی از ${effDateNorm}`,
            createdBy: user.fullName,
          },
        });
        count++;
      }
      await tx.auditLog.create({
        data: {
          type: "settings",
          actor: user.fullName,
          detail: `افزایش گروهی حقوق ${count} نفر از تاریخ ${effDateNorm} (${d.changeType === "percent" ? `${d.value}%` : `${d.value} ریال`}).`,
        },
      });
    });
    return NextResponse.json({ ok: true, count });
  } else {
    const machines = await prisma.machine.findMany({
      where: {
        status: "active",
        ...(d.filter === "LIGHT" || d.filter === "HEAVY" ? { category: d.filter } : {}),
      },
    });
    const prevRates = await prisma.machineRateHistory.findMany();
    let count = 0;
    await prisma.$transaction(async (tx) => {
      for (const m of machines) {
        const hist = prevRates
          .filter((r) => r.machineId === m.id && r.effectiveFromMonth < effMonth)
          .sort((a, b) => a.effectiveFromMonth.localeCompare(b.effectiveFromMonth));
        const curRate = hist.length ? hist[hist.length - 1].unitRate : Number(m.unitRate) || 0;
        if (curRate <= 0 && d.changeType === "percent") continue;
        const nextVal =
          d.changeType === "percent"
            ? Math.max(0, Math.round(curRate * (1 + d.value / 100)))
            : Math.max(0, Math.round(curRate + d.value));
        await tx.machineRateHistory.deleteMany({
          where: { machineId: m.id, effectiveFromDate: effDateNorm },
        });
        await tx.machineRateHistory.create({
          data: {
            machineId: m.id,
            effectiveFromDate: effDateNorm,
            effectiveFromMonth: effMonth,
            unitRate: nextVal,
            reason: d.reason?.trim() || `تعدیل گروهی نرخ از ${effDateNorm}`,
            createdBy: user.fullName,
          },
        });
        count++;
      }
      await tx.auditLog.create({
        data: {
          type: "settings",
          actor: user.fullName,
          detail: `تعدیل گروهی نرخ ${count} دستگاه از تاریخ ${effDateNorm} (${d.changeType === "percent" ? `${d.value}%` : `${d.value} ریال`}).`,
        },
      });
    });
    return NextResponse.json({ ok: true, count });
  }
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const kind = req.nextUrl.searchParams.get("kind") === "machine" ? "machine" : "worker";
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "شناسه نامعتبر است." }, { status: 400 });

  if (kind === "worker") {
    await prisma.workerRateHistory.deleteMany({ where: { id } });
  } else {
    await prisma.machineRateHistory.deleteMany({ where: { id } });
  }
  await prisma.auditLog.create({
    data: {
      type: "settings",
      actor: user.fullName,
      detail: `حذف رکورد تاریخچه ${kind === "worker" ? "حقوق نیرو" : "نرخ ماشین‌آلات"} (${id}).`,
    },
  });
  return NextResponse.json({ ok: true });
}
