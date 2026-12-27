import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const createSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kind: z.enum(["worker", "machine"]),
  itemId: z.string().min(1),
  toUnitId: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400 });
  }
  const { dateKey, kind, itemId, toUnitId } = parsed.data;
  if (user.role === "SUPERVISOR" && user.unitId !== toUnitId) {
    return NextResponse.json({ error: "فقط می‌توانید برای واحد خود نیروی مهمان/کمکی اضافه کنید." }, { status: 403 });
  }

  let fromUnitId = "";
  let itemLabel = "";
  if (kind === "worker") {
    const w = await prisma.worker.findUnique({ where: { id: itemId } });
    if (!w) return NextResponse.json({ error: "نیرو یافت نشد." }, { status: 404 });
    fromUnitId = w.unitId;
    itemLabel = w.fullName;
  } else {
    const m = await prisma.machine.findUnique({ where: { id: itemId } });
    if (!m) return NextResponse.json({ error: "دستگاه یافت نشد." }, { status: 404 });
    fromUnitId = m.unitId;
    itemLabel = `${m.type} (${m.code})`;
  }

  if (fromUnitId === toUnitId) {
    return NextResponse.json({ error: "این مورد از قبل عضو همین واحد است." }, { status: 400 });
  }

  // Check Anti-Duplicate Guard BEFORE insert for crisp Persian message
  const existing = await prisma.guestAssignment.findUnique({
    where: { dateKey_kind_itemId: { dateKey, kind, itemId } },
    include: { toUnit: true },
  });
  if (existing) {
    return NextResponse.json(
      {
        error: `قفل ضد‌تکرار: «${itemLabel}» قبلاً در تاریخ ${dateKey} در «${existing.toUnit.name}» ثبت شده است.`,
      },
      { status: 409 }
    );
  }

  try {
    const created = await prisma.guestAssignment.create({
      data: {
        dateKey,
        kind,
        itemId,
        fromUnitId,
        toUnitId,
        createdBy: user.fullName,
      },
    });
    await prisma.auditLog.create({
      data: {
        type: "transfer",
        actor: user.fullName,
        detail: `افزودن ${kind === "worker" ? "نیروی مهمان" : "دستگاه کمکی"} «${itemLabel}» با قفل ضد‌تکرار در واحد مبدا.`,
      },
    });
    return NextResponse.json({ ok: true, guest: created });
  } catch {
    return NextResponse.json(
      { error: `قفل ضد‌تکرار: «${itemLabel}» در این تاریخ در واحد دیگری ثبت شده است.` },
      { status: 409 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const dateKey = req.nextUrl.searchParams.get("dateKey") || "";
  const kind = req.nextUrl.searchParams.get("kind") || "";
  const itemId = req.nextUrl.searchParams.get("itemId") || "";
  if (!dateKey || !kind || !itemId) {
    return NextResponse.json({ error: "پارامترهای حذف ناقص است." }, { status: 400 });
  }

  const existing = await prisma.guestAssignment.findUnique({
    where: { dateKey_kind_itemId: { dateKey, kind, itemId } },
  });
  if (!existing) {
    return NextResponse.json({ ok: true });
  }
  if (user.role === "SUPERVISOR" && user.unitId !== existing.toUnitId) {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }

  await prisma.guestAssignment.delete({ where: { id: existing.id } });
  await prisma.auditLog.create({
    data: {
      type: "transfer",
      actor: user.fullName,
      detail: `حذف ${kind === "worker" ? "نیروی مهمان" : "دستگاه کمکی"} و آزادسازی در واحد مبدا.`,
    },
  });
  return NextResponse.json({ ok: true });
}
