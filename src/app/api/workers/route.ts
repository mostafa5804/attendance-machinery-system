import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { computeNextCodeForPrefix, resolveWorkerPrefixFromConfig } from "@/lib/domain";

const createSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  code: z.string().optional(),
  role: z.string().min(1),
  empType: z.string().min(1).max(60).default("پرسنل"),
  unitId: z.string().min(1),
  phone: z.string().optional(),
  nationalId: z.string().optional(),
  birthDate: z.string().optional(),
  bankName: z.string().optional(),
  iban: z.string().optional(),
  baseSalary24Days: z.number().nullable().optional(),
  startDate: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;
  if (user.role !== "MANAGER" && user.role !== "SITE_SUPERVISOR" && !hasHrPrivileges(user)) {
    return NextResponse.json({ error: "دسترسی غیرمجاز به افزودن نیرو." }, { status: 403 });
  }

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "اطلاعات نیرو ناقص یا نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  const fullName = `${d.firstName.trim()} ${d.lastName.trim()}`;
  const id = `w_${crypto.randomUUID()}`;
  let finalCode = (d.code || "").trim();
  if (!finalCode) {
    const [existing, settings] = await Promise.all([
      prisma.worker.findMany({ select: { code: true } }),
      prisma.systemSetting.findUnique({ where: { id: "default" }, select: { workerCategoriesJson: true } }),
    ]);
    finalCode = computeNextCodeForPrefix(
      existing.map((x) => x.code),
      resolveWorkerPrefixFromConfig(d.empType, settings?.workerCategoriesJson)
    );
  }

  try {
    const worker = await prisma.worker.create({
      data: {
        id,
        code: finalCode,
        firstName: d.firstName.trim(),
        lastName: d.lastName.trim(),
        fullName,
        role: d.role.trim(),
        empType: d.empType,
        unitId: d.unitId,
        phone: d.phone?.trim() || "",
        nationalId: d.nationalId?.trim() || "",
        birthDate: d.birthDate?.trim() || "",
        bankName: d.bankName?.trim() || "",
        iban: d.iban?.trim() || "",
        baseSalary24Days: d.baseSalary24Days !== undefined ? d.baseSalary24Days : null,
        startDate: d.startDate?.trim() || "",
        status: "active",
      },
    });
    await prisma.workerAssignmentHistory.create({
      data: {
        workerId: worker.id,
        unitId: worker.unitId,
        fromDate: worker.startDate || "امروز",
        toDate: "امروز",
        note: `${worker.empType} — ${worker.role}`,
        kind: "current",
      },
    });
    await prisma.auditLog.create({
      data: {
        type: "worker",
        actor: user.fullName,
        detail: `افزودن نیروی جدید: ${fullName} (کد ${worker.code}، نوع ${worker.empType}).`,
      },
    });
    return NextResponse.json({ ok: true, worker });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json({ error: "کد پرسنلی تکراری است." }, { status: 409 });
    }
    return NextResponse.json({ error: "خطا در ثبت نیروی جدید (واحد انتخاب‌شده را بررسی کنید)." }, { status: 400 });
  }
}
