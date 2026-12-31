import {
  formatJalaliFullFromParts,
  formatJalaliShortFromParts,
  g2j,
  getDaysInJalaliMonth,
  getMachineryMonthBasisDays,
  isHolidayOrFriday,
  monthKeyFrom,
  pad2,
  parseMonthKey,
  toFa,
  type CustomHolidayLite,
} from "./jalali";
import type {
  AlertItemDTO,
  AttendanceDTO,
  LiveDayDTO,
  MachineDTO,
  MachineLogDTO,
  MachineMonthlyMetaDTO,
  MachineRateHistoryDTO,
  SettingsDTO,
  SubmissionDTO,
  TransferDTO,
  UnitDTO,
  UnlockDTO,
  WorkerDTO,
  WorkerMonthlyPayrollDTO,
  WorkerRateHistoryDTO,
} from "./types";

export function getTehranNowParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || "0");
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour") === 24 ? 0 : get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

export function computeFourLiveDays(now = new Date()): LiveDayDTO[] {
  const p = getTehranNowParts(now);
  const baseUtc = Date.UTC(p.year, p.month - 1, p.day);
  const labels = ["امروز", "دیروز", "۲ روز پیش", "۳ روز پیش"];
  const days: LiveDayDTO[] = [];

  for (let i = 0; i < 4; i++) {
    const d = new Date(baseUtc - i * 86400000);
    const gy = d.getUTCFullYear();
    const gm = d.getUTCMonth() + 1;
    const gd = d.getUTCDate();
    const [jy, jm, jd] = g2j(gy, gm, gd);
    const key = `${gy}-${pad2(gm)}-${pad2(gd)}`;
    // Anchor at 00:00 Tehran time of that calendar day (+03:30 offset = -3.5h from UTC)
    // Using consistent end-of-day anchor: start of day + 18h (or UTC midnight - 3.5h + 6h)
    // This makes Today (0-24h old) & Yesterday (24-48h old) editable within 48h, and 2-3 days ago locked!
    const tehranStartMs = Date.UTC(gy, gm - 1, gd) - 3.5 * 3600000;
    days.push({
      key,
      label: labels[i],
      shortJalali: formatJalaliShortFromParts(jm, jd),
      fullJalali: formatJalaliFullFromParts(jy, jm, jd),
      jYear: jy,
      jMonth: jm,
      jDay: jd,
      monthKey: monthKeyFrom(jy, jm),
      anchorMs: tehranStartMs + 4 * 3600000, // 04:00 Tehran time on that day
    });
  }
  return days;
}

export interface LockInfo {
  isLocked: boolean;
  isUnlockedOverride: boolean;
  isMonthLocked: boolean;
  unlock: UnlockDTO | null;
  remainingMs: number;
  pastDeadline: boolean;
}

export function getSlotAnchorMsFromDateKey(dateKey: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return Date.now();
  const gy = Number(m[1]);
  const gm = Number(m[2]);
  const gd = Number(m[3]);
  const tehranStartMs = Date.UTC(gy, gm - 1, gd) - 3.5 * 3600000;
  return tehranStartMs + 4 * 3600000;
}

export function getLockInfo(params: {
  dateKey: string;
  lockHours: number;
  unlock: UnlockDTO | null;
  monthLocked: boolean;
  nowMs?: number;
}): LockInfo {
  const nowMs = params.nowMs ?? Date.now();
  const lockMs = Math.max(1, params.lockHours || 48) * 3600000;
  const anchorMs = getSlotAnchorMsFromDateKey(params.dateKey);
  const remainingMs = Math.max(0, anchorMs + lockMs - nowMs);
  const pastDeadline = anchorMs + lockMs - nowMs <= 0;

  // Check whether an explicit manager unlock exists and has NOT expired!
  if (params.unlock) {
    if (params.unlock.expiresAt) {
      const expMs = Date.parse(params.unlock.expiresAt);
      if (!Number.isNaN(expMs) && expMs > nowMs) {
        return {
          isLocked: false,
          isUnlockedOverride: true,
          isMonthLocked: false,
          unlock: params.unlock,
          remainingMs: expMs - nowMs,
          pastDeadline,
        };
      }
      // Expired timed unlock -> ignore and fall through to normal lock logic
    } else {
      return {
        isLocked: false,
        isUnlockedOverride: true,
        isMonthLocked: false,
        unlock: params.unlock,
        remainingMs,
        pastDeadline,
      };
    }
  }

  if (params.monthLocked) {
    return {
      isLocked: true,
      isUnlockedOverride: false,
      isMonthLocked: true,
      unlock: null,
      remainingMs: 0,
      pastDeadline: true,
    };
  }

  return {
    isLocked: pastDeadline,
    isUnlockedOverride: false,
    isMonthLocked: false,
    unlock: null,
    remainingMs,
    pastDeadline,
  };
}

