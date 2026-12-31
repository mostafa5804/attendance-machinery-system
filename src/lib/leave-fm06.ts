import { Prisma, PrismaClient } from "@prisma/client";
import {
  enumerateDateKeys,
  g2j,
  getJalaliMonthDays,
  isJalaliLeapYear,
  JALALI_MONTHS,
  jalaliStrToDateKey,
  monthKeyFrom,
  pad2,
  toAsciiDigits,
  todayJalaliStr,
  toFa,
} from "@/lib/jalali";

export type LeaveTypeCode = "ENTITLEMENT" | "UNPAID" | "WITH_REASON";
export type TravelDaysPosition = "START" | "END";
export type LeavePolicyMode = "FIXED" | "ROTATIONAL";
export type EsfandNonLeapMode = "DEDUCT_WORK" | "DEDUCT_LEAVE";

export interface LeavePolicySettingsLike {
  leavePolicyMode?: string | null;
  monthlyLeaveQuota?: number | null;
  firstHalfWorkDays?: number | null;
  firstHalfLeaveDays?: number | null;
  secondHalfWorkDays?: number | null;
  secondHalfLeaveDays?: number | null;
  esfandNonLeapMode?: string | null;
}

export interface MonthlyLeaveQuotaInfo {
  quota: number;
  workDays: number;
  monthDays: number;
  isLeap: boolean;
  policyMode: LeavePolicyMode;
  label: string;
}

export function resolveMonthlyLeaveQuota(
  jy: number,
  jm: number,
  settings?: LeavePolicySettingsLike | null
): MonthlyLeaveQuotaInfo {
  const monthDays = getJalaliMonthDays(jy, jm);
  const isLeap = isJalaliLeapYear(jy);
  const monthName = JALALI_MONTHS[jm] || String(jm);
  const mode: LeavePolicyMode =
    settings?.leavePolicyMode === "ROTATIONAL" ? "ROTATIONAL" : "FIXED";

  if (mode === "ROTATIONAL") {
    const fhWork = Number(settings?.firstHalfWorkDays ?? 24);
    const fhLeave = Number(settings?.firstHalfLeaveDays ?? 7);
    const shWork = Number(settings?.secondHalfWorkDays ?? 24);
    const shLeave = Number(settings?.secondHalfLeaveDays ?? 6);
    const esfMode: EsfandNonLeapMode =
      settings?.esfandNonLeapMode === "DEDUCT_LEAVE" ? "DEDUCT_LEAVE" : "DEDUCT_WORK";

    if (jm <= 6) {
      return {
        quota: fhLeave,
        workDays: fhWork,
        monthDays,
        isLeap,
        policyMode: mode,
        label: `سهمیه ${monthName} ${toFa(jy)} (نیمه اول): ${toFa(fhLeave)} روز`,
      };
    }
    if (jm <= 11) {
      return {
        quota: shLeave,
        workDays: shWork,
        monthDays,
        isLeap,
        policyMode: mode,
        label: `سهمیه ${monthName} ${toFa(jy)} (نیمه دوم): ${toFa(shLeave)} روز`,
      };
    }
    // Month 12 (Esfand)
    if (isLeap) {
      return {
        quota: shLeave,
        workDays: shWork,
        monthDays,
        isLeap,
        policyMode: mode,
        label: `سهمیه اسفند ${toFa(jy)} (کبیسه ۳۰ روزه — نیمه دوم): ${toFa(shLeave)} روز`,
      };
    }
    if (esfMode === "DEDUCT_LEAVE") {
      const adjQuota = Math.max(0, Number((shLeave - 1).toFixed(2)));
      return {
        quota: adjQuota,
        workDays: shWork,
        monthDays,
        isLeap,
        policyMode: mode,
        label: `سهمیه اسفند ${toFa(jy)} (غیرکبیسه ۲۹ روزه — کسر از مرخصی): ${toFa(adjQuota)} روز`,
      };
    }
    const adjWork = Math.max(0, shWork - 1);
    return {
      quota: shLeave,
      workDays: adjWork,
      monthDays,
      isLeap,
      policyMode: mode,
      label: `سهمیه اسفند ${toFa(jy)} (غیرکبیسه ۲۹ روزه — کسر از کار): ${toFa(shLeave)} روز`,
    };
  }

  const fixedQuota =
    typeof settings?.monthlyLeaveQuota === "number" && settings.monthlyLeaveQuota > 0
      ? settings.monthlyLeaveQuota
      : 2.5;
  return {
    quota: fixedQuota,
    workDays: Math.max(0, Number((monthDays - fixedQuota).toFixed(2))),
    monthDays,
    isLeap,
    policyMode: "FIXED",
    label: `سهمیه ${monthName} ${toFa(jy)} (ثابت ماهانه): ${toFa(fixedQuota)} روز`,
  };
}

