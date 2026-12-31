import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const patchSchema = z.object({
  projectName: z.string().min(1).optional(),
  companyName: z.string().min(1).optional(),
  subdomainLabel: z.string().min(1).optional(),
  standardShiftHours: z.number().min(1).max(24).optional(),
  lockHours: z.number().min(1).max(720).optional(),
  activeMonthKey: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  transferPolicy: z.enum(["free_notify", "require_approval"]).optional(),
  logoDataUrl: z.string().max(1_200_000).optional(),
  appIconDataUrl: z.string().max(1_200_000).optional(),
  appIcon192DataUrl: z.string().max(600_000).optional(),
  maxLeaveDays: z.number().min(1).max(60).optional(),
  monthlyLeaveQuota: z.number().min(0.5).max(31).optional(),
  travelDaysEnabled: z.boolean().optional(),
  travelDaysPosition: z.enum(["START", "END"]).optional(),
  leavePolicyMode: z.enum(["FIXED", "ROTATIONAL"]).optional(),
  firstHalfWorkDays: z.number().int().min(1).max(31).optional(),
  firstHalfLeaveDays: z.number().min(0).max(31).optional(),
  secondHalfWorkDays: z.number().int().min(1).max(30).optional(),
  secondHalfLeaveDays: z.number().min(0).max(30).optional(),
  esfandNonLeapMode: z.enum(["DEDUCT_WORK", "DEDUCT_LEAVE"]).optional(),
  machineryMonthBasis: z.enum(["ACTUAL_DAYS", "FIXED_30"]).optional(),
  maxAbsentDays: z.number().min(1).max(60).optional(),
  maxDailyOt: z.number().min(1).max(16).optional(),
  maxMonthlyOt: z.number().min(1).max(300).optional(),
  maxBreakdownDays: z.number().min(1).max(60).optional(),
  maxStandbyDays: z.number().min(1).max(60).optional(),
  sigPreparer: z.string().min(1).max(120).optional(),
  sigReviewer: z.string().min(1).max(120).optional(),
  sigApprover: z.string().min(1).max(120).optional(),
  payrollFormulaMode: z.enum(["base24", "month_days"]).optional(),
  includeOvertimePay: z.boolean().optional(),
  overtimeCoeff: z.number().min(0.5).max(4).optional(),
  defaultUnlockMinutes: z.number().int().min(15).max(10080).optional(),
  pantryDinnerEnabled: z.boolean().optional(),
  pantryBreakfastEnabled: z.boolean().optional(),
  pantryReminderEnabled: z.boolean().optional(),
  supervisorWorkerHistoryEnabled: z.boolean().optional(),
  workerCategoriesJson: z.string().max(10_000).optional(),
  machineCategoriesJson: z.string().max(10_000).optional(),
});

function writeCustomPngIcon(dim: "192" | "512", dataUrl: string) {
  const iconsDir = path.join(process.cwd(), "public", "icons");
  const filePath = path.join(iconsDir, `custom-${dim}.png`);
  if (!dataUrl) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return;
  }
  const m = /^data:image\/png;base64,(.+)$/.exec(dataUrl);
  if (!m) return;
  fs.mkdirSync(iconsDir, { recursive: true });
  fs.writeFileSync(filePath, Buffer.from(m[1], "base64"));
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "تنظیمات ارسالی نامعتبر است." }, { status: 400 });

  const { appIcon192DataUrl, ...dbData } = parsed.data;
  if (parsed.data.appIconDataUrl !== undefined) {
    writeCustomPngIcon("512", parsed.data.appIconDataUrl);
    if (!parsed.data.appIconDataUrl) writeCustomPngIcon("192", "");
  }
  if (appIcon192DataUrl !== undefined) {
    writeCustomPngIcon("192", appIcon192DataUrl);
  }

  const updated = await prisma.systemSetting.upsert({
    where: { id: "default" },
    update: dbData,
    create: { id: "default", ...dbData },
  });
  await prisma.auditLog.create({
    data: { type: "settings", actor: user.fullName, detail: "به‌روزرسانی تنظیمات سامانه." },
  });
  return NextResponse.json({ ok: true, settings: updated });
}
