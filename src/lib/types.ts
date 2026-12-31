import type { UserRole } from "./auth";
import type { CustomHolidayLite } from "./jalali";

export interface UnitDTO {
  id: string;
  code: string;
  name: string;
  supervisorName: string;
  phone: string;
  location: string;
  supervisorWorkerId?: string | null;
  status: string;
  sortOrder: number;
}

export interface WorkerDTO {
  id: string;
  code: string;
  firstName: string;
  lastName: string;
  fullName: string;
  role: string;
  empType: string;
  unitId: string;
  status: string;
  phone: string;
  nationalId: string;
  birthDate: string;
  bankName: string;
  iban: string;
  baseSalary24Days: number | null;
  startDate: string;
  exitDate: string;
  exitReason: string;
  monthNote: string;
}

export interface MachineDTO {
  id: string;
  code: string;
  type: string;
  ownershipType: "RENTED" | "COMPANY" | string;
  category: "LIGHT" | "HEAVY" | string;
  ownerName: string;
  operatorName: string;
  isKeyHandover?: boolean;
  unitId: string;
  unitRate: number;
  deduction: number;
  status: string;
  startDate: string;
  exitDate: string;
  exitReason?: string;
  monthNote: string;
  bankName?: string;
  iban?: string;
}

export interface WorkerRateHistoryDTO {
  id: string;
  workerId: string;
  effectiveFromDate: string;
  effectiveFromMonth: string;
  baseSalary24Days: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface MachineRateHistoryDTO {
  id: string;
  machineId: string;
  effectiveFromDate: string;
  effectiveFromMonth: string;
  unitRate: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface AttendanceDTO {
  workerId: string;
  monthKey: string;
  jDay: number;
  dateKey: string;
  status: "present" | "absent" | "leave" | "mission" | "settled" | "unlogged" | string;
  baseHours: number;
  overtime: number;
  totalHours: number;
  note: string;
}

export interface MachineLogDTO {
  machineId: string;
  monthKey: string;
  jDay: number;
  dateKey: string;
  status: "active" | "standby" | "breakdown" | "leave" | "unlogged" | string;
  hours: number;
  stopNoWork: boolean;
  stopUnavailable: boolean;
  stopRepair: boolean;
  stopWeather: boolean;
  note: string;
}

export interface LiveDayDTO {
  key: string; // YYYY-MM-DD
  label: string;
  shortJalali: string;
  fullJalali: string;
  jYear: number;
  jMonth: number;
  jDay: number;
  monthKey: string;
  anchorMs: number;
  isUnlockedExtra?: boolean;
}

export interface MachineMonthlyMetaDTO {
  machineId: string;
  monthKey: string;
  unitRate: number | null;
  deduction: number;
  note: string;
}

export interface MonthStateDTO {
  monthKey: string;
  jYear: number;
  jMonth: number;
  daysInMonth: number;
  isLocked: boolean;
  lockedBy: string | null;
  lockedAt: string | null;
  lockReason: string;
}

export interface SubmissionDTO {
  unitId: string;
  dateKey: string;
  submittedBy: string;
  submittedAt: string;
}

export interface UnlockDTO {
  unitId: string;
  dateKey: string;
  reason: string;
  unlockedBy: string;
  unlockedAt: string;
  expiresAt?: string | null;
}

export interface UnlockRequestProposedItem {
  workerId?: string;
  machineId?: string;
  status: string;
  overtime?: number;
  hours?: number;
  note?: string;
}

export interface UnlockRequestDTO {
  id: string;
  unitId: string;
  dateKey: string;
  monthKey: string;
  jDay: number;
  scope: "attendance" | "machinery" | string;
  targetAudience: "manager" | "hr_notify" | string;
  requestMode: "timed_unlock" | "direct_apply" | string;
  requestedMinutes: number;
  reason: string;
  proposed: UnlockRequestProposedItem[];
  status: "pending" | "approved_unlock" | "approved_applied" | "rejected" | string;
  requestedById: string;
  requestedByName: string;
  reviewedByName: string;
  reviewNote: string;
  grantedMinutes: number | null;
  expiresAt: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface DeductionCustomItem {
  title: string;
  amount: number;
  locked?: boolean;
  externalRef?: string;
  source?: string;
  manualOverride?: boolean;
  overrideBy?: string;
  overrideAt?: string;
}

export interface PantryLocationSplitDTO {
  id?: string;
  location: string;
  count: number;
  note?: string;
}

export interface WorkerMonthlyPayrollDTO {
  workerId: string;
  monthKey: string;
  entitledLeave: number;
  sickLeave: number;
  insuranceDeduction?: number;
  supplementaryInsurance?: number;
  advanceDeduction: number;
  miscDeduction?: number;
  deductionItemsJson?: string;
  bonus: number;
  note: string;
}

export interface GuestDTO {
  id: string;
  dateKey: string;
  kind: "worker" | "machine" | string;
  itemId: string;
  fromUnitId: string;
  toUnitId: string;
  createdBy: string;
}

export interface TransferDTO {
  id: string;
  kind: "worker" | "machine" | "bundle" | string;
  itemIds: string[];
  fromUnitId: string;
  toUnitId: string;
  mode: "temp" | "perm" | string;
  startDate: string;
  endDate: string;
  reason: string;
  status: "pending_counterpart" | "pending_manager" | "active" | "completed" | "rejected" | string;
  requestedBy: string;
  requestedByUnitId?: string;
  createdAt: string;
}

export interface CrewBundleDTO {
  id: string;
  name: string;
  unitId: string;
  workerIds: string[];
  machineIds: string[];
}

export interface AlertItemDTO {
  id: string;
  roles: ("SUPERVISOR" | "MANAGER" | "ADMIN_HR")[];
  unitId: string | null;
  sev: "high" | "med" | "low";
  title: string;
  msg: string;
  alertStatus: "new" | "review" | "progress" | "done" | string;
  followNote: string;
}

export interface SettingsDTO {
  projectName: string;
  companyName: string;
  subdomainLabel: string;
  standardShiftHours: number;
  lockHours: number;
  activeMonthKey: string;
  transferPolicy: "free_notify" | "require_approval" | string;
  logoDataUrl: string;
  appIconDataUrl?: string;
  maxLeaveDays: number;
  monthlyLeaveQuota?: number;
  travelDaysEnabled?: boolean;
  travelDaysPosition?: "START" | "END" | string;
  leavePolicyMode?: "FIXED" | "ROTATIONAL" | string;
  firstHalfWorkDays?: number;
  firstHalfLeaveDays?: number;
  secondHalfWorkDays?: number;
  secondHalfLeaveDays?: number;
  esfandNonLeapMode?: "DEDUCT_WORK" | "DEDUCT_LEAVE" | string;
  machineryMonthBasis?: "ACTUAL_DAYS" | "FIXED_30" | string;
  maxAbsentDays: number;
  maxDailyOt: number;
  maxMonthlyOt: number;
  maxBreakdownDays: number;
  maxStandbyDays: number;
  sigPreparer: string;
  sigReviewer: string;
  sigApprover: string;
  payrollFormulaMode: "base24" | "month_days" | string;
  includeOvertimePay: boolean;
  overtimeCoeff: number;
  defaultUnlockMinutes: number;
  pantryDinnerEnabled?: boolean;
  pantryBreakfastEnabled?: boolean;
  pantryReminderEnabled?: boolean;
  supervisorWorkerHistoryEnabled?: boolean;
  workerCategoriesJson?: string;
  machineCategoriesJson?: string;
}

export interface AuditLogDTO {
  id: string;
  type: string;
  actor: string;
  detail: string;
  createdAt: string;
}

export interface MismatchDTO {
  id: string;
  sourceFile: string;
  sourceName: string;
  matchedWorkerId: string | null;
  matchedWorkerName: string | null;
  mismatchType: string;
  detail: string;
}

export interface UserLiteDTO {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  unitId: string | null;
  workerId?: string | null;
  hasHrAccess?: boolean;
  hasPantryAccess?: boolean;
  muteReminders?: boolean;
  isActive: boolean;
  mustChangePassword?: boolean;
  unit?: { id: string; code: string; name: string; supervisorName: string; status: string } | null;
}

export interface UserNotificationDTO {
  id: string;
  category: "reminder" | "warning" | "birthday" | "general" | "comment" | string;
  title: string;
  body: string;
  linkTab: string;
  senderName: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface AttendanceCommentDTO {
  id: string;
  workerId: string;
  monthKey: string;
  jDay: number;
  dateKey: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  body: string;
  suggestedStatus: string;
  suggestedOvertime: number | null;
  applyStatus: "pending" | "applied" | "rejected" | string;
  reviewedBy: string;
  reviewedAt: string | null;
  createdAt: string;
}

export interface BootstrapResponse {
  pendingLeaveCount?: number;
  user: UserLiteDTO;
  settings: SettingsDTO;
  viewMonthKey: string;
  currentMonthDay: number;
  liveDays: LiveDayDTO[];
  units: UnitDTO[];
  workers: WorkerDTO[];
  allWorkersLite: { id: string; code: string; fullName: string; role: string; empType: string; unitId: string; status: string }[];
  machines: MachineDTO[];
  allMachinesLite: { id: string; code: string; type: string; ownershipType: string; category: string; ownerName: string; unitId: string; status: string }[];
  attendance: AttendanceDTO[];
  machineLogs: MachineLogDTO[];
  machineMonthlyMeta: MachineMonthlyMetaDTO[];
  monthStates: MonthStateDTO[];
  submissions: SubmissionDTO[];
  unlocks: UnlockDTO[];
  unlockRequests: UnlockRequestDTO[];
  workerMonthlyPayrolls: WorkerMonthlyPayrollDTO[];
  workerRateHistory?: WorkerRateHistoryDTO[];
  machineRateHistory?: MachineRateHistoryDTO[];
  guests: GuestDTO[];
  transfers: TransferDTO[];
  bundles: CrewBundleDTO[];
  customHolidays: CustomHolidayLite[];
  alerts: AlertItemDTO[];
  auditLogs: AuditLogDTO[];
  mismatches: MismatchDTO[];
  notifications?: UserNotificationDTO[];
  unreadNotificationsCount?: number;
  attendanceComments?: AttendanceCommentDTO[];
  users?: UserLiteDTO[];
  meta: {
    workersCount: number;
    workerTypeCounts: Record<string, number>;
    activeWorkersCount: number;
    exitedWorkersCount: number;
    machinesCount: number;
    rentedMachinesCount: number;
    companyMachinesCount: number;
    lightMachinesCount: number;
    heavyMachinesCount: number;
    monthsCount: number;
  };
}
