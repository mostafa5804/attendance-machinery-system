import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { g2j, monthKeyFrom } from "@/lib/jalali";

export async function GET() {
  const { user, error } = await requireUser([
    "MANAGER",
    "SITE_SUPERVISOR",
    "ADMIN_HR",
    "SUPERVISOR",
  ]);
  if (error || !user) return error!;

  const where =
    user.role === "MANAGER" || user.role === "SITE_SUPERVISOR"
      ? undefined
      : user.role === "ADMIN_HR"
      ? { scope: "attendance" }
      : { unitId: user.unitId || "" };

  const list = await prisma.unlockRequest.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json({
    requests: list.map((r) => ({
      ...r,
      proposed: (() => {
        try {
          return JSON.parse(r.proposedJson || "[]");
        } catch {
          return [];
        }
      })(),
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
    })),
  });
}

const proposedItemSchema = z.object({
  workerId: z.string().optional(),
  machineId: z.string().optional(),
  status: z.string().min(1),
  overtime: z.number().min(0).max(16).optional(),
  hours: z.number().min(0).max(24).optional(),
  note: z.string().max(300).optional(),
});

const createSchema = z.object({
  unitId: z.string().min(1),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scope: z.enum(["attendance", "machinery"]).default("attendance"),
  targetAudience: z.enum(["manager", "hr_notify"]).default("manager"),
  requestMode: z.enum(["timed_unlock", "direct_apply"]).default("direct_apply"),
  requestedMinutes: z.number().int().min(0).max(10080).default(0),
  reason: z.string().min(3, "ذکر دلیل درخواست الزامی است.").max(500),
  proposedRecords: z.array(proposedItemSchema).default([]),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "اطلاعات درخواست نامعتبر است." },
      { status: 400 }
    );
  }
  const d = parsed.data;
  if (user.role === "SUPERVISOR" && user.unitId !== d.unitId) {
    return NextResponse.json({ error: "فقط می‌توانید برای واحد خود درخواست ارسال کنید." }, { status: 403 });
  }
  if (d.requestMode === "direct_apply" && d.proposedRecords.length === 0) {
    return NextResponse.json(
      { error: "در حالت ارسال مستقیم اصلاحات، حداقل یک ردیف اصلاحی انتخاب کنید." },
      { status: 400 }
    );
  }

  const unit = await prisma.unit.findUnique({ where: { id: d.unitId } });
  if (!unit) return NextResponse.json({ error: "واحد یافت نشد." }, { status: 404 });

  const [gy, gm, gd] = d.dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  // ADMIN_HR never receives machinery requests
  const audience = d.scope === "machinery" ? "manager" : d.targetAudience;

  const created = await prisma.unlockRequest.create({
    data: {
      unitId: d.unitId,
      dateKey: d.dateKey,
      monthKey,
      jDay: jd,
      scope: d.scope,
      targetAudience: audience,
      requestMode: d.requestMode,
      requestedMinutes: d.requestedMinutes,
      reason: d.reason.trim(),
      proposedJson: JSON.stringify(d.proposedRecords),
      status: "pending",
      requestedById: user.id,
      requestedByName: user.fullName,
    },
  });

  await prisma.auditLog.create({
    data: {
      type: "unlock",
      actor: user.fullName,
      detail: `ثبت درخواست ${d.requestMode === "direct_apply" ? "اعمال مستقیم اصلاح" : `فرجه ${d.requestedMinutes} دقیقه‌ای`} برای ${unit.name} (${d.dateKey} — ${d.scope === "machinery" ? "ماشین‌آلات" : "نفرات"}): ${d.reason.trim()}.`,
    },
  });

  return NextResponse.json({ ok: true, request: created });
}