export const LEAVE_TYPE_LABELS: Record<LeaveTypeCode, string> = {
  ENTITLEMENT: "استحقاقی",
  UNPAID: "بدون حقوق",
  WITH_REASON: "با ذکر علت",
};

export interface LeaveDayEntry {
  dateKey: string;
  monthKey: string;
  jYear: number;
  jMonth: number;
  jDay: number;
  jalaliDate: string;
}

export interface LeaveConflictEntry {
  dateKey: string;
  jalaliDate: string;
  status: string;
  totalHours: number;
  note: string;
}

export interface LeaveCalculationResult {
  fromDate: string;
  leaveStartDate: string;
  toDate: string;
  travelDays: number;
  travelDaysPosition: TravelDaysPosition;
  travelStartDate: string;
  travelEndDate: string;
  returnDate: string;
  fromDateKey: string;
  leaveStartDateKey: string;
  toDateKey: string;
  returnDateKey: string;
  effectiveDays: LeaveDayEntry[];
  travelDayEntries: LeaveDayEntry[];
  durationDays: number;
  monthKeys: string[];
  primaryMonthKey: string;
  monthlyQuota: number;
  quotaLabel: string;
  quotaWorkDays: number;
  quotaMonthDays: number;
  leavePolicyMode: LeavePolicyMode;
  usedBeforeDays: number;
  hasEntitlement: boolean;
  remainingBalance: number;
  conflicts: LeaveConflictEntry[];
}

type DbLike = PrismaClient | Prisma.TransactionClient;