export function getRecordTotalHours(
  rec: { status: string; baseHours?: number; overtime?: number; totalHours?: number } | undefined,
  stdHours: number
): number {
  if (!rec) return 0;
  if (rec.status === "absent" || rec.status === "leave" || rec.status === "settled" || rec.status === "unlogged") {
    return 0;
  }
  if (typeof rec.totalHours === "number" && rec.totalHours > 0) return rec.totalHours;
  const base = typeof rec.baseHours === "number" && rec.baseHours > 0 ? rec.baseHours : stdHours;
  return base + (Number(rec.overtime) || 0);
}

export function computeAllAlerts(params: {
  workers: WorkerDTO[];
  machines: MachineDTO[];
  units: UnitDTO[];
  attendance: AttendanceDTO[];
  machineLogs: MachineLogDTO[];
  submissions: SubmissionDTO[];
  unlocks: UnlockDTO[];
  liveDays: LiveDayDTO[];
  viewMonthKey: string;
  currentMonthDay: number;
  settings: SettingsDTO;
  customHolidays: CustomHolidayLite[];
  followUps: Map<string, { status: string; note: string }>;
  monthLocked: boolean;
}): AlertItemDTO[] {
  const { settings, viewMonthKey, currentMonthDay, customHolidays } = params;
  const { jy, jm } = parseMonthKey(viewMonthKey);
  const sh = settings.standardShiftHours || 10;
  const maxLv = settings.maxLeaveDays || 7;
  const maxAbs = settings.maxAbsentDays || 3;
  const maxDOt = settings.maxDailyOt || 4;
  const maxMOt = settings.maxMonthlyOt || 60;
  const maxBrk = settings.maxBreakdownDays || 3;
  const maxStd = settings.maxStandbyDays || 5;

  const attMap = new Map<string, AttendanceDTO>();
  for (const r of params.attendance) {
    if (r.monthKey === viewMonthKey) attMap.set(`${r.workerId}__${r.jDay}`, r);
  }
  const attByDate = new Map<string, AttendanceDTO>();
  for (const r of params.attendance) {
    attByDate.set(`${r.workerId}__${r.dateKey}`, r);
  }
  const machMap = new Map<string, MachineLogDTO>();
  for (const r of params.machineLogs) {
    if (r.monthKey === viewMonthKey) machMap.set(`${r.machineId}__${r.jDay}`, r);
  }

  const alerts: Omit<AlertItemDTO, "alertStatus" | "followNote">[] = [];
  const todayKey = params.liveDays[0]?.key || "";

  for (const w of params.workers) {
    let conLv = 0;
    let conAbs = 0;
    let mOt = 0;
    for (let d = currentMonthDay; d >= 1; d--) {
      const c = attMap.get(`${w.id}__${d}`);
      const st = c?.status || "unlogged";
      if (d === currentMonthDay || conLv === currentMonthDay - d) {
        if (st === "leave") conLv++;
      }
      if (d === currentMonthDay || conAbs === currentMonthDay - d) {
        if (st === "absent") conAbs++;
      }
    }
    for (let dm = 1; dm <= currentMonthDay; dm++) {
      const cm = attMap.get(`${w.id}__${dm}`);
      if (!cm) continue;
      const h = cm.status === "present" || cm.status === "mission" ? getRecordTotalHours(cm, sh) : 0;
      if (!isHolidayOrFriday(jy, jm, dm, customHolidays) && h > sh) {
        mOt += h - sh;
      }
    }
    const todayRec = todayKey ? attByDate.get(`${w.id}__${todayKey}`) : undefined;

    if (w.status !== "inactive" && conLv > maxLv) {
      alerts.push({
        id: `lv_${viewMonthKey}_${w.id}`,
        roles: ["SUPERVISOR", "MANAGER", "ADMIN_HR"],
        unitId: w.unitId,
        sev: "high",
        title: "مرخصی بیش از سقف مجاز",
        msg: `${w.fullName} (${toFa(w.code)}) — ${toFa(conLv)} روز مرخصی متوالی (آستانه: ${toFa(maxLv)} روز).`,
      });
    }
    if (w.status !== "inactive" && conAbs >= maxAbs) {
      alerts.push({
        id: `abs_${viewMonthKey}_${w.id}`,
        roles: ["SUPERVISOR", "MANAGER", "ADMIN_HR"],
        unitId: w.unitId,
        sev: "high",
        title: "غیبت متوالی",
        msg: `${w.fullName} (${toFa(w.code)}) دارای ${toFa(conAbs)} روز غیبت متوالی (آستانه: ${toFa(maxAbs)} روز).`,
      });
    }
    if (w.status !== "inactive" && todayRec && Number(todayRec.overtime) >= maxDOt) {
      alerts.push({
        id: `dot_${todayKey}_${w.id}`,
        roles: ["MANAGER", "ADMIN_HR"],
        unitId: w.unitId,
        sev: "med",
        title: "اضافه‌کاری روزانه بالا",
        msg: `${w.fullName} امروز ${toFa(todayRec.overtime)} ساعت اضافه‌کاری ثبت دارد (آستانه: ${toFa(maxDOt)} ساعت).`,
      });
    }
    if (mOt > maxMOt) {
      alerts.push({
        id: `mot_${viewMonthKey}_${w.id}`,
        roles: ["MANAGER", "ADMIN_HR"],
        unitId: w.unitId,
        sev: "med",
        title: "اضافه‌کاری ماهانه بالا",
        msg: `${w.fullName} مجموعاً ${toFa(mOt)} ساعت اضافه‌کاری در این ماه دارد (آستانه: ${toFa(maxMOt)} ساعت).`,
      });
    }
  }

  for (const m of params.machines) {
    let conBrk = 0;
    let conStd = 0;
    for (let d = currentMonthDay; d >= 1; d--) {
      const c = machMap.get(`${m.id}__${d}`);
      const st = c?.status || "unlogged";
      if (d === currentMonthDay || conBrk === currentMonthDay - d) {
        if (st === "breakdown") conBrk++;
      }
      if (d === currentMonthDay || conStd === currentMonthDay - d) {
        if (st === "standby") conStd++;
      }
    }
    if (conBrk >= maxBrk) {
      alerts.push({
        id: `brk_${viewMonthKey}_${m.id}`,
        roles: ["SUPERVISOR", "MANAGER"],
        unitId: m.unitId,
        sev: "high",
        title: "خرابی متوالی ماشین‌آلات",
        msg: `${m.type} (${m.code}) به مدت ${toFa(conBrk)} روز متوالی خراب/متوقف است.`,
      });
    }
    if (conStd >= maxStd) {
      alerts.push({
        id: `std_${viewMonthKey}_${m.id}`,
        roles: ["SUPERVISOR", "MANAGER"],
        unitId: m.unitId,
        sev: "med",
        title: "استندبای طولانی ماشین‌آلات",
        msg: `${m.type} (${m.code}) به مدت ${toFa(conStd)} روز متوالی در وضعیت استندبای است.`,
      });
    }
  }

  // Submission & 48h lock alerts for active units on today/yesterday
  const subSet = new Set(params.submissions.map((s) => `${s.unitId}__${s.dateKey}`));
  const unlockMap = new Map(params.unlocks.map((u) => [`${u.unitId}__${u.dateKey}`, u]));
  for (const u of params.units.filter((x) => x.status !== "inactive")) {
    for (let di = 0; di < Math.min(2, params.liveDays.length); di++) {
      const day = params.liveDays[di];
      const hasSub = subSet.has(`${u.id}__${day.key}`);
      const li = getLockInfo({
        dateKey: day.key,
        lockHours: settings.lockHours,
        unlock: unlockMap.get(`${u.id}__${day.key}`) || null,
        monthLocked: params.monthLocked,
      });
      if (!hasSub && !li.isLocked) {
        alerts.push({
          id: `sub_${u.id}_${day.key}`,
          roles: ["SUPERVISOR", "MANAGER"],
          unitId: u.id,
          sev: di === 1 ? "high" : "low",
          title: di === 1 ? "نزدیک به قفل بدون ثبت نهایی" : "کارکرد امروز هنوز ثبت نشده",
          msg: `${u.name} (${u.supervisorName}) در تاریخ ${day.label} (${day.shortJalali}) هنوز ثبت نهایی نشده است.`,
        });
      }
    }
  }

  return alerts.map((a) => {
    const f = params.followUps.get(a.id);
    return {
      ...a,
      alertStatus: f?.status || "new",
      followNote: f?.note || "",
    };
  });
}

