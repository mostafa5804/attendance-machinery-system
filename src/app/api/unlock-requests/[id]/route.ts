import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { g2j } from "@/lib/jalali";

const patchSchema = z.object({
  action: z.enum(["approve_unlock", "approve_apply", "reject", "close_early"]),
  grantedMinutes: z.number().int().min(10).max(10080).optional(),
  reviewNote: z.string().max(400).optional(),
  proposed: z
    .array(
      z.object({
        workerId: z.string().optional(),
        machineId: z.string().optional(),
        status: z.string(),
        overtime: z.number().optional(),
        hours: z.number().optional(),
        note: z.string().optional(),
      })
    )
    .optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "SUPERVISOR"]);
  if (error || !user) return error!;

  const { id } = await context.params;
  const existing = await prisma.unlockRequest.findUnique({
    where: { id },
    include: { unit: { select: { name: true } } },
  });
  if (!existing) return NextResponse.json({ error: "درخواست یافت نشد." }, { status: 404 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400 });
  const { action, grantedMinutes, reviewNote, proposed: editedProposed } = parsed.data;

  // close_early: allowed for MANAGER OR the requesting SUPERVISOR of that unit (after finishing entry)
  if (action === "close_early") {
    if (user.role === "SUPERVISOR" && existing.unitId !== user.unitId) {
      return NextResponse.json({ error: "شما مجاز به بستن فرجه واحد دیگر نیستید." }, { status: 403 });
    }
    const closeMsg =
      reviewNote?.trim() ||
      (user.role === "MANAGER"
        ? "فرجه توسط مدیر پیش از موعد غیرفعال و بسته شد."
        : "ثبت کارکرد توسط سرپرست تکمیل و فرجه بسته شد.");
    const updated = await prisma.$transaction(async (tx) => {
      await tx.slotUnlock.deleteMany({
        where: { unitId: existing.unitId, dateKey: existing.dateKey },
      });
      const r = await tx.unlockRequest.update({
        where: { id },
        data: {
          status: "approved_applied",
          expiresAt: new Date(),
          reviewedByName: existing.reviewedByName || user.fullName,
          reviewNote: closeMsg,
          reviewedAt: existing.reviewedAt || new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          type: "unlock",
          actor: user.fullName,
          detail: `بستن و پایان فرجه بازگشایی ${existing.unit.name} (${existing.dateKey}): ${closeMsg}`,
        },
      });
      return r;
    });
    return NextResponse.json({ ok: true, request: updated });
  }

  // MANAGER and SITE_SUPERVISOR can review, edit, approve/apply or reject pending requests
  if (user.role !== "MANAGER" && user.role !== "SITE_SUPERVISOR") {
    return NextResponse.json({ error: "فقط مدیر سایت یا سرپرست کارگاه مجاز به تأیید یا رد درخواست است." }, { status: 403 });
  }
  if (existing.status !== "pending") {
    return NextResponse.json({ error: "این درخواست قبلاً بررسی شده است." }, { status: 409 });
  }

  if (action === "reject") {
    const updated = await prisma.unlockRequest.update({
      where: { id },
      data: {
        status: "rejected",
        reviewedByName: user.fullName,
        reviewNote: reviewNote?.trim() || "",
        reviewedAt: new Date(),
      },
    });
    await prisma.auditLog.create({
      data: {
        type: "unlock",
        actor: user.fullName,
        detail: `رد درخواست بازگشایی ${existing.unit.name} (${existing.dateKey})${reviewNote ? `: ${reviewNote.trim()}` : ""}.`,
      },
    });
    return NextResponse.json({ ok: true, request: updated });
  }

  if (action === "approve_unlock") {
    const mins = grantedMinutes ?? existing.requestedMinutes ?? 240;
    const expiresAt = new Date(Date.now() + mins * 60_000);
    const updated = await prisma.$transaction(async (tx) => {
      await tx.slotUnlock.upsert({
        where: { unitId_dateKey: { unitId: existing.unitId, dateKey: existing.dateKey } },
        update: {
          reason: `تأیید درخواست بازگشایی (${mins} دقیقه): ${existing.reason}`,
          unlockedBy: user.fullName,
          unlockedAt: new Date(),
          expiresAt,
        },
        create: {
          unitId: existing.unitId,
          dateKey: existing.dateKey,
          reason: `تأیید درخواست بازگشایی (${mins} دقیقه): ${existing.reason}`,
          unlockedBy: user.fullName,
          expiresAt,
        },
      });
      const r = await tx.unlockRequest.update({
        where: { id },
        data: {
          status: "approved_unlock",
          grantedMinutes: mins,
          expiresAt,
          reviewedByName: user.fullName,
          reviewNote: reviewNote?.trim() || "",
          reviewedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          type: "unlock",
          actor: user.fullName,
          detail: `تأیید درخواست و اعطای فرجه ${mins} دقیقه‌ای به ${existing.unit.name} (${existing.dateKey}).`,
        },
      });
      return r;
    });
    return NextResponse.json({ ok: true, request: updated });
  }

  // approve_apply: apply proposed edits (with optional reviewer edits!) directly
  const proposed =
    editedProposed && editedProposed.length > 0
      ? editedProposed
      : (() => {
          try {
            return JSON.parse(existing.proposedJson || "[]") as {
              workerId?: string;
              machineId?: string;
              status: string;
              overtime?: number;
              hours?: number;
              note?: string;
            }[];
          } catch {
            return [];
          }
        })();

  if (!proposed.length) {
    return NextResponse.json({ error: "این درخواست شامل ردیف اصلاحی نیست." }, { status: 400 });
  }

  const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const stdHours = settings?.standardShiftHours ?? 10;
  const [gy, gm, gd] = existing.dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);

  // Verify all proposed IDs belong to the requesting unit (or are active guests there)
  if (existing.scope === "attendance") {
    const proposedWorkerIds = proposed.map((p) => p.workerId).filter((x): x is string => Boolean(x));
    if (proposedWorkerIds.length > 0) {
      const [unitWorkers, guestWorkers] = await Promise.all([
        prisma.worker.findMany({ where: { id: { in: proposedWorkerIds }, unitId: existing.unitId }, select: { id: true } }),
        prisma.guestAssignment.findMany({
          where: { kind: "worker", dateKey: existing.dateKey, toUnitId: existing.unitId, itemId: { in: proposedWorkerIds } },
          select: { itemId: true },
        }),
      ]);
      const allowedIds = new Set([...unitWorkers.map((w) => w.id), ...guestWorkers.map((g) => g.itemId)]);
      const invalidId = proposedWorkerIds.find((wid) => !allowedIds.has(wid));
      if (invalidId) {
        return NextResponse.json({ error: "یکی از نفرات انتخاب‌شده متعلق به این واحد نیست." }, { status: 403 });
      }
    }
  } else {
    const proposedMachineIds = proposed.map((p) => p.machineId).filter((x): x is string => Boolean(x));
    if (proposedMachineIds.length > 0) {
      const [unitMachines, guestMachines] = await Promise.all([
        prisma.machine.findMany({ where: { id: { in: proposedMachineIds }, unitId: existing.unitId }, select: { id: true } }),
        prisma.guestAssignment.findMany({
          where: { kind: "machine", dateKey: existing.dateKey, toUnitId: existing.unitId, itemId: { in: proposedMachineIds } },
          select: { itemId: true },
        }),
      ]);
      const allowedIds = new Set([...unitMachines.map((m) => m.id), ...guestMachines.map((g) => g.itemId)]);
      const invalidId = proposedMachineIds.find((mid) => !allowedIds.has(mid));
      if (invalidId) {
        return NextResponse.json({ error: "یکی از دستگاه‌های انتخاب‌شده متعلق به این واحد نیست." }, { status: 403 });
      }
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    let applied = 0;
    if (existing.scope === "attendance") {
      for (const item of proposed) {
        if (!item.workerId) continue;
        const isZero = item.status === "absent" || item.status === "leave" || item.status === "settled";
        const baseHours = isZero ? 0 : stdHours;
        const overtime = isZero ? 0 : Number(item.overtime) || 0;
        const totalHours = isZero ? 0 : baseHours + overtime;
        await tx.attendanceRecord.upsert({
          where: {
            workerId_monthKey_jDay: {
              workerId: item.workerId,
              monthKey: existing.monthKey,
              jDay: jd,
            },
          },
          update: {
            status: item.status,
            baseHours,
            overtime,
            totalHours,
            note: item.note ?? "",
            dateKey: existing.dateKey,
            recordedUnitId: existing.unitId,
            updatedById: user.id,
          },
          create: {
            workerId: item.workerId,
            monthKey: existing.monthKey,
            jYear: jy,
            jMonth: jm,
            jDay: jd,
            dateKey: existing.dateKey,
            status: item.status,
            baseHours,
            overtime,
            totalHours,
            note: item.note ?? "",
            recordedUnitId: existing.unitId,
            updatedById: user.id,
          },
        });
        applied++;
      }
      await tx.dailySubmission.upsert({
        where: { unitId_dateKey: { unitId: existing.unitId, dateKey: existing.dateKey } },
        update: { submittedBy: `${existing.requestedByName} (تأیید: ${user.fullName})`, submittedAt: new Date() },
        create: {
          unitId: existing.unitId,
          dateKey: existing.dateKey,
          monthKey: existing.monthKey,
          jDay: jd,
          submittedBy: `${existing.requestedByName} (تأیید: ${user.fullName})`,
        },
      });
    } else {
      for (const item of proposed) {
        if (!item.machineId) continue;
        await tx.machineLog.upsert({
          where: {
            machineId_monthKey_jDay: {
              machineId: item.machineId,
              monthKey: existing.monthKey,
              jDay: jd,
            },
          },
          update: {
            status: item.status,
            hours: Number(item.hours) || 0,
            note: item.note ?? "",
            dateKey: existing.dateKey,
            recordedUnitId: existing.unitId,
            updatedById: user.id,
          },
          create: {
            machineId: item.machineId,
            monthKey: existing.monthKey,
            jYear: jy,
            jMonth: jm,
            jDay: jd,
            dateKey: existing.dateKey,
            status: item.status,
            hours: Number(item.hours) || 0,
            note: item.note ?? "",
            recordedUnitId: existing.unitId,
            updatedById: user.id,
          },
        });
        applied++;
      }
    }

    const r = await tx.unlockRequest.update({
      where: { id },
      data: {
        status: "approved_applied",
        proposedJson: JSON.stringify(proposed),
        reviewedByName: user.fullName,
        reviewNote: reviewNote?.trim() || `${applied} ردیف با موفقیت تأیید و ثبت شد.`,
        reviewedAt: new Date(),
      },
    });
    await tx.auditLog.create({
      data: {
        type: "unlock",
        actor: user.fullName,
        detail: `تأیید و اعمال مستقیم ${applied} ردیف از درخواست ${existing.unit.name} (${existing.dateKey}).`,
      },
    });
    return r;
  });

  return NextResponse.json({ ok: true, request: updated });
}
