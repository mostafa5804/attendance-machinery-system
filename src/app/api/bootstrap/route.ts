import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { computeAllAlerts, computeFourLiveDays, getSlotAnchorMsFromDateKey } from "@/lib/domain";
import { sanitizeMachineForRole, sanitizeWorkerForRole } from "@/lib/privacy";
import {
  formatJalaliFullFromParts,
  formatJalaliShortFromParts,
  g2j,
  getDaysInJalaliMonth,
  monthKeyFrom,
  parseMonthKey,
} from "@/lib/jalali";

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;

  const requestedMonth = req.nextUrl.searchParams.get("viewMonth") || "";
  const isSup = user.role === "SUPERVISOR";
  const isSiteSup = user.role === "SITE_SUPERVISOR";
  const isDualHr = (isSup || isSiteSup) && Boolean(user.hasHrAccess);
  const isHr = user.role === "ADMIN_HR";
  const isMgr = user.role === "MANAGER";
  const isFullAccess = isMgr || isSiteSup;
  const isPurePantry = user.role === "PANTRY";
  const hasHr = isFullAccess || isHr || isDualHr;

  let settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  if (!settings) {
    settings = await prisma.systemSetting.create({ data: { id: "default" } });
  }

  const viewMonthKey = /^\d{4}-\d{2}$/.test(requestedMonth)
    ? requestedMonth
    : settings.activeMonthKey;

  const baseLiveDays = computeFourLiveDays();

  // STRICT ZERO-PII SHORT-CIRCUIT FOR PURE PANTRY USERS
  if (isPurePantry) {
    const [units, monthStates, customHolidays, pantryNotifs] = await Promise.all([
      prisma.unit.findMany({
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          code: true,
          name: true,
          supervisorName: true,
          status: true,
          sortOrder: true,
        },
      }),
      prisma.monthState.findMany({ orderBy: { monthKey: "asc" } }),
      prisma.customHoliday.findMany({ orderBy: [{ monthKey: "asc" }, { jDay: "asc" }] }),
      prisma.userNotification.findMany({
        where: { userId: user.id, dismissedAt: null },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
    ]);
    return NextResponse.json({
      user,
      settings: {
        projectName: settings.projectName,
        companyName: settings.companyName,
        subdomainLabel: settings.subdomainLabel,
        standardShiftHours: settings.standardShiftHours,
        lockHours: settings.lockHours,
        activeMonthKey: settings.activeMonthKey,
        transferPolicy: settings.transferPolicy,
        logoDataUrl: settings.logoDataUrl,
        appIconDataUrl: settings.appIconDataUrl,
        maxLeaveDays: settings.maxLeaveDays,
        monthlyLeaveQuota: settings.monthlyLeaveQuota,
        travelDaysEnabled: settings.travelDaysEnabled,
        travelDaysPosition: settings.travelDaysPosition,
        leavePolicyMode: settings.leavePolicyMode,
        firstHalfWorkDays: settings.firstHalfWorkDays,
        firstHalfLeaveDays: settings.firstHalfLeaveDays,
        secondHalfWorkDays: settings.secondHalfWorkDays,
        secondHalfLeaveDays: settings.secondHalfLeaveDays,
        esfandNonLeapMode: settings.esfandNonLeapMode,
        machineryMonthBasis: settings.machineryMonthBasis,
        maxAbsentDays: settings.maxAbsentDays,
        maxDailyOt: settings.maxDailyOt,
        maxMonthlyOt: settings.maxMonthlyOt,
        maxBreakdownDays: settings.maxBreakdownDays,
        maxStandbyDays: settings.maxStandbyDays,
        sigPreparer: settings.sigPreparer,
        sigReviewer: settings.sigReviewer,
        sigApprover: settings.sigApprover,
        payrollFormulaMode: settings.payrollFormulaMode,
        includeOvertimePay: settings.includeOvertimePay,
        overtimeCoeff: settings.overtimeCoeff,
        defaultUnlockMinutes: settings.defaultUnlockMinutes,
        pantryDinnerEnabled: settings.pantryDinnerEnabled,
        pantryBreakfastEnabled: settings.pantryBreakfastEnabled,
        pantryReminderEnabled: settings.pantryReminderEnabled,
        supervisorWorkerHistoryEnabled: settings.supervisorWorkerHistoryEnabled,
        workerCategoriesJson: settings.workerCategoriesJson,
        machineCategoriesJson: settings.machineCategoriesJson,
      },
      viewMonthKey,
      currentMonthDay: 1,
      liveDays: baseLiveDays,
      units,
      workers: [],
      allWorkersLite: [],
      machines: [],
      allMachinesLite: [],
      attendance: [],
      machineLogs: [],
      machineMonthlyMeta: [],
      monthStates: monthStates.map((m) => ({
        monthKey: m.monthKey,
        jYear: m.jYear,
        jMonth: m.jMonth,
        daysInMonth: m.daysInMonth,
        isLocked: m.isLocked,
        lockedBy: m.lockedBy,
        lockedAt: m.lockedAt ? m.lockedAt.toISOString() : null,
        lockReason: m.lockReason,
      })),
      submissions: [],
      unlocks: [],
      unlockRequests: [],
      workerMonthlyPayrolls: [],
      workerRateHistory: [],
      machineRateHistory: [],
      guests: [],
      transfers: [],
      bundles: [],
      customHolidays: customHolidays.map((h) => ({ monthKey: h.monthKey, jDay: h.jDay, title: h.title })),
      alerts: [],
      auditLogs: [],
      mismatches: [],
      notifications: pantryNotifs.map((n) => ({
        id: n.id,
        category: n.category,
        title: n.title,
        body: n.body,
        linkTab: n.linkTab,
        senderName: n.senderName,
        isRead: n.isRead,
        readAt: n.readAt ? n.readAt.toISOString() : null,
        createdAt: n.createdAt.toISOString(),
      })),
      unreadNotificationsCount: pantryNotifs.filter((n) => !n.isRead).length,
      attendanceComments: [],
      meta: {
        workersCount: 0,
        workerTypeCounts: {},
        activeWorkersCount: 0,
        exitedWorkersCount: 0,
        machinesCount: 0,
        rentedMachinesCount: 0,
        companyMachinesCount: 0,
        lightMachinesCount: 0,
        heavyMachinesCount: 0,
        monthsCount: monthStates.length,
      },
    });
  }
  const baseDateKeySet = new Set(baseLiveDays.map((d) => d.key));
  const supUnitId = user.unitId || "";
  const nowMs = Date.now();

  // Fetch active (non-expired!) unlocks so timed windows surface on Supervisor's date bar
  const rawUnlocks = await prisma.slotUnlock.findMany(
    isSup ? { where: { unitId: supUnitId } } : undefined
  );
  const activeUnlocks = rawUnlocks.filter(
    (u) => !u.expiresAt || u.expiresAt.getTime() > nowMs
  );

  const extraLiveDays = activeUnlocks
    .filter((u) => !baseDateKeySet.has(u.dateKey) && /^\d{4}-\d{2}-\d{2}$/.test(u.dateKey))
    .reduce<typeof baseLiveDays>((acc, u) => {
      if (acc.some((x) => x.key === u.dateKey)) return acc;
      const [gy, gm, gd] = u.dateKey.split("-").map(Number);
      const [jy, jm, jd] = g2j(gy, gm, gd);
      acc.push({
        key: u.dateKey,
        label: "بازگشایی‌شده",
        shortJalali: formatJalaliShortFromParts(jm, jd),
        fullJalali: formatJalaliFullFromParts(jy, jm, jd),
        jYear: jy,
        jMonth: jm,
        jDay: jd,
        monthKey: monthKeyFrom(jy, jm),
        anchorMs: getSlotAnchorMsFromDateKey(u.dateKey),
        isUnlockedExtra: true,
      });
      return acc;
    }, [])
    .sort((a, b) => (a.key < b.key ? 1 : -1));

  const liveDays = [...baseLiveDays, ...extraLiveDays];
  const liveDateKeys = liveDays.map((d) => d.key);

  const [
    units,
    allWorkers,
    allMachines,
    machineMonthlyMeta,
    monthStates,
    customHolidays,
    followUpsRaw,
    submissions,
    guests,
    transfersRaw,
    bundlesRaw,
    unlockRequestsRaw,
    workerMonthlyPayrollsRaw,
    workerRateHistoryRaw,
    machineRateHistoryRaw,
    auditLogsRaw,
    mismatches,
    usersRaw,
    notificationsRaw,
    attendanceCommentsRaw,
  ] = await Promise.all([
    prisma.unit.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.worker.findMany({ orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    // ADMIN_HR MUST NEVER RECEIVE MACHINERY DATA
    isHr
      ? Promise.resolve([])
      : prisma.machine.findMany({ orderBy: [{ ownershipType: "asc" }, { code: "asc" }] }),
    // MANAGER and SITE_SUPERVISOR (100% access) receive monthly machinery financial metadata
    isFullAccess
      ? prisma.machineMonthlyMeta.findMany({ where: { monthKey: viewMonthKey } })
      : Promise.resolve([]),
    prisma.monthState.findMany({ orderBy: { monthKey: "asc" } }),
    prisma.customHoliday.findMany({ orderBy: [{ monthKey: "asc" }, { jDay: "asc" }] }),
    prisma.alertFollowUp.findMany(),
    prisma.dailySubmission.findMany({ where: { dateKey: { in: liveDateKeys } } }),
    prisma.guestAssignment.findMany({ where: { dateKey: { in: liveDateKeys } } }),
    prisma.transferRequest.findMany({ orderBy: { createdAt: "desc" }, take: 150 }),
    prisma.crewBundle.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.unlockRequest.findMany({
      where: isFullAccess
        ? undefined
        : isDualHr
        ? { OR: [{ unitId: supUnitId }, { scope: "attendance" }] }
        : isHr
        ? { scope: "attendance" }
        : { unitId: supUnitId },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    // Regular SUPERVISOR MUST NEVER RECEIVE PAYROLL DATA (Dual HR Supervisor / SITE_SUPERVISOR / MANAGER receive it)
    hasHr
      ? prisma.workerMonthlyPayroll.findMany({ where: { monthKey: viewMonthKey } })
      : Promise.resolve([]),
    hasHr
      ? prisma.workerRateHistory.findMany({ orderBy: [{ effectiveFromMonth: "desc" }, { effectiveFromDate: "desc" }] })
      : Promise.resolve([]),
    isFullAccess
      ? prisma.machineRateHistory.findMany({ orderBy: [{ effectiveFromMonth: "desc" }, { effectiveFromDate: "desc" }] })
      : Promise.resolve([]),
    isFullAccess
      ? prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 80 })
      : Promise.resolve([]),
    isFullAccess
      ? prisma.importMismatchReport.findMany({ orderBy: { sourceFile: "asc" } })
      : Promise.resolve([]),
    isFullAccess
      ? prisma.user.findMany({
          orderBy: [{ role: "asc" }, { username: "asc" }],
          select: {
            id: true,
            username: true,
            fullName: true,
            role: true,
            unitId: true,
            workerId: true,
            hasHrAccess: true,
            hasPantryAccess: true,
            isActive: true,
            mustChangePassword: true,
            unit: { select: { id: true, code: true, name: true, supervisorName: true, status: true } },
          },
        })
      : Promise.resolve(undefined),
    prisma.userNotification.findMany({
      where: { userId: user.id, dismissedAt: null },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    prisma.attendanceComment.findMany({
      where: { monthKey: viewMonthKey },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
  ]);

  const guestWorkerIdsForSup = new Set(
    isSup ? guests.filter((g) => g.kind === "worker" && g.toUnitId === supUnitId).map((g) => g.itemId) : []
  );
  const guestMachineIdsForSup = new Set(
    isSup ? guests.filter((g) => g.kind === "machine" && g.toUnitId === supUnitId).map((g) => g.itemId) : []
  );

  const scopedWorkersRaw = isSup && !isDualHr
    ? allWorkers.filter((w) => w.unitId === supUnitId || guestWorkerIdsForSup.has(w.id))
    : allWorkers;
  const scopedMachinesRaw = isHr
    ? []
    : isSup
    ? allMachines.filter((m) => m.unitId === supUnitId || guestMachineIdsForSup.has(m.id))
    : allMachines;

  // Enforce strict server-side PII & financial sanitization!
  const scopedWorkers = scopedWorkersRaw.map((w) =>
    sanitizeWorkerForRole(w, hasHr ? "ADMIN_HR" : user.role)
  );
  const scopedMachines = scopedMachinesRaw.map((m) => sanitizeMachineForRole(m, user.role));

  const scopedWorkerIds = scopedWorkers.map((w) => w.id);
  const scopedMachineIds = scopedMachines.map((m) => m.id);

  const [attendance, machineLogs] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where: {
        OR: [{ monthKey: viewMonthKey }, { dateKey: { in: liveDateKeys } }],
        ...(isSup && !isDualHr ? { workerId: { in: scopedWorkerIds } } : {}),
      },
      select: {
        workerId: true,
        monthKey: true,
        jDay: true,
        dateKey: true,
        status: true,
        baseHours: true,
        overtime: true,
        totalHours: true,
        note: true,
      },
    }),
    isHr
      ? Promise.resolve([])
      : prisma.machineLog.findMany({
          where: {
            OR: [{ monthKey: viewMonthKey }, { dateKey: { in: liveDateKeys } }],
            ...(isSup ? { machineId: { in: scopedMachineIds } } : {}),
          },
          select: {
            machineId: true,
            monthKey: true,
            jDay: true,
            dateKey: true,
            status: true,
            hours: true,
            stopNoWork: true,
            stopUnavailable: true,
            stopRepair: true,
            stopWeather: true,
            note: true,
          },
        }),
  ]);

  const { jy, jm } = parseMonthKey(viewMonthKey);
  const daysInView = getDaysInJalaliMonth(jy, jm);
  let maxDayInData = 0;
  for (const r of attendance) {
    if (r.monthKey === viewMonthKey && r.jDay > maxDayInData) maxDayInData = r.jDay;
  }
  const currentMonthDay =
    viewMonthKey === settings.activeMonthKey
      ? Math.max(maxDayInData, 1)
      : Math.min(daysInView, maxDayInData || daysInView);

  const followUps = new Map(followUpsRaw.map((f) => [f.alertId, { status: f.status, note: f.note }]));
  const viewedMonthState = monthStates.find((m) => m.monthKey === viewMonthKey);
  const monthLocked = Boolean(viewedMonthState?.isLocked);

  const settingsDTO = {
    projectName: settings.projectName,
    companyName: settings.companyName,
    subdomainLabel: settings.subdomainLabel,
    standardShiftHours: settings.standardShiftHours,
    lockHours: settings.lockHours,
    activeMonthKey: settings.activeMonthKey,
    transferPolicy: settings.transferPolicy,
    logoDataUrl: settings.logoDataUrl,
    appIconDataUrl: settings.appIconDataUrl,
    maxLeaveDays: settings.maxLeaveDays,
    monthlyLeaveQuota: settings.monthlyLeaveQuota,
    travelDaysEnabled: settings.travelDaysEnabled,
    travelDaysPosition: settings.travelDaysPosition,
    leavePolicyMode: settings.leavePolicyMode,
    firstHalfWorkDays: settings.firstHalfWorkDays,
    firstHalfLeaveDays: settings.firstHalfLeaveDays,
    secondHalfWorkDays: settings.secondHalfWorkDays,
    secondHalfLeaveDays: settings.secondHalfLeaveDays,
    esfandNonLeapMode: settings.esfandNonLeapMode,
    machineryMonthBasis: settings.machineryMonthBasis,
    maxAbsentDays: settings.maxAbsentDays,
    maxDailyOt: settings.maxDailyOt,
    maxMonthlyOt: settings.maxMonthlyOt,
    maxBreakdownDays: settings.maxBreakdownDays,
    maxStandbyDays: settings.maxStandbyDays,
    sigPreparer: settings.sigPreparer,
    sigReviewer: settings.sigReviewer,
    sigApprover: settings.sigApprover,
    payrollFormulaMode: settings.payrollFormulaMode,
    includeOvertimePay: settings.includeOvertimePay,
    overtimeCoeff: settings.overtimeCoeff,
    defaultUnlockMinutes: settings.defaultUnlockMinutes,
    pantryDinnerEnabled: settings.pantryDinnerEnabled,
    pantryBreakfastEnabled: settings.pantryBreakfastEnabled,
    pantryReminderEnabled: settings.pantryReminderEnabled,
    supervisorWorkerHistoryEnabled: settings.supervisorWorkerHistoryEnabled,
    workerCategoriesJson: settings.workerCategoriesJson,
    machineCategoriesJson: settings.machineCategoriesJson,
  };

  const subsDTO = submissions.map((s) => ({
    unitId: s.unitId,
    dateKey: s.dateKey,
    submittedBy: s.submittedBy,
    submittedAt: s.submittedAt.toISOString(),
  }));
  const unlocksDTO = activeUnlocks
    .filter((u) => liveDateKeys.includes(u.dateKey))
    .map((u) => ({
      unitId: u.unitId,
      dateKey: u.dateKey,
      reason: u.reason,
      unlockedBy: u.unlockedBy,
      unlockedAt: u.unlockedAt.toISOString(),
      expiresAt: u.expiresAt ? u.expiresAt.toISOString() : null,
    }));

  const allAlerts = computeAllAlerts({
    workers: scopedWorkers,
    machines: scopedMachines,
    units,
    attendance,
    machineLogs,
    submissions: subsDTO,
    unlocks: unlocksDTO,
    liveDays,
    viewMonthKey,
    currentMonthDay,
    settings: settingsDTO,
    customHolidays,
    followUps,
    monthLocked,
  });

  const roleAlerts = allAlerts.filter((a) => {
    const isMachAlert =
      a.id.startsWith("brk_") ||
      a.id.startsWith("std_") ||
      a.title.includes("ماشین") ||
      a.title.includes("دستگاه");
    if (isHr && isMachAlert) return false;
    if (isDualHr) {
      if (a.roles.includes("ADMIN_HR") && !isMachAlert) return true;
      if (a.roles.includes("SUPERVISOR") && (!a.unitId || a.unitId === supUnitId)) return true;
      return false;
    }
    if (isSiteSup) {
      return true;
    }
    if (!a.roles.includes(user.role as "SUPERVISOR" | "MANAGER" | "ADMIN_HR")) return false;
    if (isSup && a.unitId && a.unitId !== supUnitId) return false;
    return true;
  });

  const workerTypeCounts: Record<string, number> = {};
  let activeWorkersCount = 0;
  let exitedWorkersCount = 0;
  for (const w of allWorkers) {
    workerTypeCounts[w.empType] = (workerTypeCounts[w.empType] || 0) + 1;
    if (w.status === "inactive") exitedWorkersCount++;
    else activeWorkersCount++;
  }
  const rentedMachinesCount = isHr ? 0 : allMachines.filter((m) => m.ownershipType === "RENTED").length;
  const companyMachinesCount = isHr ? 0 : allMachines.filter((m) => m.ownershipType === "COMPANY").length;
  const lightMachinesCount = isHr ? 0 : allMachines.filter((m) => m.category === "LIGHT").length;
  const heavyMachinesCount = isHr ? 0 : allMachines.filter((m) => m.category === "HEAVY").length;

  const transfersDTO = transfersRaw
    .filter((t) => {
      if (isHr && t.kind !== "worker") return false;
      if (isSup && t.fromUnitId !== supUnitId && t.toUnitId !== supUnitId) return false;
      return true;
    })
    .map((t) => ({
      id: t.id,
      kind: t.kind,
      itemIds: JSON.parse(t.itemIdsJson || "[]") as string[],
      fromUnitId: t.fromUnitId,
      toUnitId: t.toUnitId,
      mode: t.mode,
      startDate: t.startDate,
      endDate: t.endDate,
      reason: t.reason,
      status: t.status,
      requestedBy: t.requestedBy,
      requestedByUnitId: t.requestedByUnitId,
      createdAt: t.createdAt.toISOString(),
    }));

  const bundlesDTO = bundlesRaw
    .filter((b) => (!isSup ? true : b.unitId === supUnitId))
    .map((b) => ({
      id: b.id,
      name: b.name,
      unitId: b.unitId,
      workerIds: JSON.parse(b.workerIdsJson || "[]") as string[],
      machineIds: isHr ? [] : (JSON.parse(b.machineIdsJson || "[]") as string[]),
    }));

  const unlockRequestsDTO = unlockRequestsRaw.map((r) => ({
    id: r.id,
    unitId: r.unitId,
    dateKey: r.dateKey,
    monthKey: r.monthKey,
    jDay: r.jDay,
    scope: r.scope,
    targetAudience: r.targetAudience,
    requestMode: r.requestMode,
    requestedMinutes: r.requestedMinutes,
    reason: r.reason,
    proposed: (() => {
      try {
        return JSON.parse(r.proposedJson || "[]");
      } catch {
        return [];
      }
    })(),
    status: r.status,
    requestedById: r.requestedById,
    requestedByName: r.requestedByName,
    reviewedByName: r.reviewedByName,
    reviewNote: r.reviewNote,
    grantedMinutes: r.grantedMinutes,
    expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
  }));

    const pendingLeaveCount = await prisma.leaveRequest.count({
    where: user.role === "SUPERVISOR" && user.unitId
      ? { status: "PENDING_APPROVAL", unitId: user.unitId }
      : { status: "PENDING_APPROVAL" },
  });

  return NextResponse.json({
    pendingLeaveCount,
    user,
    settings: settingsDTO,
    viewMonthKey,
    currentMonthDay,
    liveDays,
    units,
    workers: scopedWorkers,
    allWorkersLite: allWorkers.map((w) => ({
      id: w.id,
      code: w.code,
      fullName: w.fullName,
      role: w.role,
      empType: w.empType,
      unitId: w.unitId,
      status: w.status,
    })),
    machines: scopedMachines,
    allMachinesLite: isHr
      ? []
      : allMachines.map((m) => ({
          id: m.id,
          code: m.code,
          type: m.type,
          ownershipType: m.ownershipType,
          category: m.category,
          ownerName: m.ownerName,
          unitId: m.unitId,
          status: m.status,
        })),
    attendance,
    machineLogs,
    machineMonthlyMeta: machineMonthlyMeta.map((mm) => ({
      machineId: mm.machineId,
      monthKey: mm.monthKey,
      unitRate: mm.unitRate,
      deduction: mm.deduction,
      note: mm.note,
    })),
    monthStates: monthStates.map((m) => ({
      monthKey: m.monthKey,
      jYear: m.jYear,
      jMonth: m.jMonth,
      daysInMonth: m.daysInMonth,
      isLocked: m.isLocked,
      lockedBy: m.lockedBy,
      lockedAt: m.lockedAt ? m.lockedAt.toISOString() : null,
      lockReason: m.lockReason,
    })),
    submissions: subsDTO,
    unlocks: unlocksDTO,
    unlockRequests: unlockRequestsDTO,
    workerMonthlyPayrolls: workerMonthlyPayrollsRaw.map((p) => ({
      workerId: p.workerId,
      monthKey: p.monthKey,
      entitledLeave: p.entitledLeave,
      sickLeave: p.sickLeave,
      insuranceDeduction: p.insuranceDeduction,
      supplementaryInsurance: p.supplementaryInsurance,
      advanceDeduction: p.advanceDeduction,
      miscDeduction: p.miscDeduction,
      deductionItemsJson: p.deductionItemsJson,
      bonus: p.bonus,
      note: p.note,
    })),
    workerRateHistory: workerRateHistoryRaw.map((r) => ({
      id: r.id,
      workerId: r.workerId,
      effectiveFromDate: r.effectiveFromDate,
      effectiveFromMonth: r.effectiveFromMonth,
      baseSalary24Days: r.baseSalary24Days,
      reason: r.reason,
      createdBy: r.createdBy,
      createdAt: r.createdAt.toISOString(),
    })),
    machineRateHistory: machineRateHistoryRaw.map((r) => ({
      id: r.id,
      machineId: r.machineId,
      effectiveFromDate: r.effectiveFromDate,
      effectiveFromMonth: r.effectiveFromMonth,
      unitRate: r.unitRate,
      reason: r.reason,
      createdBy: r.createdBy,
      createdAt: r.createdAt.toISOString(),
    })),
    guests: guests
      .filter((g) => !(isHr && g.kind === "machine"))
      .map((g) => ({
        id: g.id,
        dateKey: g.dateKey,
        kind: g.kind,
        itemId: g.itemId,
        fromUnitId: g.fromUnitId,
        toUnitId: g.toUnitId,
        createdBy: g.createdBy,
      })),
    transfers: transfersDTO,
    bundles: bundlesDTO,
    customHolidays: customHolidays.map((h) => ({
      monthKey: h.monthKey,
      jDay: h.jDay,
      title: h.title,
    })),
    alerts: roleAlerts,
    auditLogs: auditLogsRaw.map((l) => ({
      id: l.id,
      type: l.type,
      actor: l.actor,
      detail: l.detail,
      createdAt: l.createdAt.toISOString(),
    })),
    mismatches,
    notifications: notificationsRaw.map((n) => ({
      id: n.id,
      category: n.category,
      title: n.title,
      body: n.body,
      linkTab: n.linkTab,
      senderName: n.senderName,
      isRead: n.isRead,
      readAt: n.readAt ? n.readAt.toISOString() : null,
      createdAt: n.createdAt.toISOString(),
    })),
    unreadNotificationsCount: notificationsRaw.filter((n) => !n.isRead).length,
    attendanceComments: attendanceCommentsRaw
      .filter((c) => !(isSup && !isDualHr) || scopedWorkerIds.includes(c.workerId))
      .map((c) => ({
        id: c.id,
        workerId: c.workerId,
        monthKey: c.monthKey,
        jDay: c.jDay,
        dateKey: c.dateKey,
        authorId: c.authorId,
        authorName: c.authorName,
        authorRole: c.authorRole,
        body: c.body,
        suggestedStatus: c.suggestedStatus,
        suggestedOvertime: c.suggestedOvertime,
        applyStatus: c.applyStatus,
        reviewedBy: c.reviewedBy,
        reviewedAt: c.reviewedAt ? c.reviewedAt.toISOString() : null,
        createdAt: c.createdAt.toISOString(),
      })),
    ...(isFullAccess ? { users: usersRaw } : {}),
    meta: {
      workersCount: allWorkers.length,
      workerTypeCounts,
      activeWorkersCount,
      exitedWorkersCount,
      machinesCount: isHr ? 0 : allMachines.length,
      rentedMachinesCount,
      companyMachinesCount,
      lightMachinesCount,
      heavyMachinesCount,
      monthsCount: monthStates.length,
    },
  });
}