export interface PreCloseCheckItem {
  ok: boolean;
  title: string;
  detail: string;
  jump: string;
}

export function computePreCloseChecks(params: {
  monthKey: string;
  activeMonthKey: string;
  currentMonthDay: number;
  units: UnitDTO[];
  workers: WorkerDTO[];
  machines: MachineDTO[];
  attendance: AttendanceDTO[];
  machineLogs: MachineLogDTO[];
  openAlertsCount: number;
  pendingTransfersCount: number;
}): PreCloseCheckItem[] {
  const { jy, jm } = parseMonthKey(params.monthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const targetEnd =
    params.monthKey === params.activeMonthKey
      ? Math.min(params.currentMonthDay || 1, daysInM)
      : daysInM;

  const attSet = new Set(
    params.attendance
      .filter((a) => a.monthKey === params.monthKey && a.status !== "unlogged")
      .map((a) => `${a.workerId}__${a.jDay}`)
  );
  const attHoursMap = new Map(
    params.attendance
      .filter((a) => a.monthKey === params.monthKey)
      .map((a) => [`${a.workerId}__${a.jDay}`, a.totalHours])
  );
  const machSet = new Set(
    params.machineLogs
      .filter((m) => m.monthKey === params.monthKey && m.status !== "unlogged")
      .map((m) => `${m.machineId}__${m.jDay}`)
  );

  // 1. Units logged — check ALL active workers (respecting mid-month startDate)
  const missingUnits: string[] = [];
  const ymPrefix = `${jy}/${pad2(jm)}/`;
  for (const u of params.units.filter((x) => x.status !== "inactive")) {
    const unitWorkers = params.workers.filter((w) => w.unitId === u.id && w.status !== "inactive");
    if (!unitWorkers.length) continue;
    const missingDaysSet = new Set<number>();
    let missingSlots = 0;
    for (const w of unitWorkers) {
      let startD = 1;
      if (w.startDate && w.startDate.startsWith(ymPrefix)) {
        startD = Math.max(1, Number(w.startDate.slice(8, 10)) || 1);
      } else if (w.startDate && w.startDate > `${jy}/${pad2(jm)}/${pad2(daysInM)}`) {
        continue;
      }
      for (let d = startD; d <= targetEnd; d++) {
        if (!attSet.has(`${w.id}__${d}`)) {
          missingSlots++;
          missingDaysSet.add(d);
        }
      }
    }
    if (missingSlots > 0) {
      missingUnits.push(`${u.name} (${toFa(missingDaysSet.size)} روز / ${toFa(missingSlots)} نفر-روز)`);
    }
  }

  // 4. Unlogged machinery
  let unloggedMach = 0;
  for (const m of params.machines) {
    if (m.status === "inactive") continue;
    for (let d = 1; d <= targetEnd; d++) {
      if (!machSet.has(`${m.id}__${d}`)) {
        unloggedMach++;
        break;
      }
    }
  }

  // 5. Exited workers with hours after exitDate
  let exitedErr = 0;
  for (const w of params.workers.filter((x) => x.status === "inactive")) {
    let startCheckDay = 1;
    if (w.exitDate && w.exitDate.startsWith(ymPrefix)) {
      startCheckDay = (Number(w.exitDate.slice(8, 10)) || 0) + 1;
    } else if (w.exitDate && w.exitDate > `${jy}/${pad2(jm)}/${pad2(daysInM)}`) {
      continue;
    } else if (!w.exitDate) {
      continue;
    }
    for (let d = Math.max(1, startCheckDay); d <= daysInM; d++) {
      if ((attHoursMap.get(`${w.id}__${d}`) || 0) > 0) {
        exitedErr++;
        break;
      }
    }
  }

  return [
    {
      ok: missingUnits.length === 0,
      title: "تکمیل ثبت کارکرد همه واحدها",
      detail: missingUnits.length
        ? `واحدهای ناقص: ${missingUnits.slice(0, 4).join("، ")}${missingUnits.length > 4 ? ` و ${toFa(missingUnits.length - 4)} واحد دیگر` : ""}`
        : `تمامی واحدهای فعال تا روز ${toFa(targetEnd)} ثبت شده‌اند.`,
      jump: "monthly",
    },
    {
      ok: params.openAlertsCount === 0,
      title: "بررسی و تعیین تکلیف هشدارهای باز",
      detail:
        params.openAlertsCount > 0
          ? `${toFa(params.openAlertsCount)} هشدار باز نیازمند بررسی مدیر است.`
          : "هیچ هشدار بازی وجود ندارد.",
      jump: "alerts",
    },
    {
      ok: params.pendingTransfersCount === 0,
      title: "تعیین تکلیف جابه‌جایی‌های در انتظار تأیید",
      detail:
        params.pendingTransfersCount > 0
          ? `${toFa(params.pendingTransfersCount)} درخواست جابه‌جایی منتظر تأیید است.`
          : "همه جابه‌جایی‌ها تعیین تکلیف شده‌اند.",
      jump: "transfers",
    },
    {
      ok: unloggedMach === 0,
      title: "تکمیل ثبت کارکرد ماشین‌آلات سبک و سنگین",
      detail:
        unloggedMach > 0
          ? `${toFa(unloggedMach)} دستگاه فعال دارای روز ثبت‌نشده است.`
          : `همه ماشین‌آلات تا روز ${toFa(targetEnd)} ثبت شده‌اند.`,
      jump: "monthlyMachines",
    },
    {
      ok: exitedErr === 0,
      title: "عدم ثبت ساعت برای نیروهای کسرشده پس از خروج",
      detail:
        exitedErr > 0
          ? `${toFa(exitedErr)} نیروی کسرشده پس از تاریخ خروج ساعت ثبت‌شده دارد.`
          : "هیچ خطایی در نیروهای کسرشده وجود ندارد.",
      jump: "personnel",
    },
  ];
}

export function getPendingTransfersCount(transfers: TransferDTO[]): number {
  return transfers.filter(
    (t) => t.status === "pending_counterpart" || t.status === "pending_manager"
  ).length;
}

export function getActiveTransfersCount(transfers: TransferDTO[]): number {
  return transfers.filter((t) => t.status === "active").length;
}

export function resolveEffectiveWorkerSalary(
  worker: Pick<WorkerDTO, "id" | "baseSalary24Days">,
  monthKey: string,
  rateHistory?: Pick<WorkerRateHistoryDTO, "workerId" | "effectiveFromMonth" | "effectiveFromDate" | "baseSalary24Days">[]
): number {
  if (rateHistory && rateHistory.length > 0) {
    const applicable = rateHistory
      .filter((r) => r.workerId === worker.id && r.effectiveFromMonth <= monthKey)
      .sort((a, b) =>
        a.effectiveFromMonth === b.effectiveFromMonth
          ? a.effectiveFromDate.localeCompare(b.effectiveFromDate)
          : a.effectiveFromMonth.localeCompare(b.effectiveFromMonth)
      );
    if (applicable.length > 0) {
      return Math.round(Number(applicable[applicable.length - 1].baseSalary24Days) || 0);
    }
  }
  return Math.round(Number(worker.baseSalary24Days) || 0);
}

export function resolveEffectiveMachineRate(
  machine: Pick<MachineDTO, "id" | "unitRate">,
  monthKey: string,
  rateHistory?: Pick<MachineRateHistoryDTO, "machineId" | "effectiveFromMonth" | "effectiveFromDate" | "unitRate">[]
): number {
  if (rateHistory && rateHistory.length > 0) {
    const applicable = rateHistory
      .filter((r) => r.machineId === machine.id && r.effectiveFromMonth <= monthKey)
      .sort((a, b) =>
        a.effectiveFromMonth === b.effectiveFromMonth
          ? a.effectiveFromDate.localeCompare(b.effectiveFromDate)
          : a.effectiveFromMonth.localeCompare(b.effectiveFromMonth)
      );
    if (applicable.length > 0) {
      return Math.round(Number(applicable[applicable.length - 1].unitRate) || 0);
    }
  }
  return Math.round(Number(machine.unitRate) || 0);
}

export function resolveMachineMonthTerms(
  machine: MachineDTO,
  metaMap: Map<string, MachineMonthlyMetaDTO>,
  monthKey: string,
  rateHistory?: Pick<MachineRateHistoryDTO, "machineId" | "effectiveFromMonth" | "effectiveFromDate" | "unitRate">[]
): { unitRate: number; deduction: number; note: string } {
  const meta = metaMap.get(`${machine.id}__${monthKey}`);
  const effectiveBase = resolveEffectiveMachineRate(machine, monthKey, rateHistory);
  return {
    unitRate: meta && meta.unitRate != null ? Number(meta.unitRate) : effectiveBase,
    deduction: meta ? Number(meta.deduction) || 0 : monthKey === "1405-08" ? Number(machine.deduction) || 0 : 0,
    note: meta ? meta.note || "" : monthKey === "1405-08" ? machine.monthNote || "" : "",
  };
}

export interface MachineryMonthBasisInfo {
  monthBasisDays: number;
  basisMode: "ACTUAL_DAYS" | "FIXED_30";
  basisLabel: string;
  monthlyFullRate: number;
  proratedDailyRate: number;
}

/**
 * Computes consistent monthly day basis (31/30/29 or fixed 30) and monthly-equivalent rate
 * for machinery reports, matrices, lifetime views, and Excel exports.
 */
export function computeMachineryMonthBasis(params: {
  monthKey: string;
  category: string;
  unitRate: number;
  machineryMonthBasis?: string | null;
}): MachineryMonthBasisInfo {
  const { jy, jm } = parseMonthKey(params.monthKey);
  const basisMode: "ACTUAL_DAYS" | "FIXED_30" =
    params.machineryMonthBasis === "FIXED_30" ? "FIXED_30" : "ACTUAL_DAYS";
  const monthBasisDays = getMachineryMonthBasisDays(jy, jm, basisMode);
  const isLight = params.category !== "HEAVY";
  const shiftBasis = isLight ? 12 : 9;
  const monthlyFullRate = isLight
    ? Math.round((params.unitRate || 0) * monthBasisDays)
    : Math.round((params.unitRate || 0) * shiftBasis * monthBasisDays);
  const proratedDailyRate =
    monthBasisDays > 0 ? Math.round(monthlyFullRate / monthBasisDays) : 0;
  const basisLabel =
    basisMode === "FIXED_30"
      ? `ثابت ۳۰ روزه`
      : `روز واقعی ماه (${toFa(monthBasisDays)} روز)`;
  return {
    monthBasisDays,
    basisMode,
    basisLabel,
    monthlyFullRate,
    proratedDailyRate,
  };
}

export interface MordadPayrollRow {
  worker: WorkerDTO;
  presentDays: number;
  workshopLeaveDays: number;
  totalWorkedDays: number;
  absentDays: number;
  missionDays: number;
  regularHours: number;
  overtimeHours: number;
  holidayHours: number;
  entitledLeave: number;
  sickLeave: number;
  insuranceDeduction: number;
  supplementaryInsurance: number;
  advanceDeduction: number;
  miscDeduction: number;
  customDeductionItems: { title: string; amount: number; locked?: boolean; externalRef?: string; source?: string; manualOverride?: boolean; overrideBy?: string; overrideAt?: string }[];
  customDeductionsTotal: number;
  totalDeductions: number;
  bonus: number;
  baseSalary24Days: number;
  basePay: number;
  otPay: number;
  grossPay: number;
  netPay: number;
  note: string;
}

export function parseCustomDeductionItems(raw?: string | null): { title: string; amount: number; locked?: boolean; externalRef?: string; source?: string; manualOverride?: boolean; overrideBy?: string; overrideAt?: string }[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        const obj = item as { title?: unknown; amount?: unknown; locked?: unknown; externalRef?: unknown; source?: unknown; manualOverride?: unknown; overrideBy?: unknown; overrideAt?: unknown };
        return {
          title: String(obj?.title ?? "").trim(),
          amount: Math.max(0, Math.round(Number(obj?.amount) || 0)),
          ...(obj?.locked ? { locked: true } : {}),
          ...(typeof obj?.externalRef === "string" && obj.externalRef ? { externalRef: obj.externalRef } : {}),
          ...(typeof obj?.source === "string" && obj.source ? { source: obj.source } : {}),
          ...(obj?.manualOverride ? { manualOverride: true } : {}),
          ...(typeof obj?.overrideBy === "string" && obj.overrideBy ? { overrideBy: obj.overrideBy } : {}),
          ...(typeof obj?.overrideAt === "string" && obj.overrideAt ? { overrideAt: obj.overrideAt } : {}),
        };
      })
      .filter((it) => it.title.length > 0 || it.amount > 0);
  } catch {
    return [];
  }
}