export function normalizeJalaliInput(raw: string): string {
  const clean = toAsciiDigits(String(raw || "").trim()).replace(/-/g, "/");
  const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(clean);
  if (!m) return "";
  return `${m[1]}/${pad2(Number(m[2]))}/${pad2(Number(m[3]))}`;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const ms = Date.parse(`${dateKey}T12:00:00Z`) + deltaDays * 86_400_000;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function dateKeyToJalaliStr(dateKey: string): string {
  const [gy, gm, gd] = dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  return `${jy}/${pad2(jm)}/${pad2(jd)}`;
}

/**
 * Pure calendar calculation (Fridays & official holidays INCLUDED):
 * - If travelDaysPosition === "START" (and travelDays > 0):
 *     travel range     = [startDate .. startDate + travelDays - 1]
 *     main leave range = [startDate + travelDays .. startDate + travelDays + leaveDays - 1]
 *     returnDate       = startDate + travelDays + leaveDays
 * - If travelDaysPosition === "END":
 *     main leave range = [startDate .. startDate + leaveDays - 1]
 *     travel range     = [startDate + leaveDays .. startDate + leaveDays + travelDays - 1]
 *     returnDate       = startDate + leaveDays + travelDays
 */
export function computeCalendarRange(
  fromDateRaw: string,
  daysRaw: number,
  travelDaysRaw = 0,
  travelDaysPositionRaw: string | null | undefined = "START"
): {
  fromDate: string;
  leaveStartDate: string;
  toDate: string;
  travelDays: number;
  travelDaysPosition: TravelDaysPosition;
  travelStartDate: string;
  travelEndDate: string;
  travelStartDateKey: string;
  travelEndDateKey: string;
  returnDate: string;
  fromDateKey: string;
  leaveStartDateKey: string;
  toDateKey: string;
  returnDateKey: string;
  days: number;
} {
  const fromDate = normalizeJalaliInput(fromDateRaw);
  if (!fromDate) {
    throw new Error("فرمت تاریخ شروع نامعتبر است (مثال: 1405/10/15).");
  }
  const days = Math.round(Number(daysRaw));
  if (!Number.isFinite(days) || days < 1 || days > 62) {
    throw new Error("تعداد روز مرخصی باید عددی بین ۱ تا ۶۲ روز باشد.");
  }
  const travelDays = Math.max(0, Math.min(15, Math.round(Number(travelDaysRaw) || 0)));
  const travelDaysPosition: TravelDaysPosition =
    travelDaysPositionRaw === "END" ? "END" : "START";
  const fromDateKey = jalaliStrToDateKey(fromDate);
  if (!fromDateKey) {
    throw new Error("تاریخ شمسی واردشده نامعتبر است.");
  }

  let leaveStartDateKey: string;
  let toDateKey: string;
  let travelStartDateKey = "";
  let travelEndDateKey = "";
  const returnDateKey = addDaysToDateKey(fromDateKey, days + travelDays);

  if (travelDays > 0 && travelDaysPosition === "START") {
    travelStartDateKey = fromDateKey;
    travelEndDateKey = addDaysToDateKey(fromDateKey, travelDays - 1);
    leaveStartDateKey = addDaysToDateKey(fromDateKey, travelDays);
    toDateKey = addDaysToDateKey(fromDateKey, travelDays + days - 1);
  } else {
    leaveStartDateKey = fromDateKey;
    toDateKey = addDaysToDateKey(fromDateKey, days - 1);
    if (travelDays > 0) {
      travelStartDateKey = addDaysToDateKey(fromDateKey, days);
      travelEndDateKey = addDaysToDateKey(fromDateKey, days + travelDays - 1);
    }
  }

  return {
    fromDate,
    leaveStartDate: dateKeyToJalaliStr(leaveStartDateKey),
    toDate: dateKeyToJalaliStr(toDateKey),
    travelDays,
    travelDaysPosition,
    travelStartDate: travelStartDateKey ? dateKeyToJalaliStr(travelStartDateKey) : "",
    travelEndDate: travelEndDateKey ? dateKeyToJalaliStr(travelEndDateKey) : "",
    travelStartDateKey,
    travelEndDateKey,
    returnDate: dateKeyToJalaliStr(returnDateKey),
    fromDateKey,
    leaveStartDateKey,
    toDateKey,
    returnDateKey,
    days,
  };
}

function buildDayEntries(dateKeys: string[]): LeaveDayEntry[] {
  return dateKeys.map((dk) => {
    const [gy, gm, gd] = dk.split("-").map(Number);
    const [jy, jm, jd] = g2j(gy, gm, gd);
    return {
      dateKey: dk,
      monthKey: monthKeyFrom(jy, jm),
      jYear: jy,
      jMonth: jm,
      jDay: jd,
      jalaliDate: `${jy}/${pad2(jm)}/${pad2(jd)}`,
    };
  });
}

export async function calculateLeaveDetails(
  db: DbLike,
  params: {
    workerId: string;
    fromDate: string;
    days: number;
    travelDays?: number;
    leaveType?: LeaveTypeCode;
    excludeLeaveRequestId?: string;
  }
): Promise<LeaveCalculationResult> {
  const settings = await db.systemSetting.findUnique({ where: { id: "default" } });
  const travelPos: TravelDaysPosition =
    settings?.travelDaysPosition === "END" ? "END" : "START";
  const range = computeCalendarRange(
    params.fromDate,
    params.days,
    params.travelDays || 0,
    travelPos
  );

  // ALL calendar days in main leave range (including Fridays & holidays) are counted as leave!
  const leaveDateKeys = enumerateDateKeys(range.leaveStartDateKey, range.toDateKey);
  const effectiveDays = buildDayEntries(leaveDateKeys);

  const travelDateKeys =
    range.travelDays > 0 && range.travelStartDateKey && range.travelEndDateKey
      ? enumerateDateKeys(range.travelStartDateKey, range.travelEndDateKey)
      : [];
  const travelDayEntries = buildDayEntries(travelDateKeys);

  const monthKeys = Array.from(
    new Set([...effectiveDays.map((d) => d.monthKey), ...travelDayEntries.map((d) => d.monthKey)])
  );
  const primaryMonthKey = effectiveDays[0].monthKey;
  const startParts = range.fromDate.split("/").map(Number);
  const quotaJy = startParts[0] || effectiveDays[0].jYear;
  const quotaJm = startParts[1] || effectiveDays[0].jMonth;
  const quotaInfo = resolveMonthlyLeaveQuota(quotaJy, quotaJm, settings);

  const [existingMonthAtt, existingRangeAtt, existingLeave] = await Promise.all([
    db.attendanceRecord.findMany({
      where: {
        workerId: params.workerId,
        monthKey: primaryMonthKey,
        status: "leave",
      },
      select: { dateKey: true },
    }),
    db.attendanceRecord.findMany({
      where: {
        workerId: params.workerId,
        dateKey: { in: leaveDateKeys },
      },
      select: { dateKey: true, status: true, totalHours: true, note: true },
    }),
    params.excludeLeaveRequestId
      ? db.leaveRequest.findUnique({
          where: { id: params.excludeLeaveRequestId },
          select: { appliedDateKeysJson: true, appliedTravelDateKeysJson: true, formNumber: true },
        })
      : Promise.resolve(null),
  ]);

  const ownAppliedSet = new Set<string>();
  for (const raw of [existingLeave?.appliedDateKeysJson, existingLeave?.appliedTravelDateKeysJson]) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const k of parsed) ownAppliedSet.add(String(k));
      }
    } catch {
      // ignore
    }
  }

  // Travel days do NOT count against entitled leave balance — only durationDays (leave days) do!
  const durationDays = effectiveDays.length;
  const monthlyQuota = quotaInfo.quota;

  const usedBeforeDays = existingMonthAtt.filter((a) => !ownAppliedSet.has(a.dateKey)).length;
  const availableBefore = Math.max(0, Number((monthlyQuota - usedBeforeDays).toFixed(2)));
  const leaveType = params.leaveType || "ENTITLEMENT";

  const hasEntitlement =
    leaveType === "UNPAID"
      ? availableBefore > 0
      : durationDays > 0 && durationDays <= availableBefore;

  const remainingBalance =
    leaveType === "UNPAID"
      ? availableBefore
      : Math.max(0, Number((monthlyQuota - usedBeforeDays - durationDays).toFixed(2)));

  const jalaliByDateKey = new Map(effectiveDays.map((d) => [d.dateKey, d.jalaliDate]));
  const conflicts: LeaveConflictEntry[] = existingRangeAtt
    .filter(
      (rec) =>
        !ownAppliedSet.has(rec.dateKey) &&
        (rec.status === "present" || rec.status === "mission")
    )
    .map((rec) => ({
      dateKey: rec.dateKey,
      jalaliDate: jalaliByDateKey.get(rec.dateKey) || rec.dateKey,
      status: rec.status,
      totalHours: rec.totalHours,
      note: rec.note || "",
    }));

  return {
    fromDate: range.fromDate,
    leaveStartDate: range.leaveStartDate,
    toDate: range.toDate,
    travelDays: range.travelDays,
    travelDaysPosition: range.travelDaysPosition,
    travelStartDate: range.travelStartDate,
    travelEndDate: range.travelEndDate,
    returnDate: range.returnDate,
    fromDateKey: range.fromDateKey,
    leaveStartDateKey: range.leaveStartDateKey,
    toDateKey: range.toDateKey,
    returnDateKey: range.returnDateKey,
    effectiveDays,
    travelDayEntries,
    durationDays,
    monthKeys,
    primaryMonthKey,
    monthlyQuota,
    quotaLabel: quotaInfo.label,
    quotaWorkDays: quotaInfo.workDays,
    quotaMonthDays: quotaInfo.monthDays,
    leavePolicyMode: quotaInfo.policyMode,
    usedBeforeDays,
    hasEntitlement,
    remainingBalance,
    conflicts,
  };
}

