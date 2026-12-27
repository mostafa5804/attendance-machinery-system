import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { todayJalaliStr } from "@/lib/jalali";

const schema = z.object({
  addWorkerIds: z.array(z.string()).default([]),
  removeWorkerIds: z.array(z.string()).default([]),
  addMachineIds: z.array(z.string()).default([]),
  removeMachineIds: z.array(z.string()).default([]),
  removeTargetUnitId: z.string().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER"]);
  if (error || !user) return error!;

  const { id: unitId } = await context.params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "داده‌های تخصیص نامعتبر است." }, { status: 400 });
  }
  const { addWorkerIds, removeWorkerIds, addMachineIds, removeMachineIds, removeTargetUnitId } = parsed.data;

  const targetUnit = await prisma.unit.findUnique({ where: { id: unitId } });
  if (!targetUnit) return NextResponse.json({ error: "واحد مورد نظر یافت نشد." }, { status: 404 });

  const hasRemovals = removeWorkerIds.length > 0 || removeMachineIds.length > 0;
  let destUnit: { id: string; name: string } | null = null;
  if (hasRemovals) {
    if (!removeTargetUnitId || removeTargetUnitId === unitId) {
      return NextResponse.json(
        { error: "برای حذف نیرو یا دستگاه از این واحد، انتخاب یک واحد مقصد دیگر الزامی است." },
        { status: 400 }
      );
    }
    destUnit = await prisma.unit.findUnique({
      where: { id: removeTargetUnitId },
      select: { id: true, name: true },
    });
    if (!destUnit) {
      return NextResponse.json({ error: "واحد مقصد انتخاب‌شده معتبر نیست." }, { status: 400 });
    }
  }

  const todayJ = todayJalaliStr();
  let addedW = 0, removedW = 0, addedM = 0, removedM = 0;

  await prisma.$transaction(async (tx) => {
    // Workers to ADD
    if (addWorkerIds.length > 0) {
      const toAdd = await tx.worker.findMany({
        where: { id: { in: addWorkerIds }, unitId: { not: unitId } },
        select: { id: true },
      });
      if (toAdd.length > 0) {
        const ids = toAdd.map((w) => w.id);
        await tx.worker.updateMany({ where: { id: { in: ids } }, data: { unitId } });
        await tx.workerAssignmentHistory.updateMany({
          where: { workerId: { in: ids }, toDate: "امروز" },
          data: { toDate: todayJ, kind: "hist" },
        });
        await tx.workerAssignmentHistory.createMany({
          data: ids.map((workerId) => ({
            workerId,
            unitId,
            fromDate: todayJ,
            toDate: "امروز",
            note: `تخصیص گروهی به ${targetUnit.name}`,
            kind: "current",
          })),
        });
        addedW = ids.length;
      }
    }

    // Workers to REMOVE -> destUnit
    if (removeWorkerIds.length > 0 && destUnit) {
      const toRem = await tx.worker.findMany({
        where: { id: { in: removeWorkerIds }, unitId },
        select: { id: true },
      });
      if (toRem.length > 0) {
        const ids = toRem.map((w) => w.id);
        await tx.worker.updateMany({ where: { id: { in: ids } }, data: { unitId: destUnit.id } });
        await tx.workerAssignmentHistory.updateMany({
          where: { workerId: { in: ids }, toDate: "امروز" },
          data: { toDate: todayJ, kind: "hist" },
        });
        await tx.workerAssignmentHistory.createMany({
          data: ids.map((workerId) => ({
            workerId,
            unitId: destUnit!.id,
            fromDate: todayJ,
            toDate: "امروز",
            note: `خروج گروهی از ${targetUnit.name} و انتقال به ${destUnit!.name}`,
            kind: "current",
          })),
        });
        removedW = ids.length;
      }
    }

    // Machines to ADD
    if (addMachineIds.length > 0) {
      const res = await tx.machine.updateMany({
        where: { id: { in: addMachineIds }, unitId: { not: unitId } },
        data: { unitId },
      });
      addedM = res.count;
    }

    // Machines to REMOVE -> destUnit
    if (removeMachineIds.length > 0 && destUnit) {
      const res = await tx.machine.updateMany({
        where: { id: { in: removeMachineIds }, unitId },
        data: { unitId: destUnit.id },
      });
      removedM = res.count;
    }

    const parts: string[] = [];
    if (addedW) parts.push(`+${addedW} نیرو`);
    if (removedW && destUnit) parts.push(`−${removedW} نیرو (انتقال به ${destUnit.name})`);
    if (addedM) parts.push(`+${addedM} دستگاه`);
    if (removedM && destUnit) parts.push(`−${removedM} دستگاه (انتقال به ${destUnit.name})`);

    if (parts.length > 0) {
      await tx.auditLog.create({
        data: {
          type: "reassign",
          actor: user.fullName,
          detail: `تخصیص گروهی واحد «${targetUnit.name}»: ${parts.join("، ")}.`,
        },
      });
    }
  });

  return NextResponse.json({
    ok: true,
    addedWorkers: addedW,
    removedWorkers: removedW,
    addedMachines: addedM,
    removedMachines: removedM,
  });
}
