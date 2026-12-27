import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { enumerateDateKeys, jalaliStrToDateKey, todayJalaliStr } from "@/lib/jalali";

const actionSchema = z.object({
  action: z.enum(["accept", "mgr_approve", "reject", "complete"]),
});

async function resolveTransferMembers(kind: string, ids: string[]) {
  if (kind === "bundle") {
    const bundles = await prisma.crewBundle.findMany({ where: { id: { in: ids } } });
    const workerIds = new Set<string>();
    const machineIds = new Set<string>();
    for (const b of bundles) {
      for (const wid of JSON.parse(b.workerIdsJson || "[]") as string[]) workerIds.add(wid);
      for (const mid of JSON.parse(b.machineIdsJson || "[]") as string[]) machineIds.add(mid);
    }
    return { workerIds: Array.from(workerIds), machineIds: Array.from(machineIds), bundleIds: bundles.map((b) => b.id) };
  }
  if (kind === "machine") return { workerIds: [], machineIds: ids, bundleIds: [] };
  return { workerIds: ids, machineIds: [], bundleIds: [] };
}

async function activateTransfer(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  tr: {
    id: string;
    kind: string;
    itemIdsJson: string;
    fromUnitId: string;
    toUnitId: string;
    mode: string;
    startDate: string;
    endDate: string;
  }
) {
  const ids = JSON.parse(tr.itemIdsJson || "[]") as string[];
  const { workerIds, machineIds, bundleIds } = await resolveTransferMembers(tr.kind, ids);
  const todayJ = todayJalaliStr();

  await tx.transferRequest.update({
    where: { id: tr.id },
    data: { status: "active" },
  });

  if (tr.mode === "perm") {
    if (workerIds.length > 0) {
      await tx.worker.updateMany({ where: { id: { in: workerIds } }, data: { unitId: tr.toUnitId } });
      await tx.workerAssignmentHistory.updateMany({
        where: { workerId: { in: workerIds }, toDate: "امروز" },
        data: { toDate: tr.startDate || todayJ, kind: "hist" },
      });
      await tx.workerAssignmentHistory.createMany({
        data: workerIds.map((wid) => ({
          workerId: wid,
          unitId: tr.toUnitId,
          fromDate: tr.startDate || todayJ,
          toDate: "امروز",
          note: tr.kind === "bundle" ? "انتقال دائم اکیپ" : "انتقال دائم",
          kind: "current",
        })),
      });
    }
    if (machineIds.length > 0) {
      await tx.machine.updateMany({ where: { id: { in: machineIds } }, data: { unitId: tr.toUnitId } });
    }
    if (bundleIds.length > 0) {
      await tx.crewBundle.updateMany({ where: { id: { in: bundleIds } }, data: { unitId: tr.toUnitId } });
    }
  } else {
    const dateKeys = enumerateDateKeys(tr.startDate || todayJ, tr.endDate || tr.startDate || todayJ, 31);
    for (const dk of dateKeys) {
      for (const wid of workerIds) {
        await tx.guestAssignment.upsert({
          where: { dateKey_kind_itemId: { dateKey: dk, kind: "worker", itemId: wid } },
          update: { toUnitId: tr.toUnitId, fromUnitId: tr.fromUnitId },
          create: {
            dateKey: dk,
            kind: "worker",
            itemId: wid,
            fromUnitId: tr.fromUnitId,
            toUnitId: tr.toUnitId,
            createdBy: "سیستم جابه‌جایی",
          },
        });
      }
      for (const mid of machineIds) {
        await tx.guestAssignment.upsert({
          where: { dateKey_kind_itemId: { dateKey: dk, kind: "machine", itemId: mid } },
          update: { toUnitId: tr.toUnitId, fromUnitId: tr.fromUnitId },
          create: {
            dateKey: dk,
            kind: "machine",
            itemId: mid,
            fromUnitId: tr.fromUnitId,
            toUnitId: tr.toUnitId,
            createdBy: "سیستم جابه‌جایی",
          },
        });
      }
    }
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const { id } = await context.params;
  const tr = await prisma.transferRequest.findUnique({ where: { id } });
  if (!tr) return NextResponse.json({ error: "درخواست یافت نشد." }, { status: 404 });

  if (user.role === "SUPERVISOR" && user.unitId !== tr.fromUnitId && user.unitId !== tr.toUnitId) {
    return NextResponse.json({ error: "شما مجاز به اقدام روی این درخواست نیستید." }, { status: 403 });
  }

  const parsed = actionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "عملیات نامعتبر است." }, { status: 400 });
  const { action } = parsed.data;

  // Enforce allowed state machine transitions
  const ALLOWED_STATUS: Record<string, string[]> = {
    accept: ["pending_counterpart"],
    mgr_approve: ["pending_counterpart", "pending_manager"],
    reject: ["pending_counterpart", "pending_manager"],
    complete: ["active"],
  };
  if (!ALLOWED_STATUS[action]?.includes(tr.status)) {
    return NextResponse.json({ error: "وضعیت فعلی درخواست اجازه انجام این عملیات را نمی‌دهد." }, { status: 409 });
  }

  if (action === "mgr_approve") {
    if (user.role !== "MANAGER" && user.role !== "SITE_SUPERVISOR") {
      return NextResponse.json({ error: "فقط مدیر سایت یا سرپرست کارگاه مجاز به تأیید نهایی است." }, { status: 403 });
    }
    await prisma.$transaction(
      async (tx) => {
        await activateTransfer(tx, tr);
        await tx.auditLog.create({
          data: { type: "transfer", actor: user.fullName, detail: `تأیید نهایی جابه‌جایی (${tr.id}).` },
        });
      },
      { timeout: 20000 }
    );
    return NextResponse.json({ ok: true, status: "active" });
  }

  if (action === "accept") {
    if (user.role === "SUPERVISOR" && tr.requestedByUnitId && tr.requestedByUnitId === user.unitId) {
      return NextResponse.json(
        { error: "واحد ثبت‌کننده درخواست نمی‌تواند درخواست خودش را تأیید کند؛ منتظر تأیید واحد مقابل بمانید." },
        { status: 403 }
      );
    }
    const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    if (settings?.transferPolicy === "free_notify") {
      await prisma.$transaction(
        async (tx) => {
          await activateTransfer(tx, tr);
          await tx.auditLog.create({
            data: { type: "transfer", actor: user.fullName, detail: "اجرای فوری جابه‌جایی (سیاست آزاد با اعلان به مدیر)." },
          });
        },
        { timeout: 20000 }
      );
      return NextResponse.json({ ok: true, status: "active" });
    }
    await prisma.transferRequest.update({ where: { id }, data: { status: "pending_manager" } });
    await prisma.auditLog.create({
      data: { type: "transfer", actor: user.fullName, detail: "تأیید اولیه جابه‌جایی؛ ارجاع به کارتابل مدیر سایت." },
    });
    return NextResponse.json({ ok: true, status: "pending_manager" });
  }

  if (action === "reject") {
    await prisma.transferRequest.update({ where: { id }, data: { status: "rejected" } });
    await prisma.auditLog.create({
      data: { type: "transfer", actor: user.fullName, detail: "رد درخواست جابه‌جایی." },
    });
    return NextResponse.json({ ok: true, status: "rejected" });
  }

  // complete — clean up future/today temporary guest assignments created by this transfer
  const ids = JSON.parse(tr.itemIdsJson || "[]") as string[];
  const { workerIds, machineIds } = await resolveTransferMembers(tr.kind, ids);
  const todayDk = jalaliStrToDateKey(todayJalaliStr()) || new Date().toISOString().slice(0, 10);
  if (workerIds.length > 0) {
    await prisma.guestAssignment.deleteMany({
      where: { kind: "worker", itemId: { in: workerIds }, toUnitId: tr.toUnitId, dateKey: { gte: todayDk } },
    });
  }
  if (machineIds.length > 0) {
    await prisma.guestAssignment.deleteMany({
      where: { kind: "machine", itemId: { in: machineIds }, toUnitId: tr.toUnitId, dateKey: { gte: todayDk } },
    });
  }

  await prisma.transferRequest.update({ where: { id }, data: { status: "completed" } });
  await prisma.auditLog.create({
    data: { type: "transfer", actor: user.fullName, detail: "بازگشت / اتمام جابه‌جایی." },
  });
  return NextResponse.json({ ok: true, status: "completed" });
}