export async function generateNextLeaveFormNumber(db: DbLike): Promise<string> {
  const today = todayJalaliStr();
  const jy = toAsciiDigits(today).slice(0, 4) || "1405";
  const prefix = `FM06-${jy}-`;
  const last = await db.leaveRequest.findFirst({
    where: { formNumber: { startsWith: prefix } },
    orderBy: { formNumber: "desc" },
    select: { formNumber: true },
  });
  let seq = 1;
  if (last?.formNumber) {
    const tail = Number(last.formNumber.slice(prefix.length));
    if (Number.isFinite(tail) && tail >= 1) seq = tail + 1;
  }
  return `${prefix}${String(seq).padStart(4, "0")}`;
}

export async function releaseAppliedLeaveAttendance(
  tx: Prisma.TransactionClient,
  leave: {
    workerId: string;
    formNumber: string;
    appliedDateKeysJson: string;
    appliedTravelDateKeysJson?: string;
  }
) {
  let leaveKeys: string[] = [];
  let travelKeys: string[] = [];
  try {
    const p1 = JSON.parse(leave.appliedDateKeysJson || "[]");
    if (Array.isArray(p1)) leaveKeys = p1.map(String);
  } catch {
    leaveKeys = [];
  }
  try {
    const p2 = JSON.parse(leave.appliedTravelDateKeysJson || "[]");
    if (Array.isArray(p2)) travelKeys = p2.map(String);
  } catch {
    travelKeys = [];
  }

  if (leaveKeys.length > 0) {
    await tx.attendanceRecord.deleteMany({
      where: {
        workerId: leave.workerId,
        dateKey: { in: leaveKeys },
        status: "leave",
        note: { contains: leave.formNumber },
      },
    });
  }
  if (travelKeys.length > 0) {
    await tx.attendanceRecord.deleteMany({
      where: {
        workerId: leave.workerId,
        dateKey: { in: travelKeys },
        status: "present",
        note: { contains: leave.formNumber },
      },
    });
  }
}