export function computeMordadPayrollRow(params: {
  worker: WorkerDTO;
  recordsForMonth: AttendanceDTO[];
  monthKey: string;
  daysInMonth: number;
  settings: Pick<SettingsDTO, "standardShiftHours" | "payrollFormulaMode" | "includeOvertimePay" | "overtimeCoeff">;
  customHolidays: CustomHolidayLite[];
  monthlyAdj?: WorkerMonthlyPayrollDTO | null;
  rateHistory?: Pick<WorkerRateHistoryDTO, "workerId" | "effectiveFromMonth" | "effectiveFromDate" | "baseSalary24Days">[];
}): MordadPayrollRow {
  const { worker, recordsForMonth, monthKey, daysInMonth, settings, customHolidays, monthlyAdj, rateHistory } = params;
  const { jy, jm } = parseMonthKey(monthKey);
  const sh = settings.standardShiftHours || 10;

  let presentDays = 0;
  let workshopLeaveDays = 0;
  let absentDays = 0;
  let missionDays = 0;
  let regularHours = 0;
  let overtimeHours = 0;
  let holidayHours = 0;
  let hasSettled = false;

  for (const rec of recordsForMonth) {
    if (rec.jDay > daysInMonth) continue;
    if (rec.status === "leave") workshopLeaveDays++;
    else if (rec.status === "absent") absentDays++;
    else if (rec.status === "settled") hasSettled = true;
    else if (rec.status === "mission") missionDays++;

    const h = rec.status === "present" || rec.status === "mission" ? Number(rec.totalHours) || 0 : 0;
    if (h > 0) {
      presentDays++;
      if (isHolidayOrFriday(jy, jm, rec.jDay, customHolidays)) {
        holidayHours += h;
      } else if (h > sh) {
        regularHours += sh;
        overtimeHours += h - sh;
      } else {
        regularHours += h;
      }
    }
  }

  const totalWorkedDays = presentDays + workshopLeaveDays;
  const baseSalary24Days = resolveEffectiveWorkerSalary(worker, monthKey, rateHistory);
  const entitledLeave = Number(monthlyAdj?.entitledLeave) || 0;
  const sickLeave = Number(monthlyAdj?.sickLeave) || 0;
  const insuranceDeduction = Math.max(0, Math.round(Number(monthlyAdj?.insuranceDeduction) || 0));
  const supplementaryInsurance = Math.max(0, Math.round(Number(monthlyAdj?.supplementaryInsurance) || 0));
  const advanceDeduction = Math.max(0, Math.round(Number(monthlyAdj?.advanceDeduction) || 0));
  const miscDeduction = Math.max(0, Math.round(Number(monthlyAdj?.miscDeduction) || 0));
  const customDeductionItems = parseCustomDeductionItems(monthlyAdj?.deductionItemsJson);
  const customDeductionsTotal = customDeductionItems.reduce((s, it) => s + it.amount, 0);
  const totalDeductions =
    insuranceDeduction + supplementaryInsurance + advanceDeduction + miscDeduction + customDeductionsTotal;
  const bonus = Math.max(0, Math.round(Number(monthlyAdj?.bonus) || 0));

  const mode = settings.payrollFormulaMode === "month_days" ? "month_days" : "base24";
  const basePay =
    mode === "month_days"
      ? Math.round((baseSalary24Days / Math.max(1, daysInMonth)) * Math.max(0, totalWorkedDays - absentDays))
      : Math.round((baseSalary24Days / 24) * presentDays);

  const otCoeff = Number(settings.overtimeCoeff) || 1.4;
  const otPay = settings.includeOvertimePay
    ? Math.round((baseSalary24Days / 24 / Math.max(1, sh)) * overtimeHours * otCoeff)
    : 0;

  const grossPay = basePay + otPay + bonus;
  const netPay = Math.max(0, grossPay - totalDeductions);
  const defaultNote =
    monthlyAdj?.note ||
    (hasSettled || worker.status === "inactive" ? "تسویه" : worker.monthNote || "");

  return {
    worker,
    presentDays,
    workshopLeaveDays,
    totalWorkedDays,
    absentDays,
    missionDays,
    regularHours,
    overtimeHours,
    holidayHours,
    entitledLeave,
    sickLeave,
    insuranceDeduction,
    supplementaryInsurance,
    advanceDeduction,
    miscDeduction,
    customDeductionItems,
    customDeductionsTotal,
    totalDeductions,
    bonus,
    baseSalary24Days,
    basePay,
    otPay,
    grossPay,
    netPay,
    note: defaultNote,
  };
}

