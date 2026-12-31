import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { computeNextCodeForPrefix, resolveMachinePrefixFromConfig } from "@/lib/domain";
import { sanitizeMachineForRole } from "@/lib/privacy";

const createSchema = z.object({
  category: z.enum(["LIGHT", "HEAVY"]),
  ownershipType: z.enum(["RENTED", "COMPANY"]).default("RENTED"),
  isKeyHandover: z.boolean().optional(),
  type: z.string().min(1),
  code: z.string().optional(),
  ownerName: z.string().optional(),
  operatorName: z.string().optional(),
  unitId: z.string().min(1),
  unitRate: z.number().min(0).default(0),
  deduction: z.number().min(0).default(0),
  monthNote: z.string().optional(),
  status: z.enum(["active", "inactive"]).optional(),
  bankName: z.string().optional(),
  iban: z.string().optional(),
  startDate: z.string().optional(),
  exitDate: z.string().optional(),
  exitReason: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "اطلاعات دستگاه نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  if (user.role === "SUPERVISOR" && user.unitId !== d.unitId) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به این واحد." }, { status: 403 });
  }
  const canFinancial = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";

  let finalCode = (d.code || "").trim();
  if (!finalCode) {
    const [existing, settings] = await Promise.all([
      prisma.machine.findMany({ select: { code: true } }),
      prisma.systemSetting.findUnique({ where: { id: "default" }, select: { machineCategoriesJson: true } }),
    ]);
    finalCode = computeNextCodeForPrefix(
      existing.map((x) => x.code),
      resolveMachinePrefixFromConfig(d.category, d.ownershipType, settings?.machineCategoriesJson)
    );
  }

  try {
    const machine = await prisma.machine.create({
      data: {
        id: `m_${crypto.randomUUID()}`,
        code: finalCode,
        type: d.type.trim(),
        category: d.category,
        ownershipType: d.ownershipType,
        isKeyHandover: d.ownershipType === "RENTED" ? Boolean(d.isKeyHandover) : false,
        ownerName: d.ownerName?.trim() || (d.ownershipType === "COMPANY" ? "شرکت نمونه صنعتی" : "-"),
        operatorName: d.operatorName?.trim() || d.ownerName?.trim() || "—",
        unitId: d.unitId,
        unitRate: canFinancial ? Math.round(d.unitRate) : 0,
        deduction: canFinancial ? Math.round(d.deduction) : 0,
        monthNote: d.monthNote?.trim() || "",
        status: canFinancial && d.status ? d.status : "active",
        bankName: canFinancial ? d.bankName?.trim() || "" : "",
        iban: canFinancial ? d.iban?.trim() || "" : "",
        startDate: canFinancial ? d.startDate?.trim() || "" : "",
        exitDate: canFinancial ? d.exitDate?.trim() || "" : "",
        exitReason: canFinancial ? d.exitReason?.trim() || "" : "",
      },
    });
    await prisma.auditLog.create({
      data: {
        type: "machine",
        actor: user.fullName,
        detail: `افزودن دستگاه جدید: ${machine.type} (${machine.code} — ${machine.ownershipType === "RENTED" ? "استیجاری" : "شرکتی"}).`,
      },
    });
    return NextResponse.json({ ok: true, machine: sanitizeMachineForRole(machine, user.role) });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "P2002") {
      return NextResponse.json({ error: "کد دستگاه تکراری است." }, { status: 409 });
    }
    if ((err as { code?: string })?.code === "P2003") {
      return NextResponse.json({ error: "واحد سازمانی انتخاب‌شده نامعتبر است." }, { status: 400 });
    }
    return NextResponse.json({ error: "خطا در ثبت دستگاه جدید." }, { status: 400 });
  }
}
