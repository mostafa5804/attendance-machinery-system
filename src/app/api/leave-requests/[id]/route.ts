import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { todayJalaliStr } from "@/lib/jalali";
import {
  applyLeaveToAttendance,
  calculateLeaveDetails,
  computeCalendarRange,
  releaseAppliedLeaveAttendance,
  type LeaveTypeCode,
} from "@/lib/leave-fm06";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER", "ADMIN_HR"]);
  if (error || !user) return error!;

  const { id } = await context.params;
  const leave = await prisma.leaveRequest.findUnique({
    where: { id },
    include: {
      worker: { select: { id: true, code: true, fullName: true, role: true, unitId: true } },
      unit: { select: { id: true, code: true, name: true, supervisorName: true } },
    },
  });
  if (!leave) {
    return NextResponse.json({ error: "درخواست مرخصی یافت نشد." }, { status: 404 });
  }
  if (user.role === "SUPERVISOR" && leave.unitId !== user.unitId) {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }
  return NextResponse.json({ request: leave });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const { id } = await context.params;
  const [existing, settings] = await Promise.all([
    prisma.leaveRequest.findUnique({
      where: { id },
      include: {
        worker: { select: { id: true, code: true, fullName: true, role: true, unitId: true } },
        unit: { select: { id: true, code: true, name: true, supervisorName: true } },
      },
    }),
    prisma.systemSetting.findUnique({
      where: { id: "default" },
      select: { travelDaysEnabled: true, travelDaysPosition: true },
    }),
  ]);
  if (!existing) {
    return NextResponse.json({ error: "درخواست مرخصی یافت نشد." }, { status: 404 });
  }

  const isExecutive = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  if (!isExecutive) {
    if (existing.unitId !== user.unitId) {
      return NextResponse.json({ error: "دسترسی فقط به واحد خودتان مجاز است." }, { status: 403 });
    }
    if (existing.status !== "PENDING_APPROVAL") {
      return NextResponse.json(
        { error: "پس از تصویب یا تعیین تکلیف نهایی، سرپرست واحد مجاز به ویرایش نیست (فقط مشاهده و چاپ)." },
        { status: 403 }
      );
    }
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "EDIT");
  const today = todayJalaliStr();

  if (action === "REJECT") {
    if (!isExecutive) {
      return NextResponse.json({ error: "فقط سرپرست کارگاه یا مدیر مجاز به رد درخواست هستند." }, { status: 403 });
    }
    if (existing.status !== "PENDING_APPROVAL") {
      return NextResponse.json({ error: "فقط درخواست‌های در انتظار تایید قابل رد هستند." }, { status: 400 });
    }
    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx.leaveRequest.update({
        where: { id },
        data: {
          status: "REJECTED",
          approverId: user.id,
          approverName: user.fullName,
          approverDecision: "REJECTED",
          approverNote: String(body.approverNote || "").trim(),
          approverDate: today,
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
          detail: `رد درخواست مرخصی ${existing.formNumber} برای ${existing.worker.fullName}.`,
        },
      });
      return rec;
    });
    return NextResponse.json({ request: updated });
  }

  if (action === "CANCEL") {
    if (!isExecutive) {
      return NextResponse.json({ error: "فقط سرپرست کارگاه یا مدیر مجاز به لغو مرخصی هستند." }, { status: 403 });
    }
    const updated = await prisma.$transaction(async (tx) => {
      await releaseAppliedLeaveAttendance(tx, existing);
      const rec = await tx.leaveRequest.update({
        where: { id },
        data: {
          status: "CANCELLED",
          approverId: user.id,
          approverName: user.fullName,
          approverDecision: "CANCELLED",
          approverNote: String(body.approverNote || existing.approverNote || "لغو مرخصی").trim(),
          approverDate: today,
          appliedDateKeysJson: "[]",
          appliedTravelDateKeysJson: "[]",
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
          detail: `لغو حکم مرخصی ${existing.formNumber} برای ${existing.worker.fullName} و آزادسازی روزهای کارکرد و توراهی.`,
        },
      });
      return rec;
    });
    return NextResponse.json({ request: updated });
  }

  if (action === "APPROVE" && !isExecutive) {
    return NextResponse.json({ error: "فقط سرپرست کارگاه یا مدیر مجاز به تصویب مرخصی هستند." }, { status: 403 });
  }

  const travelEnabled = Boolean(settings?.travelDaysEnabled);
  const travelPos = settings?.travelDaysPosition === "END" ? "END" : "START";

  const nextFromDate =
    typeof body.fromDate === "string" && body.fromDate.trim() ? body.fromDate.trim() : existing.fromDate;

  const baseReqDays = existing.requestedDays > 0 ? existing.requestedDays : Math.max(1, Math.round(existing.durationDays));
  const nextRequestedDays =
    body.requestedDays !== undefined && Number(body.requestedDays) >= 1
      ? Math.round(Number(body.requestedDays))
      : baseReqDays;

  const baseSupDays = existing.supervisorApprovedDays ?? baseReqDays;
  const nextSupDays =
    body.supervisorApprovedDays !== undefined && Number(body.supervisorApprovedDays) >= 1
      ? Math.round(Number(body.supervisorApprovedDays))
      : baseSupDays;

  const nextFinalFromDate =
    typeof body.finalFromDate === "string" && body.finalFromDate.trim()
      ? body.finalFromDate.trim()
      : existing.finalFromDate || nextFromDate;

  const nextFinalDays =
    body.finalApprovedDays !== undefined && Number(body.finalApprovedDays) >= 1
      ? Math.round(Number(body.finalApprovedDays))
      : existing.finalApprovedDays ?? nextSupDays;

  const nextReqTravel = travelEnabled
    ? body.requestedTravelDays !== undefined
      ? Math.max(0, Math.min(15, Math.round(Number(body.requestedTravelDays) || 0)))
      : existing.requestedTravelDays || 0
    : existing.requestedTravelDays || 0;

  const nextSupTravel = travelEnabled
    ? body.supervisorApprovedTravelDays !== undefined
      ? Math.max(0, Math.min(15, Math.round(Number(body.supervisorApprovedTravelDays) || 0)))
      : existing.supervisorApprovedTravelDays ?? nextReqTravel
    : existing.supervisorApprovedTravelDays ?? 0;

  const nextFinalTravel = travelEnabled
    ? body.finalApprovedTravelDays !== undefined
      ? Math.max(0, Math.min(15, Math.round(Number(body.finalApprovedTravelDays) || 0)))
      : existing.finalApprovedTravelDays ?? nextSupTravel
    : existing.finalApprovedTravelDays ?? 0;

  const nextLeaveType = (
    body.leaveType === "ENTITLEMENT" || body.leaveType === "UNPAID" || body.leaveType === "WITH_REASON"
      ? body.leaveType
      : existing.leaveType
  ) as LeaveTypeCode;
  const nextReason = body.reason !== undefined ? String(body.reason || "").trim() : existing.reason;
  if (nextLeaveType === "WITH_REASON" && !nextReason) {
    return NextResponse.json({ error: "برای مرخصی با ذکر علت، وارد کردن علت الزامی است." }, { status: 400 });
  }

  const willApplyAttendance = action === "APPROVE" || existing.status === "APPROVED";

  let reqRange;
  let supRange;
  let activeCalc;
  try {
    reqRange = computeCalendarRange(nextFromDate, nextRequestedDays, nextReqTravel, travelPos);
    supRange = computeCalendarRange(nextFromDate, nextSupDays, nextSupTravel, travelPos);
    activeCalc = await calculateLeaveDetails(prisma, {
      workerId: existing.workerId,
      fromDate: willApplyAttendance ? nextFinalFromDate : nextFromDate,
      days: willApplyAttendance ? nextFinalDays : nextSupDays,
      travelDays: willApplyAttendance ? nextFinalTravel : nextSupTravel,
      leaveType: nextLeaveType,
      excludeLeaveRequestId: existing.id,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تاریخ یا تعداد روز نامعتبر است." },
      { status: 400 }
    );
  }

  if (willApplyAttendance && activeCalc.conflicts.length > 0 && !body.confirmConflicts) {
    return NextResponse.json(
      {
        error: `تداخل با کارکرد ثبت‌شده در ${activeCalc.conflicts.length} روز وجود دارد. برای جایگزینی با مرخصی، تایید آگاهانه لازم است.`,
        requiresConfirmation: true,
        conflicts: activeCalc.conflicts,
      },
      { status: 409 }
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    let appliedKeysJson = existing.appliedDateKeysJson;
    let appliedTravelKeysJson = existing.appliedTravelDateKeysJson || "[]";

    if (willApplyAttendance) {
      await releaseAppliedLeaveAttendance(tx, existing);
      const { appliedLeaveKeys, appliedTravelKeys } = await applyLeaveToAttendance(tx, {
        workerId: existing.workerId,
        unitId: existing.unitId,
        formNumber: existing.formNumber,
        leaveType: nextLeaveType,
        effectiveDays: activeCalc.effectiveDays,
        travelDayEntries: activeCalc.travelDayEntries,
        updatedById: user.id,
      });
      appliedKeysJson = JSON.stringify(appliedLeaveKeys);
      appliedTravelKeysJson = JSON.stringify(appliedTravelKeys);
    }

    const rec = await tx.leaveRequest.update({
      where: { id },
      data: {
        fromDate: reqRange.fromDate,
        toDate: reqRange.toDate,
        returnDate: reqRange.returnDate,
        requestedDays: nextRequestedDays,
        requestedTravelDays: nextReqTravel,
        supervisorApprovedDays: nextSupDays,
        supervisorApprovedTravelDays: nextSupTravel,
        supervisorToDate: supRange.toDate,
        supervisorReturnDate: supRange.returnDate,
        durationDays: willApplyAttendance ? nextFinalDays : nextSupDays,
        excludedDaysJson: "[]",
        leaveType: nextLeaveType,
        reason: nextReason,
        hasEntitlement: activeCalc.hasEntitlement,
        monthlyQuotaUsed: activeCalc.monthlyQuota,
        usedBeforeDays: activeCalc.usedBeforeDays,
        remainingBalance: activeCalc.remainingBalance,
        substituteName:
          body.substituteName !== undefined ? String(body.substituteName || "").trim() : existing.substituteName,
        supervisorDecision:
          body.supervisorDecision === "APPROVED" || body.supervisorDecision === "REJECTED"
            ? body.supervisorDecision
            : existing.supervisorDecision,
        supervisorNote:
          body.supervisorNote !== undefined ? String(body.supervisorNote || "").trim() : existing.supervisorNote,
        ...(willApplyAttendance
          ? {
              finalApprovedDays: nextFinalDays,
              finalApprovedTravelDays: nextFinalTravel,
              finalFromDate: activeCalc.fromDate,
              finalToDate: activeCalc.toDate,
              finalReturnDate: activeCalc.returnDate,
            }
          : {}),
        ...(action === "APPROVE"
          ? {
              status: "APPROVED",
              approverId: user.id,
              approverName: user.fullName,
              approverDecision: "APPROVED",
              approverNote:
                body.approverNote !== undefined ? String(body.approverNote || "").trim() : existing.approverNote,
              approverDate: today,
              appliedDateKeysJson: appliedKeysJson,
              appliedTravelDateKeysJson: appliedTravelKeysJson,
            }
          : {
              ...(isExecutive && body.approverNote !== undefined
                ? { approverNote: String(body.approverNote || "").trim() }
                : {}),
              appliedDateKeysJson: appliedKeysJson,
              appliedTravelDateKeysJson: appliedTravelKeysJson,
            }),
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
        detail:
          action === "APPROVE"
            ? `تصویب حکم مرخصی ${existing.formNumber} برای ${existing.worker.fullName}: درخواستی ${nextRequestedDays} روز | سرپرست ${nextSupDays} روز | نهایی ${nextFinalDays} روز${
                nextFinalTravel > 0 ? ` + ${nextFinalTravel} روز توراهی` : ""
              } (${activeCalc.fromDate} تا ${activeCalc.toDate} — حضور در کارگاه: ${activeCalc.returnDate}).`
            : `ویرایش درخواست مرخصی ${existing.formNumber} برای ${existing.worker.fullName}.`,
      },
    });

    return rec;
  });

  return NextResponse.json({ request: updated, conflicts: activeCalc.conflicts });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const { id } = await context.params;
  const existing = await prisma.leaveRequest.findUnique({
    where: { id },
    include: { worker: { select: { fullName: true } } },
  });
  if (!existing) {
    return NextResponse.json({ error: "درخواست مرخصی یافت نشد." }, { status: 404 });
  }

  const isExecutive = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  if (!isExecutive) {
    if (existing.unitId !== user.unitId || existing.status !== "PENDING_APPROVAL") {
      return NextResponse.json(
        { error: "سرپرست واحد فقط پیش از تصویب نهایی مجاز به حذف درخواست واحد خود است." },
        { status: 403 }
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    if (existing.status === "APPROVED") {
      await releaseAppliedLeaveAttendance(tx, existing);
    }
    await tx.leaveRequest.delete({ where: { id } });
    await tx.auditLog.create({
      data: {
        type: "attendance",
        actor: user.fullName,
        detail: `حذف درخواست مرخصی ${existing.formNumber} (${existing.worker.fullName}).`,
      },
    });
  });

  return NextResponse.json({ ok: true });
}