/**
 * Identifies the Supervision organizational unit (واحد نظارت).
 * Personnel in this unit ONLY use Attendance; financial/payroll/lifetime profile are restricted.
 */
export function isSupervisionUnit(unit?: { code?: string | null; name?: string | null } | null): boolean {
  if (!unit) return false;
  const code = (unit.code || "").trim().toLowerCase();
  const name = (unit.name || "").trim();
  return code === "supervision" || code === "u_supervision" || name.includes("نظارت");
}

/**
 * Converts a Jalali/Gregorian startDate string (e.g. "1404/05/12" or "۱۴۰۴/۵/۱۲")
 * into a sortable YYYYMMDD integer (older dates first; empty/invalid dates last = 99999999).
 */
export function parseJalaliStartDateSortKey(dateStr?: string | null): number {
  if (!dateStr) return 99999999;
  const ascii = dateStr
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .trim();
  const m = /(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/.exec(ascii);
  if (!m) return 99999999;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return 99999999;
  return y * 10000 + mo * 100 + d;
}

export function getMachineGroupKey(category: string, ownershipType: string): string {
  const cat = category === "HEAVY" ? "HEAVY" : "LIGHT";
  const own = ownershipType === "COMPANY" ? "COMPANY" : "RENTED";
  return `${cat}_${own}`;
}

export function getMachineGroupLabel(category: string, ownershipType: string): string {
  const catFa = category === "HEAVY" ? "سنگین" : "سبک";
  const ownFa = ownershipType === "COMPANY" ? "شرکتی" : "استیجاری";
  return `${catFa} — ${ownFa}`;
}

const MACHINE_GROUP_ORDER: Record<string, number> = {
  LIGHT_COMPANY: 1,
  LIGHT_RENTED: 2,
  HEAVY_COMPANY: 3,
  HEAVY_RENTED: 4,
};

/**
 * Sorts machines transparently by Category (LIGHT/HEAVY) -> Ownership (COMPANY/RENTED) -> Entry Date (oldest to newest) -> Code.
 */
export function sortMachinesByEntryDate<
  T extends { category: string; ownershipType: string; startDate?: string | null; code: string }
>(machines: T[]): T[] {
  return [...machines].sort((a, b) => {
    const ga = MACHINE_GROUP_ORDER[getMachineGroupKey(a.category, a.ownershipType)] ?? 9;
    const gb = MACHINE_GROUP_ORDER[getMachineGroupKey(b.category, b.ownershipType)] ?? 9;
    if (ga !== gb) return ga - gb;
    const da = parseJalaliStartDateSortKey(a.startDate);
    const db = parseJalaliStartDateSortKey(b.startDate);
    if (da !== db) return da - db;
    return a.code.localeCompare(b.code, "fa", { numeric: true });
  });
}

export type WorkerSortMode = "entryDate" | "lastName" | "firstName" | "code";

export function getWorkerCodePrefix(empType?: string | null): string {
  const t = (empType || "").trim();
  if (t === "کرمان") return "K";
  if (t === "نظارت") return "N";
  if (t === "مشاور") return "M";
  return "P";
}

export function getMachineCodePrefix(category: string, ownershipType: string): string {
  const cat = category === "HEAVY" ? "H" : "L";
  const own = ownershipType === "COMPANY" ? "C" : "R";
  return `${cat}-${own}`;
}

export function computeNextCodeForPrefix(existingCodes: string[], prefix: string): string {
  const re = new RegExp(`^${prefix.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}-(\\d+)$`, "i");
  let maxN = 0;
  for (const c of existingCodes) {
    const m = re.exec((c || "").trim());
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxN) maxN = n;
    }
  }
  const next = maxN + 1;
  return `${prefix}-${String(next).padStart(2, "0")}`;
}

