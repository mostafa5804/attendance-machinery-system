import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { todayJalaliStr } from "@/lib/jalali";
import {
  calculateLeaveDetails,
  computeCalendarRange,
  generateNextLeaveFormNumber,
  type LeaveTypeCode,
} from "@/lib/leave-fm06";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  workerId: z.string().min(1, "انتخاب پرسنل الزامی است"),
  fromDate: z.string().min(8, "تاریخ شروع الزامی است"),
  requestedDays: z.number().int().min(1, "تعداد روز مرخصی باید حداقل ۱ روز باشد").max(62),
  supervisorApprovedDays: z.number().int().min(1).max(62).optional(),
  requestedTravelDays: z.number().int().min(0).max(15).optional().default(0),
  supervisorApprovedTravelDays: z.number().int().min(0).max(15).optional(),
  leaveType: z.enum(["ENTITLEMENT", "UNPAID", "WITH_REASON"]).default("ENTITLEMENT"),
  reason: z.string().max(400).optional().default(""),
  substituteName: z.string().max(120).optional().default(""),
  supervisorDecision: z.enum(["APPROVED", "REJECTED"]).optional().default("APPROVED"),
  supervisorNote: z.string().max(400).optional().default(""),
});

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER", "ADMIN_HR"]);
  if (error || !user) return error!;

  const statusFilter = (req.nextUrl.searchParams.get("status") || "").trim();
  const unitFilter = (req.nextUrl.searchParams.get("unitId") || "").trim();

  const where: Record<string, unknown> = {};
  if (user.role === "SUPERVISOR") {
    if (!user.unitId) return NextResponse.json({ requests: [] });
    where.unitId = user.unitId;
  } else if (unitFilter) {
    where.unitId = unitFilter;
  }
  if (statusFilter && statusFilter !== "ALL") {
    where.status = statusFilter;
  }

  const requests = await prisma.leaveRequest.findMany({
    where,
    include: {
      worker: { select: { id: true, code: true, fullName: true, role: true, unitId: true } },
      unit: { select: { id: true, code: true, name: true, supervisorName: true } },
    },
    orderBy: [{ createdAt: "desc" }],
    take: 200,
  });

  return NextResponse.json({ requests });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "اطلاعات فرم مرخصی نامعتبر است." },
      { status: 400 }
    );
  }
  const d = parsed.data;
  if (d.leaveType === "WITH_REASON" && !d.reason.trim()) {
    return NextResponse.json(
      { error: "برای مرخصی «با ذکر علت»، نوشتن توضیحات/علت الزامی است." },
      { status: 400 }
    );
  }

  const [worker, settings] = await Promise.all([
    prisma.worker.findUnique({
      where: { id: d.workerId },
      include: { unit: { select: { id: true, name: true, supervisorName: true } } },
    }),
    prisma.systemSetting.findUnique({
      where: { id: "default" },
      select: { travelDaysEnabled: true, travelDaysPosition: true },
    }),
  ]);
  if (!worker) {
    return NextResponse.json({ error: "پرسنل انتخاب‌شده یافت نشد." }, { status: 404 });
  }
  if (user.role === "SUPERVISOR" && worker.unitId !== user.unitId) {
    return NextResponse.json(
      { error: "سرپرست واحد فقط مجاز به ثبت مرخصی برای پرسنل واحد خودش است." },
      { status: 403 }
    );
  }

  const travelEnabled = Boolean(settings?.travelDaysEnabled);
  const travelPos = settings?.travelDaysPosition === "END" ? "END" : "START";
  const reqTravel = travelEnabled ? d.requestedTravelDays : 0;
  const supTravel = travelEnabled ? d.supervisorApprovedTravelDays ?? reqTravel : 0;
  const supDays = d.supervisorApprovedDays ?? d.requestedDays;

  let reqCalc;
  let supRange;
  try {
    reqCalc = await calculateLeaveDetails(prisma, {
      workerId: worker.id,
      fromDate: d.fromDate,
      days: d.requestedDays,
      travelDays: reqTravel,
      leaveType: d.leaveType as LeaveTypeCode,
    });
    supRange = computeCalendarRange(reqCalc.fromDate, supDays, supTravel, travelPos);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تاریخ یا تعداد روز نامعتبر است." },
      { status: 400 }
    );
  }

  const today = todayJalaliStr();
  const created = await prisma.$transaction(async (tx) => {
    const formNumber = await generateNextLeaveFormNumber(tx);
    const rec = await tx.leaveRequest.create({
      data: {
        formNumber,
        workerId: worker.id,
        unitId: worker.unitId,
        fromDate: reqCalc.fromDate,
        toDate: reqCalc.toDate,
        returnDate: reqCalc.returnDate,
        requestedDays: d.requestedDays,
        requestedTravelDays: reqTravel,
        durationDays: supDays,
        excludedDaysJson: "[]",
        leaveType: d.leaveType,
        reason: d.reason.trim(),
        requestDate: today,
        hasEntitlement: reqCalc.hasEntitlement,
        monthlyQuotaUsed: reqCalc.monthlyQuota,
        usedBeforeDays: reqCalc.usedBeforeDays,
        remainingBalance: reqCalc.remainingBalance,
        substituteName: d.substituteName.trim(),
        supervisorId: user.role === "SUPERVISOR" ? user.id : null,
        supervisorName: user.role === "SUPERVISOR" ? user.fullName : worker.unit.supervisorName || user.fullName,
        supervisorDecision: d.supervisorDecision,
        supervisorApprovedDays: supDays,
        supervisorApprovedTravelDays: supTravel,
        supervisorToDate: supRange.toDate,
        supervisorReturnDate: supRange.returnDate,
        supervisorNote: d.supervisorNote.trim(),
        supervisorDate: today,
        status: "PENDING_APPROVAL",
        createdById: user.id,
        createdByName: user.fullName,
      },
      include: {
        worker: { select: { id: true, code: true, fullName: true, role: true, unitId: true } },
        unit: { select: { id: true, code: true, name: true, supervisorName: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        type: "attendance",
        actor: user.fullName,
        detail: `ثبت درخواست مرخصی روزانه ${formNumber} برای ${worker.fullName} (${worker.code}) از ${reqCalc.fromDate} به مدت ${d.requestedDays} روز${
          reqTravel > 0 ? ` + ${reqTravel} روز توراهی` : ""
        } (سرپرست واحد: ${supDays} روز${supTravel > 0 ? ` + ${supTravel} توراهی` : ""} — حضور در کارگاه: ${supRange.returnDate}).`,
      },
    });

    const managers = await tx.user.findMany({
      where: { isActive: true, role: { in: ["MANAGER", "SITE_SUPERVISOR"] }, id: { not: user.id } },
      select: { id: true },
    });
    if (managers.length > 0) {
      await tx.userNotification.createMany({
        data: managers.map((m) => ({
          userId: m.id,
          category: "general",
          title: `درخواست مرخصی جدید (${formNumber})`,
          body: `${user.fullName} درخواست مرخصی ${worker.fullName} از ${reqCalc.fromDate} (${d.requestedDays} روز درخواستی / ${supDays} روز سرپرست${
            supTravel > 0 ? ` + ${supTravel} توراهی` : ""
          }) را ثبت کرد.`,
          linkTab: "leaves",
          senderName: user.fullName,
        })),
      });
    }

    return rec;
  });

  return NextResponse.json({ request: created, conflicts: reqCalc.conflicts }, { status: 201 });
}