export async function applyLeaveToAttendance(
  tx: Prisma.TransactionClient,
  params: {
    workerId: string;
    unitId: string;
    formNumber: string;
    leaveType: LeaveTypeCode;
    effectiveDays: LeaveDayEntry[];
    travelDayEntries?: LeaveDayEntry[];
    updatedById: string;
  }
): Promise<{ appliedLeaveKeys: string[]; appliedTravelKeys: string[] }> {
  const typeLabel = LEAVE_TYPE_LABELS[params.leaveType] || "استحقاقی";
  const leaveNote = `مرخصی ${typeLabel} — سند ${params.formNumber}`;
  const travelNote = `توراهی — سند ${params.formNumber}`;
  const appliedLeaveKeys: string[] = [];
  const appliedTravelKeys: string[] = [];

  for (const d of params.effectiveDays) {
    await tx.attendanceRecord.upsert({
      where: {
        workerId_monthKey_jDay: {
          workerId: params.workerId,
          monthKey: d.monthKey,
          jDay: d.jDay,
        },
      },
      update: {
        dateKey: d.dateKey,
        status: "leave",
        baseHours: 0,
        overtime: 0,
        totalHours: 0,
        note: leaveNote,
        recordedUnitId: params.unitId,
        updatedById: params.updatedById,
      },
      create: {
        workerId: params.workerId,
        monthKey: d.monthKey,
        jYear: d.jYear,
        jMonth: d.jMonth,
        jDay: d.jDay,
        dateKey: d.dateKey,
        status: "leave",
        baseHours: 0,
        overtime: 0,
        totalHours: 0,
        note: leaveNote,
        recordedUnitId: params.unitId,
        updatedById: params.updatedById,
      },
    });
    appliedLeaveKeys.push(d.dateKey);
  }

  // Travel days: recorded as normal presence (baseHours = standardShiftHours, zero payroll/leave deduction),
  // while Pantry excludes them via appliedTravelDateKeysJson + note marker!
  if (params.travelDayEntries && params.travelDayEntries.length > 0) {
    const settings = await tx.systemSetting.findUnique({
      where: { id: "default" },
      select: { standardShiftHours: true },
    });
    const shiftHours = settings?.standardShiftHours || 10;

    for (const d of params.travelDayEntries) {
      await tx.attendanceRecord.upsert({
        where: {
          workerId_monthKey_jDay: {
            workerId: params.workerId,
            monthKey: d.monthKey,
            jDay: d.jDay,
          },
        },
        update: {
          dateKey: d.dateKey,
          status: "present",
          baseHours: shiftHours,
          overtime: 0,
          totalHours: shiftHours,
          note: travelNote,
          recordedUnitId: params.unitId,
          updatedById: params.updatedById,
        },
        create: {
          workerId: params.workerId,
          monthKey: d.monthKey,
          jYear: d.jYear,
          jMonth: d.jMonth,
          jDay: d.jDay,
          dateKey: d.dateKey,
          status: "present",
          baseHours: shiftHours,
          overtime: 0,
          totalHours: shiftHours,
          note: travelNote,
          recordedUnitId: params.unitId,
          updatedById: params.updatedById,
        },
      });
      appliedTravelKeys.push(d.dateKey);
    }
  }

  return { appliedLeaveKeys, appliedTravelKeys };
}