export function sortWorkers<
  T extends {
    code: string;
    firstName?: string | null;
    lastName?: string | null;
    fullName?: string | null;
    startDate?: string | null;
    empType?: string | null;
  }
>(workers: T[], mode: WorkerSortMode = "entryDate"): T[] {
  return [...workers].sort((a, b) => {
    if (mode === "lastName") {
      return (
        (a.lastName || "").localeCompare(b.lastName || "", "fa") ||
        (a.firstName || "").localeCompare(b.firstName || "", "fa")
      );
    }
    if (mode === "firstName") {
      return (
        (a.firstName || "").localeCompare(b.firstName || "", "fa") ||
        (a.lastName || "").localeCompare(b.lastName || "", "fa")
      );
    }
    if (mode === "code") {
      return (a.code || "").localeCompare(b.code || "", "en", { numeric: true });
    }
    // Default: entryDate (oldest -> newest), tie-break by code then lastName
    const da = parseJalaliStartDateSortKey(a.startDate);
    const db = parseJalaliStartDateSortKey(b.startDate);
    if (da !== db) return da - db;
    return (
      (a.code || "").localeCompare(b.code || "", "en", { numeric: true }) ||
      (a.lastName || "").localeCompare(b.lastName || "", "fa")
    );
  });
}

export interface WorkerCategoryConfig {
  name: string;
  prefix: string;
}

