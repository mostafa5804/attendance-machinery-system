import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { todayJalaliStr } from "@/lib/jalali";

const schema = z.object({
  fromUnitId: z.string().optional(),
  workerIds: z.array(z.string()).optional(),
  machineIds: z.array(z.string()).optional(),
  toUnitId: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;
  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  if (!isFullAccess && !hasHrPrivileges(user)) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به جابه‌جایی گروهی." }, { status: 403 });
  }
  if (!isFullAccess && (await req.clone().json().catch(() => ({})))?.machineIds?.length) {
    return NextResponse.json({ error: "اداری مجاز به جابه‌جایی ماشین‌آلات نیست." }, { status: 403 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400 });
  const { fromUnitId, workerIds, machineIds, toUnitId } = parsed.data;

  const destUnit = await prisma.unit.findUnique({ where: { id: toUnitId } });
  if (!destUnit) return NextResponse.json({ error: "واحد مقصد یافت نشد." }, { status: 404 });

  if (fromUnitId && fromUnitId === toUnitId && !workerIds?.length && !machineIds?.length) {
    return NextResponse.json({ error: "واحد مبدا و مقصد نباید یکسان باشند." }, { status: 400 });
  }

  const todayJ = todayJalaliStr();
  let movedWorkers = 0;
  let movedMachines = 0;

  await prisma.$transaction(async (tx) => {
    if (workerIds && workerIds.length > 0) {
      const targetWorkers = await tx.worker.findMany({
        where: { id: { in: workerIds }, unitId: { not: toUnitId } },
        select: { id: true },
      });
      if (targetWorkers.length > 0) {
        const ids = targetWorkers.map((w) => w.id);
        await tx.worker.updateMany({ where: { id: { in: ids } }, data: { unitId: toUnitId } });
        await tx.workerAssignmentHistory.updateMany({
          where: { workerId: { in: ids }, toDate: "امروز" },
          data: { toDate: todayJ, kind: "hist" },
        });
        await tx.workerAssignmentHistory.createMany({
          data: ids.map((workerId) => ({
            workerId,
            unitId: toUnitId,
            fromDate: todayJ,
            toDate: "امروز",
            note: `انتقال انتخابی به ${destUnit.name}`,
            kind: "current",
          })),
        });
        movedWorkers = ids.length;
      }
    } else if (fromUnitId && fromUnitId !== toUnitId && !machineIds?.length) {
      const targetWorkers = await tx.worker.findMany({
        where: { unitId: fromUnitId, status: "active" },
        select: { id: true },
      });
      if (targetWorkers.length > 0) {
        const ids = targetWorkers.map((w) => w.id);
        await tx.worker.updateMany({ where: { id: { in: ids } }, data: { unitId: toUnitId } });
        await tx.workerAssignmentHistory.updateMany({
          where: { workerId: { in: ids }, toDate: "امروز" },
          data: { toDate: todayJ, kind: "hist" },
        });
        await tx.workerAssignmentHistory.createMany({
          data: ids.map((workerId) => ({
            workerId,
            unitId: toUnitId,
            fromDate: todayJ,
            toDate: "امروز",
            note: `جابه‌جایی گروهی کل واحد به ${destUnit.name}`,
            kind: "current",
          })),
        });
        movedWorkers = ids.length;
      }
    }

    if (machineIds && machineIds.length > 0) {
      const res = await tx.machine.updateMany({
        where: { id: { in: machineIds }, unitId: { not: toUnitId } },
        data: { unitId: toUnitId },
      });
      movedMachines = res.count;
    }

    const parts: string[] = [];
    if (movedWorkers) parts.push(`${movedWorkers} نفر`);
    if (movedMachines) parts.push(`${movedMachines} دستگاه`);
    await tx.auditLog.create({
      data: {
        type: "reassign",
        actor: user.fullName,
        detail: `جابه‌جایی گروهی (${parts.join(" و ") || "۰ مورد"}) به واحد «${destUnit.name}».`,
      },
    });
  });

  return NextResponse.json({
    ok: true,
    count: movedWorkers + movedMachines,
    movedWorkers,
    movedMachines,
  });
}
