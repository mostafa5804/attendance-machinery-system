import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { parseMonthKey } from "@/lib/jalali";

const schema = z.object({
  targetMonthKey: z.string().regex(/^\d{4}-\d{2}$/),
  sourceMonthKey: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  copyInsurance: z.boolean().default(true),
  copySupplementary: z.boolean().default(true),
  overwrite: z.boolean().default(false),
});

function getPrevMonthKey(mk: string): string {
  const { jy, jm } = parseMonthKey(mk);
  const py = jm === 1 ? jy - 1 : jy;
  const pm = jm === 1 ? 12 : jm - 1;
  return `${py}-${String(pm).padStart(2, "0")}`;
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;
  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  if (!isFullAccess && !hasHrPrivileges(user)) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به کپی کسورات حقوقی." }, { status: 403 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "پارامترهای ارسالی نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  const sourceMonthKey = d.sourceMonthKey || getPrevMonthKey(d.targetMonthKey);

  if (!isFullAccess) {
    const ms = await prisma.monthState.findUnique({ where: { monthKey: d.targetMonthKey } });
    if (ms?.isLocked) {
      return NextResponse.json({ error: "این ماه قفل نهایی شده است." }, { status: 423 });
    }
  }

  const [sourceRows, targetRows, activeWorkers] = await Promise.all([
    prisma.workerMonthlyPayroll.findMany({ where: { monthKey: sourceMonthKey } }),
    prisma.workerMonthlyPayroll.findMany({ where: { monthKey: d.targetMonthKey } }),
    prisma.worker.findMany({ where: { status: "active" }, select: { id: true } }),
  ]);

  const activeSet = new Set(activeWorkers.map((w) => w.id));
  const targetMap = new Map(targetRows.map((r) => [r.workerId, r]));

  let copiedCount = 0;
  await prisma.$transaction(async (tx) => {
    for (const src of sourceRows) {
      if (!activeSet.has(src.workerId)) continue;
      const ins = d.copyInsurance ? Math.max(0, Math.round(src.insuranceDeduction || 0)) : 0;
      const sup = d.copySupplementary ? Math.max(0, Math.round(src.supplementaryInsurance || 0)) : 0;
      if (ins === 0 && sup === 0) continue;

      const cur = targetMap.get(src.workerId);
      const nextIns =
        d.copyInsurance && (d.overwrite || !cur || cur.insuranceDeduction === 0)
          ? ins
          : cur?.insuranceDeduction ?? 0;
      const nextSup =
        d.copySupplementary && (d.overwrite || !cur || cur.supplementaryInsurance === 0)
          ? sup
          : cur?.supplementaryInsurance ?? 0;

      if (cur && nextIns === cur.insuranceDeduction && nextSup === cur.supplementaryInsurance) {
        continue;
      }

      await tx.workerMonthlyPayroll.upsert({
        where: { workerId_monthKey: { workerId: src.workerId, monthKey: d.targetMonthKey } },
        update: {
          insuranceDeduction: nextIns,
          supplementaryInsurance: nextSup,
        },
        create: {
          workerId: src.workerId,
          monthKey: d.targetMonthKey,
          insuranceDeduction: nextIns,
          supplementaryInsurance: nextSup,
        },
      });
      copiedCount++;
    }

    await tx.auditLog.create({
      data: {
        type: "settings",
        actor: user.fullName,
        detail: `کپی کسورات ثابت (${d.copyInsurance ? "بیمه" : ""}${d.copyInsurance && d.copySupplementary ? " و " : ""}${d.copySupplementary ? "بیمه تکمیلی" : ""}) از ${sourceMonthKey} به ${d.targetMonthKey} برای ${copiedCount} نفر.`,
      },
    });
  });

  return NextResponse.json({ ok: true, copiedCount, sourceMonthKey, targetMonthKey: d.targetMonthKey });
}