export interface MachineCategoryConfig {
  category: "LIGHT" | "HEAVY";
  ownershipType: "COMPANY" | "RENTED";
  name: string;
  prefix: string;
}

export const DEFAULT_WORKER_CATEGORIES: WorkerCategoryConfig[] = [
  { name: "پرسنل", prefix: "P" },
  { name: "کرمان", prefix: "K" },
  { name: "نظارت", prefix: "N" },
  { name: "مشاور", prefix: "M" },
];

export const DEFAULT_MACHINE_CATEGORIES: MachineCategoryConfig[] = [
  { category: "LIGHT", ownershipType: "COMPANY", name: "سبک شرکتی", prefix: "L-C" },
  { category: "LIGHT", ownershipType: "RENTED", name: "سبک استیجاری", prefix: "L-R" },
  { category: "HEAVY", ownershipType: "COMPANY", name: "سنگین شرکتی", prefix: "H-C" },
  { category: "HEAVY", ownershipType: "RENTED", name: "سنگین استیجاری", prefix: "H-R" },
];

export function parseWorkerCategories(json?: string | null): WorkerCategoryConfig[] {
  if (!json) return DEFAULT_WORKER_CATEGORIES;
  try {
    const arr = JSON.parse(json);
    if (!Array.isArray(arr) || arr.length === 0) return DEFAULT_WORKER_CATEGORIES;
    const cleaned = arr
      .filter((x) => x && typeof x.name === "string" && typeof x.prefix === "string")
      .map((x) => ({ name: x.name.trim(), prefix: x.prefix.trim().toUpperCase() }))
      .filter((x) => x.name && x.prefix);
    return cleaned.length > 0 ? cleaned : DEFAULT_WORKER_CATEGORIES;
  } catch {
    return DEFAULT_WORKER_CATEGORIES;
  }
}

export function parseMachineCategories(json?: string | null): MachineCategoryConfig[] {
  if (!json) return DEFAULT_MACHINE_CATEGORIES;
  try {
    const arr = JSON.parse(json);
    if (!Array.isArray(arr) || arr.length === 0) return DEFAULT_MACHINE_CATEGORIES;
    const cleaned = arr
      .filter((x) => x && typeof x.name === "string" && typeof x.prefix === "string")
      .map((x) => ({
        category: (x.category === "HEAVY" ? "HEAVY" : "LIGHT") as "LIGHT" | "HEAVY",
        ownershipType: (x.ownershipType === "COMPANY" ? "COMPANY" : "RENTED") as "COMPANY" | "RENTED",
        name: x.name.trim(),
        prefix: x.prefix.trim().toUpperCase(),
      }))
      .filter((x) => x.name && x.prefix);
    return cleaned.length > 0 ? cleaned : DEFAULT_MACHINE_CATEGORIES;
  } catch {
    return DEFAULT_MACHINE_CATEGORIES;
  }
}

export function resolveWorkerPrefixFromConfig(empType: string | null | undefined, json?: string | null): string {
  const list = parseWorkerCategories(json);
  const t = (empType || "").trim();
  const found = list.find((c) => c.name === t);
  return found ? found.prefix : getWorkerCodePrefix(t);
}

export function resolveMachinePrefixFromConfig(
  category: string,
  ownershipType: string,
  json?: string | null
): string {
  const list = parseMachineCategories(json);
  const cat = category === "HEAVY" ? "HEAVY" : "LIGHT";
  const own = ownershipType === "COMPANY" ? "COMPANY" : "RENTED";
  const found = list.find((c) => c.category === cat && c.ownershipType === own);
  return found ? found.prefix : getMachineCodePrefix(cat, own);
}
