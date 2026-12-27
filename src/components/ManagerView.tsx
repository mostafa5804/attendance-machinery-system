"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  CheckCircle2,
  Database,
  Download,
  Edit2,
  FileBarChart2,
  FileSpreadsheet,
  Grid3X3,
  HardHat,
  KeyRound,
  Lock,
  Plus,
  Save,
  Search,
  Settings,
  Shield,
  Trash2,
  TrendingUp,
  Truck,
  Upload,
  UserPlus,
  Users,
  Utensils,
  Wallet,
} from "lucide-react";
import {
  formatDateTimeFa,
  getMonthTitleFa,
  isHolidayOrFriday,
  pad2,
  parseMonthKey,
  toFa,
} from "@/lib/jalali";
import { getLockInfo, getPendingTransfersCount } from "@/lib/domain";
import type {
  AttendanceDTO,
  BootstrapResponse,
  CrewBundleDTO,
  MachineDTO,
  MachineLogDTO,
  MachineMonthlyMetaDTO,
  UnitDTO,
  UserLiteDTO,
  WorkerDTO,
} from "@/lib/types";
import { ActiveTransfersStrip, MonthSwitcherBar } from "./MonthSwitcherBar";
import { PersonnelMatrix } from "./PersonnelMatrix";
import { MachineryMatrix } from "./MachineryMatrix";
import { PayrollSummaryPanel } from "./PayrollSummaryPanel";
import { TrendsPanel } from "./TrendsPanel";
import { TransfersPanel } from "./TransfersPanel";
import { AlertsPanel } from "./AlertsPanel";
import { UnlockRequestsPanel } from "./UnlockRequestsPanel";
import { SupervisorView } from "./SupervisorView";
import { PantryView } from "./PantryView";
import { ReportsHubPanel } from "./ReportsHubPanel";
import { JalaliDatePicker } from "./JalaliDatePicker";
import { DefaultLogoSvg } from "./LogoSvg";

interface Props {
  data: BootstrapResponse;
  activeTab?: ManagerTab;
  onChangeTab?: (tab: ManagerTab) => void;
  jumpAlertsNonce?: number;
  jumpTabReq?: { tab: string; nonce: number } | null;
  onSwitchMonth: (mk: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
  onOpenChecklist: () => void;
  onOpenSendNotification?: () => void;
  onOpenWorkerReport: (w: WorkerDTO) => void;
  onOpenWorkerLifetime: (id: string) => void;
  onOpenMachineReport: (m: MachineDTO) => void;
  onOpenMachineLifetime: (id: string) => void;
  onOpenOfficialMehr: (unitId: string) => void;
  onOpenOfficialMordad: (unitId: string) => void;
  onAddWorker: () => void;
  onEditWorker: (w: WorkerDTO) => void;
  onExitWorker: (w: WorkerDTO) => void;
  onAddMachine: (cat: "LIGHT" | "HEAVY") => void;
  onEditMachine: (m: MachineDTO) => void;
  onExitMachine: (m: MachineDTO) => void;
  onOpenDeductions: (w: WorkerDTO) => void;
  onOpenPayslip: (w: WorkerDTO) => void;
  onOpenCellComments?: (w: WorkerDTO, jDay: number) => void;
  onEditAttCell: (w: WorkerDTO, jDay: number, existing?: AttendanceDTO) => void;
  onEditMachCell: (m: MachineDTO, jDay: number, existing?: MachineLogDTO) => void;
  onEditMachMeta: (m: MachineDTO, existing?: MachineMonthlyMetaDTO) => void;
  onAddUnit: () => void;
  onEditUnit: (u: UnitDTO) => void;
  onAllocateUnit: (u: UnitDTO) => void;
  onAddUser: (prefill?: { role?: "SUPERVISOR" | "SITE_SUPERVISOR" | "MANAGER" | "ADMIN_HR" | "PANTRY"; unitId?: string; fullName?: string }) => void;
  onEditUser: (u: UserLiteDTO) => void;
  onUnlockSlot: (unitId: string, dateKey: string, label: string) => void;
  onOpenNewTransfer: (bundle?: CrewBundleDTO) => void;
  onOpenNewBundle: () => void;
  onQueueOffline?: (url: string, body: unknown) => void;
  onOpenBatchPrint?: (workers: WorkerDTO[], unitName: string) => void;
  onOpenUnlockRequest?: (unitId: string, dateKey: string, label: string, scope: "attendance" | "machinery") => void;
  onOpenGuestWorker?: (unitId: string, dateKey: string) => void;
  onOpenGuestMachine?: (unitId: string, dateKey: string) => void;
}

export type ManagerTab =
  | "overview"
  | "daily"
  | "pantry"
  | "reports"
  | "monthly"
  | "payroll"
  | "monthlyMachines"
  | "trends"
  | "transfers"
  | "alerts"
  | "personnel"
  | "machines"
  | "supervisors"
  | "locks"
  | "settings";

export function ManagerView({
  data,
  activeTab,
  onChangeTab,
  jumpAlertsNonce,
  jumpTabReq,
  onSwitchMonth,
  onRefresh,
  onToast,
  onOpenChecklist,
  onOpenSendNotification,
  onOpenWorkerReport,
  onOpenWorkerLifetime,
  onOpenMachineReport,
  onOpenMachineLifetime,
  onOpenOfficialMehr,
  onOpenOfficialMordad,
  onAddWorker,
  onEditWorker,
  onExitWorker,
  onAddMachine,
  onEditMachine,
  onExitMachine,
  onOpenDeductions,
  onOpenPayslip,
  onOpenCellComments,
  onEditAttCell,
  onEditMachCell,
  onEditMachMeta,
  onAddUnit,
  onEditUnit,
  onAllocateUnit,
  onAddUser,
  onEditUser,
  onUnlockSlot,
  onOpenNewTransfer,
  onOpenNewBundle,
  onQueueOffline,
  onOpenBatchPrint,
  onOpenUnlockRequest,
  onOpenGuestWorker,
  onOpenGuestMachine,
}: Props) {
  const [internalTab, setInternalTab] = useState<ManagerTab>("overview");
  const tab = activeTab ?? internalTab;
  const setTab = (t: ManagerTab) => {
    setInternalTab(t);
    onChangeTab?.(t);
  };
  const [persSearch, setPersSearch] = useState("");
  const [persUnit, setPersUnit] = useState("all");
  const [persStatus, setPersStatus] = useState<"active" | "inactive" | "all">("active");
  const [persEmpType, setPersEmpType] = useState("all");
  const [persViewMode, setPersViewMode] = useState<"table" | "cards">("table");
  const [selWorkers, setSelWorkers] = useState<Set<string>>(() => new Set());
  const [selDstUnit, setSelDstUnit] = useState(data.units[0]?.id || "u_exec");
  const [machMgmtSearch, setMachMgmtSearch] = useState("");
  const [machMgmtUnit, setMachMgmtUnit] = useState("all");
  const [machMgmtStatus, setMachMgmtStatus] = useState<"active" | "inactive" | "all">("active");
  const [machMgmtOwn, setMachMgmtOwn] = useState<"all" | "RENTED" | "COMPANY">("all");
  const [machMgmtCat, setMachMgmtCat] = useState<"all" | "LIGHT" | "HEAVY">("all");
  const [machMgmtView, setMachMgmtView] = useState<"table" | "cards">("table");
  const [selMachines, setSelMachines] = useState<Set<string>>(() => new Set());
  const [selMachDstUnit, setSelMachDstUnit] = useState(data.units[0]?.id || "u_exec");
  const [bulkSrc, setBulkSrc] = useState(data.units[0]?.id || "u_exec");
  const [bulkDst, setBulkDst] = useState(data.units[1]?.id || "u_support");
  const [dailyHtmlDate, setDailyHtmlDate] = useState(data.liveDays[0]?.key || "");
  const [bulkRateKind, setBulkRateKind] = useState<"worker" | "machine">("worker");
  const [bulkRateDate, setBulkRateDate] = useState("1406/01/01");
  const [bulkRateMode, setBulkRateMode] = useState<"percent" | "fixed">("percent");
  const [bulkRateVal, setBulkRateVal] = useState("25");
  const [bulkRateFilter, setBulkRateFilter] = useState("all");
  const [bulkRateReason, setBulkRateReason] = useState("افزایش سال جدید ۱۴۰۶");
  const [bulkRateBusy, setBulkRateBusy] = useState(false);

  // Settings form state (synced whenever data.settings refreshes!)
  const [setForm, setSetForm] = useState(() => ({ ...data.settings }));
  const [holDay, setHolDay] = useState("");
  const [holTitle, setHolTitle] = useState("");
  const [impMode, setImpMode] = useState<"personnel_monthly" | "machinery_light" | "machinery_heavy">("personnel_monthly");
  const [impBusy, setImpBusy] = useState(false);

  useEffect(() => {
    setSetForm({ ...data.settings });
  }, [data.settings]);

  useEffect(() => {
    if (jumpAlertsNonce) setTab("alerts");
  }, [jumpAlertsNonce]);

  useEffect(() => {
    if (!jumpTabReq) return;
    const validTabs: ManagerTab[] = ["overview", "daily", "pantry", "reports", "monthly", "payroll", "monthlyMachines", "trends", "transfers", "alerts", "personnel", "machines", "supervisors", "locks", "settings"];
    if (validTabs.includes(jumpTabReq.tab as ManagerTab)) {
      setTab(jumpTabReq.tab as ManagerTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTabReq]);

  const isMonthLocked = Boolean(data.monthStates.find((m) => m.monthKey === data.viewMonthKey)?.isLocked);
  const openAlerts = data.alerts.filter((a) => a.alertStatus !== "done").length;
  const pendingTr = getPendingTransfersCount(data.transfers);
  const { jy, jm } = parseMonthKey(data.viewMonthKey);

  // Dashboard stats & offline SVG charts
  const activeW = data.workers.filter((w) => w.status !== "inactive");
  const activeUnits = data.units.filter((u) => u.status !== "inactive");
  const todayKey = data.liveDays[0]?.key || "";
  const yestKey = data.liveDays[1]?.key || "";
  const subCnt = activeUnits.filter((u) => data.submissions.some((s) => s.unitId === u.id && s.dateKey === todayKey)).length;

  const todayAttMap = useMemo(() => {
    const m = new Map<string, { status: string; overtime: number }>();
    for (const r of data.attendance) {
      if (r.dateKey === todayKey) m.set(r.workerId, { status: r.status, overtime: r.overtime });
    }
    return m;
  }, [data.attendance, todayKey]);

  const yestAttMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of data.attendance) {
      if (r.dateKey === yestKey) m.set(r.workerId, r.status);
    }
    return m;
  }, [data.attendance, yestKey]);

  let totOt = 0;
  let totPres = 0;
  let totAbs = 0;
  let totLv = 0;
  for (const w of activeW) {
    const r = todayAttMap.get(w.id);
    if (!r || r.status === "present" || r.status === "mission") totPres++;
    else if (r.status === "absent") totAbs++;
    else if (r.status === "leave") totLv++;
    if (r && r.overtime > 0) totOt += r.overtime;
  }

  const attSetView = new Set(
    data.attendance.filter((a) => a.monthKey === data.viewMonthKey).map((a) => `${a.workerId}__${a.jDay}`)
  );
  let loggedCells = 0;
  const totalPossible = activeW.length * Math.max(1, data.currentMonthDay);
  for (const w of activeW) {
    for (let d = 1; d <= data.currentMonthDay; d++) {
      if (attSetView.has(`${w.id}__${d}`)) loggedCells++;
    }
  }
  const readiness = totalPossible > 0 ? Math.round((loggedCells / totalPossible) * 100) : 0;

  // 14-day attendance bars
  const trendBars = useMemo(() => {
    const endD = data.currentMonthDay;
    const startD = Math.max(1, endD - 13);
    const out: { day: number; val: number; hol: boolean }[] = [];
    const byDay = new Map<number, number>();
    for (const r of data.attendance) {
      if (r.monthKey !== data.viewMonthKey) continue;
      if (r.status === "present" || r.status === "mission") {
        byDay.set(r.jDay, (byDay.get(r.jDay) || 0) + 1);
      }
    }
    for (let d = startD; d <= endD; d++) {
      out.push({ day: d, val: byDay.get(d) || 0, hol: isHolidayOrFriday(jy, jm, d, data.customHolidays) });
    }
    return out;
  }, [data.attendance, data.viewMonthKey, data.currentMonthDay, jy, jm, data.customHolidays]);
  const maxBar = Math.max(1, ...trendBars.map((b) => b.val));

  // Fleet status donut (includes leave + rented/company split)
  const machStats = useMemo(() => {
    const activeMachines = data.machines.filter((m) => m.status !== "inactive");
    const todayLogs = new Map(data.machineLogs.filter((l) => l.dateKey === todayKey).map((l) => [l.machineId, l.status]));
    let active = 0, standby = 0, leave = 0, breakdown = 0, rented = 0, company = 0;
    for (const m of activeMachines) {
      if (m.ownershipType === "RENTED") rented++;
      else company++;
      const st = todayLogs.get(m.id) || "active";
      if (st === "active") active++;
      else if (st === "standby") standby++;
      else if (st === "leave") leave++;
      else breakdown++;
    }
    return { total: activeMachines.length, active, standby, leave, breakdown, rented, company };
  }, [data.machines, data.machineLogs, todayKey]);

  // Today vs Yesterday diffs
  const diffs = activeW
    .map((w) => {
      const ts = todayAttMap.get(w.id)?.status || "present";
      const ys = yestAttMap.get(w.id) || "present";
      return ts !== ys ? { w, from: ys, to: ts } : null;
    })
    .filter(Boolean) as { w: WorkerDTO; from: string; to: string }[];
  const stFa: Record<string, string> = { present: "حاضر", absent: "غایب", leave: "مرخصی", mission: "مأموریت", settled: "تسویه" };

  async function toggleMonthLock() {
    if (!isMonthLocked) {
      onOpenChecklist();
      return;
    }
    const res = await fetch(`/api/months/${encodeURIComponent(data.viewMonthKey)}/lock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locked: false, reason: "بازگشایی ماه توسط مدیر سایت" }),
    });
    if (res.ok) {
      onToast(`قفل ماه ${getMonthTitleFa(data.viewMonthKey)} بازگشایی شد.`, "ok");
      await onRefresh();
    } else {
      const out = await res.json().catch(() => ({}));
      onToast(out.error || "خطا در بازگشایی ماه.", "warn");
    }
  }

  async function setActiveMonth() {
    const res = await fetch("/api/months/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ monthKey: data.viewMonthKey }),
    });
    if (res.ok) {
      onToast(`ماه فعال سرپرستان روی ${getMonthTitleFa(data.viewMonthKey)} تنظیم شد.`, "ok");
      await onRefresh();
    } else {
      const out = await res.json().catch(() => ({}));
      onToast(out.error || "خطا در تغییر ماه فعال.", "warn");
    }
  }

  async function saveSettings(patch: Record<string, unknown>, msg: string) {
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const out = await res.json();
    if (!res.ok) onToast(out.error || "خطا در ذخیره", "warn");
    else {
      onToast(msg, "ok");
      await onRefresh();
    }
  }

  const pendingUnlockReqs = (data.unlockRequests || []).filter((r) => r.status === "pending").length;
  const tabs: { key: ManagerTab; label: string; icon: React.ReactNode }[] = [
    { key: "overview", label: "داشبورد", icon: <Shield size={13} /> },
    { key: "daily", label: "ثبت روزانه کل کارگاه", icon: <CheckCircle2 size={13} /> },
    { key: "pantry", label: "آبدارخانه", icon: <Utensils size={13} /> },
    { key: "reports", label: "گزارشات جامع", icon: <FileBarChart2 size={13} /> },
    { key: "monthly", label: "ماهانه نفرات", icon: <Grid3X3 size={13} /> },
    { key: "payroll", label: "حقوق و اداری", icon: <Wallet size={13} /> },
    { key: "monthlyMachines", label: "ماهانه ماشین‌آلات", icon: <Truck size={13} /> },
    { key: "trends", label: "روند و مقایسه ماهانه", icon: <TrendingUp size={13} /> },
    { key: "transfers", label: `جابه‌جایی (${toFa(pendingTr)})`, icon: <ArrowLeftRight size={13} /> },
    { key: "alerts", label: `هشدارها (${toFa(openAlerts)})`, icon: <Bell size={13} /> },
    { key: "personnel", label: "نفرات", icon: <UserPlus size={13} /> },
    { key: "supervisors", label: "واحدها و کاربران", icon: <HardHat size={13} /> },
    { key: "locks", label: `قفل و درخواست (${toFa(pendingUnlockReqs)})`, icon: <Lock size={13} /> },
    { key: "settings", label: "تنظیمات", icon: <Settings size={13} /> },
  ];

  const ymPrefix = `${jy}/${pad2(jm)}/`;
  const joinedThisMonth = data.workers.filter((w) => w.startDate && w.startDate.startsWith(ymPrefix));
  const exitedThisMonth = data.workers.filter((w) => w.status === "inactive" && w.exitDate && w.exitDate.startsWith(ymPrefix));

  const customHolidaysInView = data.customHolidays.filter((h) => h.monthKey === data.viewMonthKey);
  const filteredPersonnel = data.workers.filter((w) => {
    if (persStatus === "active" && w.status === "inactive") return false;
    if (persStatus === "inactive" && w.status !== "inactive") return false;
    if (persUnit !== "all" && w.unitId !== persUnit) return false;
    if (persEmpType !== "all" && w.empType !== persEmpType) return false;
    const q = persSearch.trim().toLowerCase();
    if (q && !`${w.fullName} ${w.code} ${w.role}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      {!onChangeTab && (
      <div className="sub-tabs-scroll no-print">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`sub-tab ${tab === t.key ? "active" : ""}`}
            onClick={() => setTab(t.key)}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>
      )}

      {/* DAILY ALL-UNITS ENTRY TAB (Unified inside Manager Panel) */}
      {tab === "daily" && (
        <SupervisorView
          data={data}
          isManagerPreview={true}
          onRefresh={onRefresh}
          onQueueOffline={onQueueOffline}
          onToast={onToast}
          onOpenWorkerReport={onOpenWorkerReport}
          onOpenBatchPrint={(w, u) => onOpenBatchPrint?.(w, u)}
          onOpenMachineReport={onOpenMachineReport}
          onOpenOfficialMehr={onOpenOfficialMehr}
          onOpenUnlockRequest={(u, dk, lbl, sc) => onOpenUnlockRequest?.(u, dk, lbl, sc)}
          onAddMachine={(cat) => onAddMachine(cat)}
          onEditMachine={onEditMachine}
          onOpenNewTransfer={onOpenNewTransfer}
          onOpenNewBundle={onOpenNewBundle}
          onOpenGuestWorker={(u, dk) => onOpenGuestWorker?.(u, dk)}
          onOpenGuestMachine={(u, dk) => onOpenGuestMachine?.(u, dk)}
        />
      )}

      {/* PANTRY TAB (Unified inside Manager Panel) */}
      {tab === "pantry" && <PantryView data={data} onToast={onToast} />}

      {/* UNIFIED REPORTS HUB (Pantry + Personnel + Machinery) */}
      {tab === "reports" && (
        <ReportsHubPanel
          data={data}
          onSwitchMonth={onSwitchMonth}
          onJumpTab={setTab}
          onOpenOfficialMehr={onOpenOfficialMehr}
          onOpenOfficialMordad={onOpenOfficialMordad}
        />
      )}

      {/* OVERVIEW TAB */}
      {tab === "overview" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {/* Anbar-Nasr Executive Hero Banner */}
          <section className="rounded-3xl bg-gradient-to-l from-[#0a1628] via-[#102947] to-[#07111f] text-white p-5 sm:p-6 shadow-xl relative overflow-hidden no-print">
            <div className="pointer-events-none absolute inset-0 bg-industrial-grid" />
            <div className="pointer-events-none absolute -top-16 -left-16 w-64 h-64 rounded-full bg-sky-500/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-16 -right-16 w-64 h-64 rounded-full bg-amber-500/15 blur-3xl" />

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] text-amber-300 font-semibold">
                  <Shield className="w-3.5 h-3.5" />
                  خوش آمدید، {data.user.fullName} • {getMonthTitleFa(data.viewMonthKey)}
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold m-0">
                  داشبورد اجرایی کارکرد و ماشین‌آلات
                </h2>
                <p className="text-xs text-slate-300 m-0">
                  نفرات انسانی: <strong className="text-emerald-300">{toFa(data.meta.workersCount)}</strong> نفر ·
                  ماشین‌آلات: <strong className="text-amber-300">{toFa(data.meta.machinesCount)}</strong> دستگاه (
                  {toFa(data.meta.rentedMachinesCount)} استیجاری، {toFa(data.meta.companyMachinesCount)} شرکتی) ·{" "}
                  {toFa(activeUnits.length)} واحد فعال
                </p>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                {isMonthLocked && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold">
                    <Lock className="w-3.5 h-3.5" /> تأیید و قفل نهایی ماه
                  </span>
                )}
                <button
                  type="button"
                  onClick={toggleMonthLock}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-lg transition cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {isMonthLocked ? "بازگشایی ماه" : "قفل نهایی ماه"}
                </button>
              </div>
            </div>

            <div className="relative z-10 mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[200px]">
                <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                  <span>شاخص آمادگی بستن ماه</span>
                  <strong className="text-amber-300">{toFa(readiness)}٪</strong>
                </div>
                <div className="h-2 rounded-full bg-white/15 overflow-hidden">
                  <div className="h-full bg-gradient-to-l from-amber-400 via-sky-400 to-emerald-400 rounded-full transition-all" style={{ width: `${readiness}%` }} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                {onOpenSendNotification && (
                  <button
                    type="button"
                    onClick={onOpenSendNotification}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer shadow"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    ارسال اعلان به سرپرستان
                  </button>
                )}
                {data.transfers.filter((t) => t.status === "active").length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab("transfers")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    جابه‌جایی فعال: {toFa(data.transfers.filter((t) => t.status === "active").length)}
                  </button>
                )}
                {data.viewMonthKey !== data.settings.activeMonthKey && (
                  <button
                    type="button"
                    onClick={() => setActiveMonth()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    تعیین به‌عنوان ماه فعال
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* 2 Balanced Equal-Height Main Cards: Personnel Status + Machinery Fleet Status */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card 1: Personnel Status */}
            <div className="card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between">
                <div className="font-extrabold text-base flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 text-white flex items-center justify-center shadow">
                    <Users className="w-5 h-5" />
                  </div>
                  وضعیت نفرات (امروز)
                </div>
                <button type="button" onClick={() => setTab("daily")} className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer">
                  ثبت روز ←
                </button>
              </div>
              {(() => {
                const wt = Math.max(1, activeW.length);
                const p1 = (totPres / wt) * 100;
                const p2 = (totLv / wt) * 100;
                const p3 = (totAbs / wt) * 100;
                return (
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <svg viewBox="0 0 36 36" className="w-28 h-28 shrink-0">
                      <circle cx="18" cy="18" r="15.915" fill="none" stroke="#E2E8F0" strokeWidth="3.8" />
                      <circle cx="18" cy="18" r="15.915" fill="none" stroke="#047857" strokeWidth="3.8" strokeDasharray={`${p1} ${100 - p1}`} strokeDashoffset="25" />
                      <circle cx="18" cy="18" r="15.915" fill="none" stroke="#D97706" strokeWidth="3.8" strokeDasharray={`${p2} ${100 - p2}`} strokeDashoffset={25 - p1} />
                      <circle cx="18" cy="18" r="15.915" fill="none" stroke="#DC2626" strokeWidth="3.8" strokeDasharray={`${p3} ${100 - p3}`} strokeDashoffset={25 - p1 - p2} />
                      <text x="18" y="19.5" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="var(--text)">
                        {toFa(activeW.length)}
                      </text>
                      <text x="18" y="25" textAnchor="middle" fontSize="3.4" fontWeight="700" fill="var(--text-sec)">
                        نفر فعال
                      </text>
                    </svg>
                    <div className="grid grid-cols-2 gap-2.5 flex-1 w-full">
                      <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 px-3 py-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">حاضر</span>
                        <strong className="text-lg font-black text-emerald-700 dark:text-emerald-400">{toFa(totPres)}</strong>
                      </div>
                      <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-3 py-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-amber-800 dark:text-amber-300">مرخصی</span>
                        <strong className="text-lg font-black text-amber-700 dark:text-amber-400">{toFa(totLv)}</strong>
                      </div>
                      <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 px-3 py-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-rose-800 dark:text-rose-300">غایب</span>
                        <strong className="text-lg font-black text-rose-600 dark:text-rose-400">{toFa(totAbs)}</strong>
                      </div>
                      <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3 py-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">کل فعال</span>
                        <strong className="text-lg font-black text-slate-900 dark:text-white">{toFa(activeW.length)}</strong>
                      </div>
                    </div>
                  </div>
                );
              })()}
              <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 pt-2.5 border-t border-slate-200 dark:border-slate-700">
                <span>ثبت نهایی واحدها: <strong className="text-slate-900 dark:text-white">{toFa(subCnt)} / {toFa(activeUnits.length)}</strong></span>
                <button type="button" onClick={() => setTab("alerts")} className="font-extrabold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer">
                  هشدارهای باز: {toFa(openAlerts)}
                </button>
              </div>
            </div>

            {/* Card 2: Machinery Fleet Status */}
            <div className="card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between">
                <div className="font-extrabold text-base flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shadow">
                    <Truck className="w-5 h-5" />
                  </div>
                  وضعیت ناوگان ماشین‌آلات (امروز)
                </div>
                <button type="button" onClick={() => setTab("monthlyMachines")} className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer">
                  ماتریس ←
                </button>
              </div>
              {(() => {
                const mt = Math.max(1, machStats.total);
                const c1 = (machStats.active / mt) * 100;
                const c2 = (machStats.standby / mt) * 100;
                const c3 = (machStats.leave / mt) * 100;
                const c4 = (machStats.breakdown / mt) * 100;
                return (
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <svg viewBox="0 0 36 36" className="w-28 h-28 shrink-0">
                      <circle cx="18" cy="18" r="15.915" fill="none" stroke="#E2E8F0" strokeWidth="3.8" />
                      <circle cx="18" cy="18" r="15.915" fill="none" stroke="#047857" strokeWidth="3.8" strokeDasharray={`${c1} ${100 - c1}`} strokeDashoffset="25" />
                      <circle cx="18" cy="18" r="15.915" fill="none" stroke="#D97706" strokeWidth="3.8" strokeDasharray={`${c2} ${100 - c2}`} strokeDashoffset={25 - c1} />
                      <circle cx="18" cy="18" r="15.915" fill="none" stroke="#7C3AED" strokeWidth="3.8" strokeDasharray={`${c3} ${100 - c3}`} strokeDashoffset={25 - c1 - c2} />
                      <circle cx="18" cy="18" r="15.915" fill="none" stroke="#B91C1C" strokeWidth="3.8" strokeDasharray={`${c4} ${100 - c4}`} strokeDashoffset={25 - c1 - c2 - c3} />
                      <text x="18" y="19.5" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="var(--text)">
                        {toFa(machStats.total)}
                      </text>
                      <text x="18" y="25" textAnchor="middle" fontSize="3.4" fontWeight="700" fill="var(--text-sec)">
                        دستگاه
                      </text>
                    </svg>
                    <div className="grid grid-cols-2 gap-2.5 flex-1 w-full">
                      <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 px-3 py-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">فعال</span>
                        <strong className="text-lg font-black text-emerald-700 dark:text-emerald-400">{toFa(machStats.active)}</strong>
                      </div>
                      <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-3 py-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-amber-800 dark:text-amber-300">استندبای</span>
                        <strong className="text-lg font-black text-amber-700 dark:text-amber-400">{toFa(machStats.standby)}</strong>
                      </div>
                      <div className="rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200/80 dark:border-violet-800/60 px-3 py-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-violet-800 dark:text-violet-300">مرخصی</span>
                        <strong className="text-lg font-black text-violet-700 dark:text-violet-400">{toFa(machStats.leave)}</strong>
                      </div>
                      <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 px-3 py-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-rose-800 dark:text-rose-300">خراب</span>
                        <strong className="text-lg font-black text-rose-600 dark:text-rose-400">{toFa(machStats.breakdown)}</strong>
                      </div>
                    </div>
                  </div>
                );
              })()}
              <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 pt-2.5 border-t border-slate-200 dark:border-slate-700">
                <span>استیجاری: <strong className="text-slate-900 dark:text-white">{toFa(machStats.rented)}</strong> دستگاه</span>
                <span>شرکتی: <strong className="text-slate-900 dark:text-white">{toFa(machStats.company)}</strong> دستگاه</span>
              </div>
            </div>
          </div>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "8px" }}>
              <HardHat size={15} /> تابلوی وضعیت روزانه {toFa(activeUnits.length)} واحد سازمانی فعال (امروز)
            </div>
            <div className="table-wrap">
              <table className="readiness-table">
                <thead>
                  <tr>
                    <th className="text-right">واحد</th>
                    <th>سرپرست</th>
                    <th>فعال</th>
                    <th>حاضر</th>
                    <th>غایب</th>
                    <th>مرخصی</th>
                    <th>اضافه‌کاری</th>
                    <th>ماشین‌آلات</th>
                    <th>وضعیت ثبت</th>
                    <th>اقدام سریع</th>
                  </tr>
                </thead>
                <tbody>
                  {data.units.map((u) => {
                    const uw = activeW.filter((w) => w.unitId === u.id);
                    const um = data.machines.filter((m) => m.unitId === u.id);
                    const sub = data.submissions.find((s) => s.unitId === u.id && s.dateKey === todayKey);
                    let pr = 0, ab = 0, lv = 0, ot = 0;
                    for (const w of uw) {
                      const r = todayAttMap.get(w.id);
                      if (!r || r.status === "present" || r.status === "mission") pr++;
                      else if (r.status === "absent") ab++;
                      else if (r.status === "leave") lv++;
                      if (r && r.overtime > 0) ot += r.overtime;
                    }
                    const brk = um.filter((m) => data.machineLogs.find((l) => l.machineId === m.id && l.dateKey === todayKey)?.status === "breakdown").length;
                    return (
                      <tr key={u.id}>
                        <td className="text-right"><strong>{u.name}</strong></td>
                        <td>{u.supervisorName}</td>
                        <td>{toFa(uw.length)}</td>
                        <td style={{ color: "#047857", fontWeight: 700 }}>{toFa(pr)}</td>
                        <td style={{ color: ab > 0 ? "#DC2626" : "#64748B", fontWeight: ab > 0 ? 700 : 400 }}>{toFa(ab)}</td>
                        <td style={{ color: lv > 0 ? "#B45309" : "#64748B" }}>{toFa(lv)}</td>
                        <td>{toFa(ot)} س</td>
                        <td>{toFa(um.length)}{brk > 0 ? <span style={{ color: "#DC2626" }}> ({toFa(brk)} خراب)</span> : ""}</td>
                        <td>
                          {sub ? (
                            <span className="badge ok"><CheckCircle2 size={11} /> ثبت‌شده</span>
                          ) : (
                            <span className="badge warn">در انتظار</span>
                          )}
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <button type="button" className="micro-btn" onClick={() => onAllocateUnit(u)}>تخصیص</button>{" "}
                          <button type="button" className="micro-btn" onClick={() => { setPersUnit(u.id); setTab("personnel"); }}>نفرات</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "6px" }}>
              <ArrowLeftRight size={14} /> تغییرات وضعیت امروز نسبت به دیروز ({toFa(diffs.length)} نفر)
            </div>
            {!diffs.length ? (
              <div className="wcard-sub">تغییر وضعیتی نسبت به دیروز ثبت نشده است.</div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                {diffs.slice(0, 18).map((df) => (
                  <span
                    key={df.w.id}
                    className={`badge ${df.to === "absent" ? "err" : df.to === "leave" ? "leave" : df.to === "present" ? "ok" : "info"}`}
                  >
                    {df.w.fullName}: {stFa[df.from] || df.from} ← {stFa[df.to] || df.to}
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "monthly" && (
        <PersonnelMatrix
          workers={data.workers}
          units={data.units}
          attendance={data.attendance}
          viewMonthKey={data.viewMonthKey}
          currentMonthDay={data.currentMonthDay}
          stdHours={data.settings.standardShiftHours}
          monthLocked={isMonthLocked}
          allowLockedEdit={true}
          isHr={false}
          customHolidays={data.customHolidays}
          settings={data.settings}
          onEditCell={onEditAttCell}
          attendanceComments={data.attendanceComments}
          onOpenCellComments={onOpenCellComments}
          onOpenOfficialMehr={onOpenOfficialMehr}
          onOpenWorkerReport={(wid) => { const w = data.workers.find((x) => x.id === wid); if (w) onOpenWorkerReport(w); }}
          onOpenWorkerLifetime={onOpenWorkerLifetime}
        />
      )}

      {tab === "payroll" && (
        <PayrollSummaryPanel
          workers={data.workers}
          units={data.units}
          attendance={data.attendance}
          workerMonthlyPayrolls={data.workerMonthlyPayrolls}
          workerRateHistory={data.workerRateHistory}
          viewMonthKey={data.viewMonthKey}
          stdHours={data.settings.standardShiftHours}
          customHolidays={data.customHolidays}
          settings={data.settings}
          monthLocked={isMonthLocked}
          onOpenOfficialMordad={onOpenOfficialMordad}
          onOpenWorkerLifetime={onOpenWorkerLifetime}
          onOpenDeductions={onOpenDeductions}
          onOpenPayslip={onOpenPayslip}
          onRefresh={onRefresh}
          onToast={onToast}
          attendanceComments={data.attendanceComments}
          canApplyComments={true}
        />
      )}

      {tab === "monthlyMachines" && (
        <MachineryMatrix
          machines={data.machines}
          units={data.units}
          machineLogs={data.machineLogs}
          machineMonthlyMeta={data.machineMonthlyMeta}
          machineRateHistory={data.machineRateHistory}
          viewMonthKey={data.viewMonthKey}
          currentMonthDay={data.currentMonthDay}
          monthLocked={isMonthLocked}
          allowLockedEdit={true}
          isHr={false}
          customHolidays={data.customHolidays}
          settings={data.settings}
          onAddMachine={onAddMachine}
          onEditMachine={onEditMachine}
          onEditCell={onEditMachCell}
          onEditMonthlyMeta={onEditMachMeta}
          onDeleteMachine={async (m) => {
            if (!window.confirm(`آیا از حذف «${m.type} (${m.code})» مطمئن هستید؟ (فقط دستگاه‌های بدون سابقه کارکرد حذف می‌شوند)`)) return;
            const res = await fetch(`/api/machines/${encodeURIComponent(m.id)}`, { method: "DELETE" });
            const out = await res.json();
            if (!res.ok) onToast(out.error || "خطا", "warn");
            else { onToast("دستگاه حذف شد.", "ok"); await onRefresh(); }
          }}
          onOpenMachineReport={(mid) => { const m = data.machines.find((x) => x.id === mid); if (m) onOpenMachineReport(m); }}
          onOpenMachineLifetime={onOpenMachineLifetime}
        />
      )}

      {tab === "trends" && <TrendsPanel workers={data.allWorkersLite} onOpenWorkerLifetime={onOpenWorkerLifetime} />}

      {tab === "transfers" && (
        <TransfersPanel
          role="MANAGER"
          transferPolicy={data.settings.transferPolicy}
          transfers={data.transfers}
          bundles={data.bundles}
          units={data.units}
          allWorkersLite={data.allWorkersLite}
          allMachinesLite={data.allMachinesLite}
          onActionTransfer={async (id, action) => {
            const res = await fetch(`/api/transfers/${encodeURIComponent(id)}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action }),
            });
            const out = await res.json();
            if (!res.ok) onToast(out.error || "خطا", "warn");
            else { onToast("وضعیت جابه‌جایی به‌روز شد.", "ok"); await onRefresh(); }
          }}
          onOpenNewTransfer={onOpenNewTransfer}
          onOpenNewBundle={onOpenNewBundle}
          onDeleteBundle={async (id) => {
            await fetch(`/api/bundles/${encodeURIComponent(id)}`, { method: "DELETE" });
            onToast("اکیپ حذف شد.", "ok");
            await onRefresh();
          }}
        />
      )}

      {tab === "alerts" && (
        <AlertsPanel
          alerts={data.alerts}
          onBulkDone={async () => {
            onToast("همه هشدارها خوانده و بسته شدند.", "ok");
            await onRefresh();
          }}
          onUpdateAlert={async (id, status, note) => {
            await fetch(`/api/alerts/${encodeURIComponent(id)}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status, note }),
            });
            onToast("وضعیت هشدار ثبت شد.", "ok");
            await onRefresh();
          }}
        />
      )}

      {/* PERSONNEL CRUD TAB */}
      {tab === "personnel" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <section className="card card-navy-top" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <div className="row-flex">
              <div className="section-title">
                <UserPlus size={16} /> اضافه و کسر نفرات ({toFa(filteredPersonnel.length)} نفر)
              </div>
              <button type="button" className="btn-amber" onClick={onAddWorker}>
                <Plus size={14} /> افزودن نیرو
              </button>
            </div>
            <div className="row-flex">
              <div className="search-wrap">
                <span className="search-ico"><Search size={14} /></span>
                <input className="search-input" placeholder="جستجو نام، کد یا سمت..." value={persSearch} onChange={(e) => setPersSearch(e.target.value)} />
              </div>
              <select className="field-select" style={{ width: "auto", minWidth: "160px" }} value={persUnit} onChange={(e) => setPersUnit(e.target.value)}>
                <option value="all">همه واحدها</option>
                {data.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
            <div className="filter-pills">
              {(["active", "inactive", "all"] as const).map((st) => (
                <button key={st} type="button" className={`filter-pill ${persStatus === st ? "active" : ""}`} onClick={() => setPersStatus(st)}>
                  {st === "active" ? "فعال" : st === "inactive" ? "کسرشده" : "همه"}
                </button>
              ))}
              <span style={{ width: "1px", background: "var(--border-strong)", height: "18px", margin: "0 4px" }} />
              {["all", "پرسنل", "نظارت", "مشاور", "کرمان"].map((et) => (
                <button key={et} type="button" className={`filter-pill ${persEmpType === et ? "active" : ""}`} onClick={() => setPersEmpType(et)}>
                  {et === "all" ? "همه انواع" : et}
                </button>
              ))}
              <div style={{ marginRight: "auto", display: "flex", gap: "5px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`filter-pill ${persViewMode === "table" ? "active" : ""}`}
                  onClick={() => setPersViewMode("table")}
                >
                  جدول فشرده
                </button>
                <button
                  type="button"
                  className={`filter-pill ${persViewMode === "cards" ? "active" : ""}`}
                  onClick={() => setPersViewMode("cards")}
                >
                  نمای کارتی
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "3px 8px", fontSize: "11px" }}
                  onClick={() => setSelWorkers(new Set(filteredPersonnel.map((w) => w.id)))}
                >
                  انتخاب همه ({toFa(filteredPersonnel.length)})
                </button>
              </div>
            </div>
          </section>

          {persViewMode === "table" ? (
            <div className="matrix-scroll">
              <table className="compact-table">
                <thead>
                  <tr>
                    <th style={{ width: "30px" }}>
                      <input
                        type="checkbox"
                        checked={filteredPersonnel.length > 0 && filteredPersonnel.every((w) => selWorkers.has(w.id))}
                        onChange={(e) => {
                          if (e.target.checked) setSelWorkers(new Set(filteredPersonnel.map((w) => w.id)));
                          else setSelWorkers(new Set());
                        }}
                      />
                    </th>
                    <th>کد</th>
                    <th className="text-right">نام و نام خانوادگی</th>
                    <th>سمت</th>
                    <th>نوع</th>
                    <th>واحد</th>
                    <th>وضعیت</th>
                    <th>عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPersonnel.map((w) => {
                    const u = data.units.find((x) => x.id === w.unitId);
                    const inact = w.status === "inactive";
                    const isChecked = selWorkers.has(w.id);
                    return (
                      <tr key={w.id} className={`${isChecked ? "is-selected" : ""} ${inact ? "is-inactive" : ""}`}>
                        <td>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() =>
                              setSelWorkers((prev) => {
                                const n = new Set(prev);
                                if (n.has(w.id)) n.delete(w.id);
                                else n.add(w.id);
                                return n;
                              })
                            }
                          />
                        </td>
                        <td>{toFa(w.code)}</td>
                        <td className="text-right"><strong>{w.fullName}</strong></td>
                        <td>{w.role}</td>
                        <td><span className="badge navy" style={{ fontSize: "9.5px", padding: "1px 5px" }}>{w.empType}</span></td>
                        <td>{u?.name || "—"}</td>
                        <td><span className={`badge ${inact ? "err" : "ok"}`} style={{ fontSize: "9.5px", padding: "1px 5px" }}>{inact ? "کسرشده" : "فعال"}</span></td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <button type="button" className="micro-btn" onClick={() => onOpenWorkerLifetime(w.id)}>پرونده</button>{" "}
                          <button type="button" className="micro-btn" onClick={() => onOpenWorkerReport(w)}>کارت</button>{" "}
                          <button type="button" className="micro-btn" onClick={() => onEditWorker(w)}>ویرایش</button>{" "}
                          {inact ? (
                            <button
                              type="button"
                              className="micro-btn"
                              style={{ background: "#ECFDF5", color: "#047857" }}
                              onClick={async () => {
                                await fetch(`/api/workers/${encodeURIComponent(w.id)}`, {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ status: "active", exitDate: "", exitReason: "" }),
                                });
                                onToast(`${w.fullName} مجدداً فعال شد.`, "ok");
                                await onRefresh();
                              }}
                            >
                              بازگشت
                            </button>
                          ) : (
                            <button type="button" className="micro-btn" style={{ color: "#B91C1C" }} onClick={() => onExitWorker(w)}>کسر</button>
                          )}{" "}
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ display: "inline-flex", width: "22px", height: "22px", verticalAlign: "middle" }}
                            title="حذف (فقط در صورت نداشتن سابقه)"
                            onClick={async () => {
                              if (!window.confirm(`آیا از حذف «${w.fullName}» مطمئن هستید؟`)) return;
                              const res = await fetch(`/api/workers/${encodeURIComponent(w.id)}`, { method: "DELETE" });
                              const out = await res.json();
                              if (!res.ok) onToast(out.error || "خطا", "warn");
                              else { onToast("نیرو حذف شد.", "ok"); await onRefresh(); }
                            }}
                          >
                            <Trash2 size={11} color="#DC2626" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
          <div className="list-grid cols-2">
            {filteredPersonnel.map((w) => {
              const u = data.units.find((x) => x.id === w.unitId);
              const inact = w.status === "inactive";
              const isChecked = selWorkers.has(w.id);
              return (
                <article key={w.id} className={`wcard ${inact ? "inactive-card" : "st-present"} ${isChecked ? "selected" : ""}`}>
                  <div className="wcard-head">
                    <div className="wcard-id">
                      <input
                        type="checkbox"
                        className="wcard-check"
                        checked={isChecked}
                        onChange={() =>
                          setSelWorkers((prev) => {
                            const n = new Set(prev);
                            if (n.has(w.id)) n.delete(w.id);
                            else n.add(w.id);
                            return n;
                          })
                        }
                      />
                      <div>
                        <div className="wcard-name">
                          {w.fullName}{" "}
                          <span className={`badge ${inact ? "err" : "ok"}`}>{inact ? "کسرشده" : "فعال"}</span>{" "}
                          <span className="badge navy">{w.empType}</span>
                        </div>
                        <div className="wcard-sub">
                          کد {toFa(w.code)} · {w.role} · {u?.name || "—"}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "5px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                    <button type="button" className="btn-secondary" style={{ padding: "4px 8px", fontSize: "11px" }} onClick={() => onOpenWorkerLifetime(w.id)}>پرونده کامل</button>
                    <button type="button" className="btn-secondary" style={{ padding: "4px 8px", fontSize: "11px" }} onClick={() => onOpenWorkerReport(w)}>کارت تکی</button>
                    <button type="button" className="btn-secondary" style={{ padding: "4px 8px", fontSize: "11px" }} onClick={() => onEditWorker(w)}>ویرایش</button>
                    {inact ? (
                      <button
                        type="button"
                        className="btn-bulk"
                        style={{ padding: "4px 8px", fontSize: "11px" }}
                        onClick={async () => {
                          await fetch(`/api/workers/${encodeURIComponent(w.id)}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ status: "active", exitDate: "", exitReason: "" }),
                          });
                          onToast(`${w.fullName} مجدداً فعال شد.`, "ok");
                          await onRefresh();
                        }}
                      >
                        بازگشت به کار
                      </button>
                    ) : (
                      <button type="button" className="btn-danger" style={{ padding: "4px 8px", fontSize: "11px" }} onClick={() => onExitWorker(w)}>
                        کسر نیرو
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      title="حذف (فقط در صورت نداشتن سابقه کارکرد)"
                      onClick={async () => {
                        if (!window.confirm(`آیا از حذف «${w.fullName}» مطمئن هستید؟ (فقط نیروهای بدون سابقه کارکرد حذف می‌شوند)`)) return;
                        const res = await fetch(`/api/workers/${encodeURIComponent(w.id)}`, { method: "DELETE" });
                        const out = await res.json();
                        if (!res.ok) onToast(out.error || "خطا", "warn");
                        else { onToast("نیرو حذف شد.", "ok"); await onRefresh(); }
                      }}
                    >
                      <Trash2 size={12} color="#DC2626" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          )}

          {selWorkers.size > 0 && (
            <div className="bulk-bar no-print">
              <div style={{ fontSize: "12.5px", fontWeight: 700 }}>
                {toFa(selWorkers.size)} نفر انتخاب شده‌اند — انتقال گروهی به:
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <select className="field-select" style={{ width: "auto", minWidth: "180px", color: "#0B1220" }} value={selDstUnit} onChange={(e) => setSelDstUnit(e.target.value)}>
                  {data.units.filter((u) => u.status !== "inactive").map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn-amber"
                  onClick={async () => {
                    const res = await fetch("/api/workers/bulk-reassign", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ workerIds: Array.from(selWorkers), toUnitId: selDstUnit }),
                    });
                    const out = await res.json();
                    if (!res.ok) onToast(out.error || "خطا", "warn");
                    else {
                      setSelWorkers(new Set());
                      onToast(`${toFa(out.movedWorkers || out.count)} نفر منتقل شدند.`, "ok");
                      await onRefresh();
                    }
                  }}
                >
                  اعمال انتقال
                </button>
                <button type="button" className="btn-secondary" onClick={() => setSelWorkers(new Set())}>لغو</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MACHINERY MANAGEMENT CRUD TAB (Mirrors Personnel) */}
      {tab === "machines" && (() => {
        const mq = machMgmtSearch.trim().toLowerCase();
        const filteredMachines = data.machines.filter((m) => {
          if (machMgmtStatus !== "all" && m.status !== machMgmtStatus) return false;
          if (machMgmtUnit !== "all" && m.unitId !== machMgmtUnit) return false;
          if (machMgmtOwn !== "all" && m.ownershipType !== machMgmtOwn) return false;
          if (machMgmtCat !== "all" && m.category !== machMgmtCat) return false;
          if (mq && !`${m.type} ${m.code} ${m.ownerName} ${m.operatorName} ${m.iban || ""}`.toLowerCase().includes(mq)) return false;
          return true;
        });
        const actM = data.machines.filter((m) => m.status !== "inactive").length;
        const exitM = data.machines.filter((m) => m.status === "inactive").length;
        const rentM = data.machines.filter((m) => m.ownershipType === "RENTED" && m.status !== "inactive").length;
        const compM = data.machines.filter((m) => m.ownershipType === "COMPANY" && m.status !== "inactive").length;

        return (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <section className="card card-navy-top" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <div className="row-flex">
                <div className="section-title">
                  <Truck size={16} /> مدیریت جامع ماشین‌آلات — اضافه و کسر ({toFa(filteredMachines.length)} دستگاه)
                </div>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <button type="button" className="btn-secondary" onClick={() => onAddMachine("LIGHT")}>
                    <Plus size={14} /> افزودن سبک
                  </button>
                  <button type="button" className="btn-amber" onClick={() => onAddMachine("HEAVY")}>
                    <Plus size={14} /> افزودن سنگین
                  </button>
                </div>
              </div>

              <div className="kpi-grid">
                <div className="kpi-card"><div className="kpi-label">کل دستگاه‌ها</div><div className="kpi-val">{toFa(data.machines.length)}</div></div>
                <div className="kpi-card k-ok"><div className="kpi-label">فعال</div><div className="kpi-val">{toFa(actM)}</div></div>
                <div className="kpi-card k-err"><div className="kpi-label">تسویه‌شده / خارج</div><div className="kpi-val">{toFa(exitM)}</div></div>
                <div className="kpi-card"><div className="kpi-label">استیجاری فعال</div><div className="kpi-val">{toFa(rentM)}</div></div>
                <div className="kpi-card"><div className="kpi-label">شرکتی فعال</div><div className="kpi-val">{toFa(compM)}</div></div>
              </div>

              <div className="row-flex">
                <div className="search-wrap">
                  <span className="search-ico"><Search size={14} /></span>
                  <input className="search-input" placeholder="جستجو نوع، کد، مالک، راننده یا شبا..." value={machMgmtSearch} onChange={(e) => setMachMgmtSearch(e.target.value)} />
                </div>
                <select className="field-select" style={{ width: "auto", minWidth: "150px" }} value={machMgmtUnit} onChange={(e) => setMachMgmtUnit(e.target.value)}>
                  <option value="all">همه واحدها</option>
                  {data.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
                <select className="field-select" style={{ width: "auto" }} value={machMgmtOwn} onChange={(e) => setMachMgmtOwn(e.target.value as "all" | "RENTED" | "COMPANY")}>
                  <option value="all">همه مالکیت‌ها</option>
                  <option value="RENTED">استیجاری</option>
                  <option value="COMPANY">شرکتی</option>
                </select>
                <select className="field-select" style={{ width: "auto" }} value={machMgmtCat} onChange={(e) => setMachMgmtCat(e.target.value as "all" | "LIGHT" | "HEAVY")}>
                  <option value="all">سبک و سنگین</option>
                  <option value="LIGHT">سبک</option>
                  <option value="HEAVY">سنگین</option>
                </select>
              </div>

              <div className="filter-pills">
                {(["active", "inactive", "all"] as const).map((st) => (
                  <button key={st} type="button" className={`filter-pill ${machMgmtStatus === st ? "active" : ""}`} onClick={() => setMachMgmtStatus(st)}>
                    {st === "active" ? "فعال" : st === "inactive" ? "تسویه‌شده" : "همه"}
                  </button>
                ))}
                <div style={{ marginRight: "auto", display: "flex", gap: "5px", flexWrap: "wrap" }}>
                  <button type="button" className={`filter-pill ${machMgmtView === "table" ? "active" : ""}`} onClick={() => setMachMgmtView("table")}>جدول فشرده</button>
                  <button type="button" className={`filter-pill ${machMgmtView === "cards" ? "active" : ""}`} onClick={() => setMachMgmtView("cards")}>نمای کارتی</button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "3px 8px", fontSize: "11px" }}
                    onClick={() => setSelMachines(new Set(filteredMachines.map((m) => m.id)))}
                  >
                    انتخاب همه ({toFa(filteredMachines.length)})
                  </button>
                </div>
              </div>
            </section>

            {machMgmtView === "table" ? (
              <div className="matrix-scroll">
                <table className="compact-table">
                  <thead>
                    <tr>
                      <th style={{ width: "30px" }}>
                        <input
                          type="checkbox"
                          checked={filteredMachines.length > 0 && filteredMachines.every((m) => selMachines.has(m.id))}
                          onChange={(e) => {
                            if (e.target.checked) setSelMachines(new Set(filteredMachines.map((m) => m.id)));
                            else setSelMachines(new Set());
                          }}
                        />
                      </th>
                      <th>کد</th>
                      <th className="text-right">نوع دستگاه</th>
                      <th>رده / مالکیت</th>
                      <th>مالک / راننده</th>
                      <th>واحد</th>
                      <th>نرخ (ریال)</th>
                      <th>تاریخ ورود / تسویه</th>
                      <th>شبا</th>
                      <th>وضعیت</th>
                      <th>عملیات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMachines.map((m) => {
                      const u = data.units.find((x) => x.id === m.unitId);
                      const inact = m.status === "inactive";
                      const isChecked = selMachines.has(m.id);
                      return (
                        <tr key={m.id} className={`${isChecked ? "is-selected" : ""} ${inact ? "is-inactive" : ""}`} style={inact ? { background: "#fef2f2" } : undefined}>
                          <td>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() =>
                                setSelMachines((prev) => {
                                  const n = new Set(prev);
                                  if (n.has(m.id)) n.delete(m.id);
                                  else n.add(m.id);
                                  return n;
                                })
                              }
                            />
                          </td>
                          <td>{m.code}</td>
                          <td className="text-right"><strong>{m.type}</strong></td>
                          <td>
                            {m.category === "LIGHT" ? "سبک" : "سنگین"} / {m.ownershipType === "RENTED" ? "استیجاری" : "شرکتی"}
                            {m.isKeyHandover && (
                              <span className="badge warn" style={{ marginRight: "4px", fontSize: "9.5px", padding: "1px 5px" }}>
                                سوئیچ تحویل
                              </span>
                            )}
                          </td>
                          <td>{m.ownerName || "—"}{m.operatorName && m.operatorName !== "—" ? ` / ${m.operatorName}` : ""}</td>
                          <td>{u?.name || "—"}</td>
                          <td dir="ltr">{m.unitRate > 0 ? m.unitRate.toLocaleString("en-US") : "—"}</td>
                          <td style={{ fontSize: "10.5px" }}>{m.startDate || "—"}{m.exitDate ? ` ← ${m.exitDate}` : ""}</td>
                          <td dir="ltr" style={{ fontSize: "10px" }}>{m.iban || "—"}</td>
                          <td>
                            <span className={`badge ${inact ? "err" : "ok"}`} style={{ fontSize: "9.5px", padding: "1px 5px" }}>
                              {inact ? "تسویه" : "فعال"}
                            </span>
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <button type="button" className="micro-btn" onClick={() => onOpenMachineLifetime(m.id)}>پرونده</button>{" "}
                            <button type="button" className="micro-btn" onClick={() => onOpenMachineReport(m)}>کارت</button>{" "}
                            <button type="button" className="micro-btn" onClick={() => onEditMachine(m)}>ویرایش</button>{" "}
                            {inact ? (
                              <button
                                type="button"
                                className="micro-btn"
                                style={{ background: "#ECFDF5", color: "#047857" }}
                                onClick={async () => {
                                  await fetch(`/api/machines/${encodeURIComponent(m.id)}`, {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ status: "active", exitDate: "", exitReason: "" }),
                                  });
                                  onToast(`${m.type} (${m.code}) مجدداً فعال شد.`, "ok");
                                  await onRefresh();
                                }}
                              >
                                بازگشت
                              </button>
                            ) : (
                              <button type="button" className="micro-btn" style={{ color: "#B91C1C" }} onClick={() => onExitMachine(m)}>تسویه</button>
                            )}{" "}
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ display: "inline-flex", width: "22px", height: "22px", verticalAlign: "middle" }}
                              title="حذف (فقط در صورت نداشتن سابقه)"
                              onClick={async () => {
                                if (!window.confirm(`آیا از حذف «${m.type} (${m.code})» مطمئن هستید؟`)) return;
                                const res = await fetch(`/api/machines/${encodeURIComponent(m.id)}`, { method: "DELETE" });
                                const out = await res.json();
                                if (!res.ok) onToast(out.error || "خطا", "warn");
                                else { onToast("دستگاه حذف شد.", "ok"); await onRefresh(); }
                              }}
                            >
                              <Trash2 size={11} color="#DC2626" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="list-grid cols-2">
                {filteredMachines.map((m) => {
                  const u = data.units.find((x) => x.id === m.unitId);
                  const inact = m.status === "inactive";
                  const isChecked = selMachines.has(m.id);
                  return (
                    <article key={m.id} className={`wcard ${inact ? "inactive-card" : "st-present"} ${isChecked ? "selected" : ""}`}>
                      <div className="wcard-head">
                        <div className="wcard-id">
                          <input
                            type="checkbox"
                            className="wcard-check"
                            checked={isChecked}
                            onChange={() =>
                              setSelMachines((prev) => {
                                const n = new Set(prev);
                                if (n.has(m.id)) n.delete(m.id);
                                else n.add(m.id);
                                return n;
                              })
                            }
                          />
                          <div>
                            <div className="wcard-name">
                              {m.type} ({m.code}){" "}
                              <span className={`badge ${inact ? "err" : "ok"}`}>{inact ? "تسویه" : "فعال"}</span>{" "}
                              <span className="badge navy">{m.ownershipType === "RENTED" ? "استیجاری" : "شرکتی"}</span>
                              {m.isKeyHandover && <span className="badge warn" style={{ marginRight: "4px" }}>سوئیچ تحویل</span>}
                            </div>
                            <div className="wcard-sub">
                              {m.category === "LIGHT" ? "سبک" : "سنگین"} · مالک: {m.ownerName || "—"} · راننده: {m.operatorName || "—"} · {u?.name || "—"}
                            </div>
                            <div className="wcard-sub">
                              نرخ: {m.unitRate > 0 ? m.unitRate.toLocaleString("en-US") : "—"} ریال · ورود: {m.startDate || "—"}{m.exitDate ? ` · تسویه: ${m.exitDate}` : ""}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: "5px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                        <button type="button" className="btn-secondary" style={{ padding: "4px 8px", fontSize: "11px" }} onClick={() => onOpenMachineLifetime(m.id)}>پرونده</button>
                        <button type="button" className="btn-secondary" style={{ padding: "4px 8px", fontSize: "11px" }} onClick={() => onOpenMachineReport(m)}>کارت</button>
                        <button type="button" className="btn-secondary" style={{ padding: "4px 8px", fontSize: "11px" }} onClick={() => onEditMachine(m)}>ویرایش</button>
                        {inact ? (
                          <button
                            type="button"
                            className="btn-bulk"
                            style={{ padding: "4px 8px", fontSize: "11px" }}
                            onClick={async () => {
                              await fetch(`/api/machines/${encodeURIComponent(m.id)}`, {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ status: "active", exitDate: "", exitReason: "" }),
                              });
                              onToast(`${m.type} (${m.code}) مجدداً فعال شد.`, "ok");
                              await onRefresh();
                            }}
                          >
                            بازگشت به کار
                          </button>
                        ) : (
                          <button type="button" className="btn-danger" style={{ padding: "4px 8px", fontSize: "11px" }} onClick={() => onExitMachine(m)}>
                            تسویه / خروج
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {selMachines.size > 0 && (
              <div className="bulk-bar no-print">
                <div style={{ fontSize: "12.5px", fontWeight: 700 }}>
                  {toFa(selMachines.size)} دستگاه انتخاب شده‌اند — انتقال گروهی به:
                </div>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  <select className="field-select" style={{ width: "auto", minWidth: "180px", color: "#0B1220" }} value={selMachDstUnit} onChange={(e) => setSelMachDstUnit(e.target.value)}>
                    {data.units.filter((u) => u.status !== "inactive").map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn-amber"
                    onClick={async () => {
                      const res = await fetch("/api/machines/bulk-reassign", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ machineIds: Array.from(selMachines), targetUnitId: selMachDstUnit }),
                      });
                      const out = await res.json();
                      if (!res.ok) onToast(out.error || "خطا", "warn");
                      else {
                        setSelMachines(new Set());
                        onToast(`${toFa(out.count)} دستگاه منتقل شدند.`, "ok");
                        await onRefresh();
                      }
                    }}
                  >
                    اعمال انتقال
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => setSelMachines(new Set())}>لغو</button>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* SUPERVISORS, UNITS & USERS TAB */}
      {tab === "supervisors" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <section className="card card-navy-top">
            <div className="row-flex" style={{ marginBottom: "8px" }}>
              <div className="section-title"><HardHat size={16} /> واحدهای سازمانی ({toFa(data.units.length)} واحد)</div>
              <button type="button" className="btn-amber" onClick={onAddUnit}><Plus size={14} /> افزودن واحد</button>
            </div>
            <div className="list-grid cols-2">
              {data.units.map((u) => {
                const cnt = data.workers.filter((w) => w.unitId === u.id && w.status !== "inactive").length;
                const mCnt = data.machines.filter((m) => m.unitId === u.id).length;
                const supUser = (data.users || []).find((usr) => usr.role === "SUPERVISOR" && usr.unitId === u.id && usr.isActive);
                return (
                  <article key={u.id} className={`wcard ${u.status === "inactive" ? "inactive-card" : "st-mission"}`}>
                    <div className="wcard-head">
                      <div>
                        <div className="wcard-name">
                          {u.name} <span className="badge navy">{u.code}</span>{" "}
                          {supUser ? (
                            <span className="badge ok" style={{ fontSize: "9.5px" }}>اکانت: {supUser.username}</span>
                          ) : (
                            <span className="badge warn" style={{ fontSize: "9.5px" }}>بدون اکانت سرپرست</span>
                          )}
                        </div>
                        <div className="wcard-sub">
                          سرپرست: {u.supervisorName} · {toFa(cnt)} نفر فعال · {toFa(mCnt)} دستگاه
                        </div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "5px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                      <button type="button" className="btn-primary" style={{ padding: "4px 9px", fontSize: "11px" }} onClick={() => onAllocateUnit(u)}>
                        <Users size={11} /> تخصیص نفرات و ماشین‌آلات
                      </button>
                      {!supUser && (
                        <button
                          type="button"
                          className="btn-amber"
                          style={{ padding: "4px 8px", fontSize: "11px" }}
                          onClick={() => onAddUser({ role: "SUPERVISOR", unitId: u.id, fullName: u.supervisorName })}
                        >
                          <KeyRound size={11} /> ساخت اکانت
                        </button>
                      )}
                      <button type="button" className="btn-secondary" style={{ padding: "4px 8px", fontSize: "11px" }} onClick={() => onEditUnit(u)}>
                        <Edit2 size={11} /> ویرایش
                      </button>
                      <button
                        type="button"
                        className={u.status === "inactive" ? "btn-bulk" : "btn-danger"}
                        style={{ padding: "4px 8px", fontSize: "11px" }}
                        onClick={async () => {
                          await fetch(`/api/units/${encodeURIComponent(u.id)}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ status: u.status === "inactive" ? "active" : "inactive" }),
                          });
                          await onRefresh();
                        }}
                      >
                        {u.status === "inactive" ? "فعال‌سازی" : "غیرفعال"}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="حذف واحد خالی"
                        onClick={async () => {
                          if (!window.confirm(`آیا از حذف واحد «${u.name}» مطمئن هستید؟`)) return;
                          const res = await fetch(`/api/units/${encodeURIComponent(u.id)}`, { method: "DELETE" });
                          const out = await res.json();
                          if (!res.ok) onToast(out.error || "خطا", "warn");
                          else { onToast("واحد حذف شد.", "ok"); await onRefresh(); }
                        }}
                      >
                        <Trash2 size={12} color="#DC2626" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "7px" }}><ArrowLeftRight size={15} /> جابه‌جایی گروهی نفرات</div>
            <div className="form-grid cols-3">
              <select className="field-select" value={bulkSrc} onChange={(e) => setBulkSrc(e.target.value)}>
                {data.units.map((u) => <option key={u.id} value={u.id}>مبدا: {u.name}</option>)}
              </select>
              <select className="field-select" value={bulkDst} onChange={(e) => setBulkDst(e.target.value)}>
                {data.units.map((u) => <option key={u.id} value={u.id}>مقصد: {u.name}</option>)}
              </select>
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  if (bulkSrc === bulkDst) {
                    onToast("واحد مبدا و مقصد نباید یکی باشند.", "warn");
                    return;
                  }
                  const srcName = data.units.find((u) => u.id === bulkSrc)?.name || bulkSrc;
                  const dstName = data.units.find((u) => u.id === bulkDst)?.name || bulkDst;
                  if (!window.confirm(`آیا از انتقال همه نفرات فعال «${srcName}» به «${dstName}» مطمئن هستید؟`)) return;
                  const res = await fetch("/api/workers/bulk-reassign", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ fromUnitId: bulkSrc, toUnitId: bulkDst }),
                  });
                  const out = await res.json();
                  if (!res.ok) onToast(out.error || "خطا", "warn");
                  else { onToast(`${toFa(out.count)} نفر منتقل شدند.`, "ok"); await onRefresh(); }
                }}
              >
                انتقال همه نفرات فعال
              </button>
            </div>
          </section>

          <section className="card">
            <div className="row-flex" style={{ marginBottom: "8px" }}>
              <div className="section-title"><KeyRound size={15} /> مدیریت حساب‌های کاربری و رمزهای عبور</div>
              <button type="button" className="btn-secondary" onClick={() => onAddUser()}><Plus size={14} /> کاربر جدید</button>
            </div>
            <div className="list-grid cols-2">
              {(data.users || []).map((usr) => (
                <div key={usr.id} className="lock-row">
                  <div>
                    <div className="wcard-name">
                      {usr.fullName}{" "}
                      <span className={`badge ${
                        usr.role === "MANAGER"
                          ? "warn"
                          : usr.role === "SITE_SUPERVISOR"
                          ? "ok"
                          : usr.role === "ADMIN_HR"
                          ? "info"
                          : usr.role === "PANTRY"
                          ? "leave"
                          : "navy"
                      }`}>
                        {usr.role === "MANAGER"
                          ? "مدیر سایت"
                          : usr.role === "SITE_SUPERVISOR"
                          ? "سرپرست کارگاه (۱۰۰٪)"
                          : usr.role === "ADMIN_HR"
                          ? "مسئول اداری"
                          : usr.role === "PANTRY"
                          ? "آبدارخانه"
                          : "سرپرست واحد"}
                      </span>
                      {usr.hasHrAccess && usr.role !== "ADMIN_HR" && usr.role !== "MANAGER" && (
                        <span className="badge info" style={{ marginRight: "3px" }}>+اداری</span>
                      )}
                      {usr.hasPantryAccess && usr.role !== "PANTRY" && usr.role !== "MANAGER" && (
                        <span className="badge leave" style={{ marginRight: "3px" }}>+آبدارخانه</span>
                      )}
                      {!usr.isActive && <span className="badge err" style={{ marginRight: "4px" }}>غیرفعال</span>}
                      {usr.mustChangePassword && <span className="badge warn" style={{ marginRight: "4px" }}>رمز اولیه</span>}
                    </div>
                    <div className="wcard-sub" dir="ltr" style={{ textAlign: "right" }}>
                      {usr.username} {usr.unit ? `• ${usr.unit.name}` : ""}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "5px" }}>
                    <button type="button" className="btn-secondary" style={{ padding: "4px 8px", fontSize: "11px" }} onClick={() => onEditUser(usr)}>
                      ویرایش / رمز
                    </button>
                    {usr.id !== data.user.id && (
                      <button
                        type="button"
                        className="icon-btn"
                        title="حذف کاربر"
                        onClick={async () => {
                          if (!window.confirm(`حذف حساب کاربری «${usr.username}» تأیید می‌شود؟`)) return;
                          const res = await fetch(`/api/users/${encodeURIComponent(usr.id)}`, { method: "DELETE" });
                          const out = await res.json();
                          if (!res.ok) onToast(out.error || "خطا", "warn");
                          else { onToast("کاربر حذف شد.", "ok"); await onRefresh(); }
                        }}
                      >
                        <Trash2 size={12} color="#DC2626" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* LOCKS, UNLOCK REQUESTS, AUDIT LOG & EXCEL MISMATCH REPORT TAB */}
      {tab === "locks" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <UnlockRequestsPanel
            role="MANAGER"
            requests={data.unlockRequests || []}
            units={data.units}
            allWorkersLite={data.allWorkersLite}
            defaultUnlockMinutes={data.settings.defaultUnlockMinutes || 240}
            onRefresh={onRefresh}
            onToast={onToast}
          />
          <section className="card card-navy-top">
            <div className="section-title" style={{ marginBottom: "7px" }}>
              <Lock size={15} /> مدیریت قفل {toFa(data.settings.lockHours)} ساعته
            </div>
            <div className="list-grid">
              {data.liveDays.map((d) =>
                data.units.map((u) => {
                  const un = data.unlocks.find((x) => x.unitId === u.id && x.dateKey === d.key) || null;
                  const li = getLockInfo({ dateKey: d.key, lockHours: data.settings.lockHours, unlock: un, monthLocked: Boolean(data.monthStates.find((m) => m.monthKey === d.monthKey)?.isLocked) });
                  if (!li.pastDeadline && !li.isUnlockedOverride) return null;
                  return (
                    <div key={`${u.id}__${d.key}`} className="lock-row">
                      <div>
                        <div className="wcard-name">{u.name} — {d.label} ({d.shortJalali})</div>
                        <div className="wcard-sub">{li.isUnlockedOverride ? `بازگشایی: ${li.unlock?.reason}` : "مهلت منقضی‌شده"}</div>
                      </div>
                      {li.isUnlockedOverride ? (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={async () => {
                            const res = await fetch(`/api/locks?unitId=${encodeURIComponent(u.id)}&dateKey=${encodeURIComponent(d.key)}`, { method: "DELETE" });
                            if (!res.ok) {
                              const out = await res.json().catch(() => ({}));
                              onToast(out.error || "خطا در فعال‌سازی مجدد قفل.", "warn");
                              return;
                            }
                            onToast("قفل مجدداً فعال شد.", "ok");
                            await onRefresh();
                          }}
                        >
                          قفل مجدد
                        </button>
                      ) : (
                        <button type="button" className="btn-primary" onClick={() => onUnlockSlot(u.id, d.key, `${u.name} — ${d.shortJalali}`)}>
                          بازگشایی قفل
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "7px" }}>
              <UserPlus size={15} /> گزارش ورود، خروج و تسویه ماه ({getMonthTitleFa(data.viewMonthKey)})
            </div>
            <div className="form-grid cols-2">
              <div>
                <div style={{ fontWeight: 700, fontSize: "11.5px", color: "#047857", marginBottom: "4px" }}>
                  جدیدالورودها ({toFa(joinedThisMonth.length)})
                </div>
                {joinedThisMonth.length ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                    {joinedThisMonth.map((w) => (
                      <span key={w.id} className="badge ok">{w.fullName} ({w.startDate})</span>
                    ))}
                  </div>
                ) : <div className="wcard-sub">موردی ثبت نشده است.</div>}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "11.5px", color: "#DC2626", marginBottom: "4px" }}>
                  تسویه / خروج ({toFa(exitedThisMonth.length)})
                </div>
                {exitedThisMonth.length ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                    {exitedThisMonth.map((w) => (
                      <span key={w.id} className="badge err">{w.fullName} ({w.exitDate})</span>
                    ))}
                  </div>
                ) : <div className="wcard-sub">موردی ثبت نشده است.</div>}
              </div>
            </div>
          </section>

          <section className="card" style={{ borderRight: "4px solid var(--amber)" }}>
            <div className="section-title" style={{ marginBottom: "7px" }}>
              <AlertTriangle size={15} /> گزارش مغایرت‌های املایی و نام‌های تطبیق‌نیافته اکسل ({toFa(data.mismatches.length)})
            </div>
            <div className="list-grid">
              {!data.mismatches.length ? (
                <div className="wcard-sub">مغایرتی ثبت نشده است.</div>
              ) : (
                data.mismatches.map((mm) => (
                  <div key={mm.id} className="log-item">
                    <div className="log-top">
                      <span className={`badge ${mm.mismatchType === "UNMATCHED" ? "err" : "warn"}`}>
                        {mm.mismatchType === "UNMATCHED" ? "نام تطبیق‌نیافته" : "تفاوت املایی"}
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <span className="log-time">{mm.sourceFile}</span>
                        <button
                          type="button"
                          className="micro-btn"
                          onClick={async () => {
                            await fetch(`/api/mismatches/${encodeURIComponent(mm.id)}`, { method: "DELETE" });
                            onToast("مغایرت بسته شد.", "ok");
                            await onRefresh();
                          }}
                        >
                          برطرف شد
                        </button>
                      </div>
                    </div>
                    <div className="log-text">
                      <strong>{mm.sourceName}</strong>
                      {mm.matchedWorkerName ? ` ↔ ${mm.matchedWorkerName}` : ""} — {mm.detail}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "7px" }}>لاگ عملیات ({toFa(data.auditLogs.length)})</div>
            <div className="list-grid">
              {data.auditLogs.map((lg) => (
                <div key={lg.id} className="log-item">
                  <div className="log-top">
                    <span className="badge navy">{lg.type} • {lg.actor}</span>
                    <span className="log-time">{formatDateTimeFa(lg.createdAt)}</span>
                  </div>
                  <div className="log-text">{lg.detail}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* SETTINGS TAB */}
      {tab === "settings" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <section className="card card-navy-top">
            <div className="section-title" style={{ marginBottom: "8px" }}><Settings size={15} /> تنظیمات عمومی پروژه</div>
            <div className="form-grid cols-2">
              <div><label className="field-label">نام پروژه</label><input className="field-input" value={setForm.projectName} onChange={(e) => setSetForm({ ...setForm, projectName: e.target.value })} /></div>
              <div><label className="field-label">نام شرکت</label><input className="field-input" value={setForm.companyName} onChange={(e) => setSetForm({ ...setForm, companyName: e.target.value })} /></div>
              <div><label className="field-label">ساب‌دامین</label><input className="field-input" dir="ltr" style={{ textAlign: "left" }} value={setForm.subdomainLabel} onChange={(e) => setSetForm({ ...setForm, subdomainLabel: e.target.value })} /></div>
              <div><label className="field-label">شیفت استاندارد (ساعت)</label><input type="number" className="field-input" value={setForm.standardShiftHours} onChange={(e) => setSetForm({ ...setForm, standardShiftHours: Number(e.target.value) })} /></div>
              <div><label className="field-label">مهلت قفل خودکار (ساعت)</label><input type="number" className="field-input" value={setForm.lockHours} onChange={(e) => setSetForm({ ...setForm, lockHours: Number(e.target.value) })} /></div>
            </div>
            <div style={{ marginTop: "9px", display: "flex", justifyContent: "flex-end" }}>
              <button type="button" className="btn-primary" onClick={() => saveSettings({
                projectName: setForm.projectName,
                companyName: setForm.companyName,
                subdomainLabel: setForm.subdomainLabel,
                standardShiftHours: setForm.standardShiftHours,
                lockHours: setForm.lockHours,
              }, "تنظیمات پروژه ذخیره شد.")}>
                <Save size={14} /> ذخیره تنظیمات
              </button>
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "8px" }}><Bell size={15} /> آستانه هشدارها و قوانین مرخصی</div>
            <div className="form-grid cols-3">
              <div><label className="field-label">سقف مرخصی متوالی (روز)</label><input type="number" className="field-input" value={setForm.maxLeaveDays} onChange={(e) => setSetForm({ ...setForm, maxLeaveDays: Number(e.target.value) })} /></div>
              <div><label className="field-label">آستانه غیبت متوالی (روز)</label><input type="number" className="field-input" value={setForm.maxAbsentDays} onChange={(e) => setSetForm({ ...setForm, maxAbsentDays: Number(e.target.value) })} /></div>
              <div><label className="field-label">اضافه‌کاری روزانه (ساعت)</label><input type="number" className="field-input" value={setForm.maxDailyOt} onChange={(e) => setSetForm({ ...setForm, maxDailyOt: Number(e.target.value) })} /></div>
              <div><label className="field-label">اضافه‌کاری ماهانه (ساعت)</label><input type="number" className="field-input" value={setForm.maxMonthlyOt} onChange={(e) => setSetForm({ ...setForm, maxMonthlyOt: Number(e.target.value) })} /></div>
              <div><label className="field-label">خرابی متوالی دستگاه (روز)</label><input type="number" className="field-input" value={setForm.maxBreakdownDays} onChange={(e) => setSetForm({ ...setForm, maxBreakdownDays: Number(e.target.value) })} /></div>
              <div><label className="field-label">استندبای طولانی (روز)</label><input type="number" className="field-input" value={setForm.maxStandbyDays} onChange={(e) => setSetForm({ ...setForm, maxStandbyDays: Number(e.target.value) })} /></div>
            </div>
            <div style={{ marginTop: "9px", display: "flex", justifyContent: "flex-end" }}>
              <button type="button" className="btn-amber" onClick={() => saveSettings({
                maxLeaveDays: setForm.maxLeaveDays,
                maxAbsentDays: setForm.maxAbsentDays,
                maxDailyOt: setForm.maxDailyOt,
                maxMonthlyOt: setForm.maxMonthlyOt,
                maxBreakdownDays: setForm.maxBreakdownDays,
                maxStandbyDays: setForm.maxStandbyDays,
              }, "قوانین هشدارها ذخیره شدند.")}>
                ذخیره آستانه هشدارها
              </button>
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "8px" }}>تنظیمات وعده‌های بخش آبدارخانه</div>
            <div className="wcard-sub" style={{ marginBottom: "8px" }}>
              به‌طور پیش‌فرض فقط آمار کل / ناهار فعال است. در صورت نیاز می‌توانید وعده شام یا صبحانه را نیز فعال کنید.
            </div>
            <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={Boolean(data.settings.pantryDinnerEnabled)}
                  onChange={(e) => saveSettings({ pantryDinnerEnabled: e.target.checked }, "تنظیم وعده شام آبدارخانه ذخیره شد.")}
                />
                فعال‌سازی ستون «شام» در پنل آبدارخانه
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={Boolean(data.settings.pantryBreakfastEnabled)}
                  onChange={(e) => saveSettings({ pantryBreakfastEnabled: e.target.checked }, "تنظیم وعده صبحانه آبدارخانه ذخیره شد.")}
                />
                فعال‌سازی ستون «صبحانه» در پنل آبدارخانه
              </label>
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "8px" }}>تغییر گروهی حقوق و نرخ ماشین‌آلات از تاریخ خاص (سال جدید)</div>
            <div className="wcard-sub" style={{ marginBottom: "8px" }}>
              محاسبات ماه‌های قبل از تاریخ شروع بدون تغییر باقی می‌مانند و نرخ جدید از تاریخ تعیین‌شده اعمال می‌شود.
            </div>
            <div className="form-grid cols-3">
              <div>
                <label className="field-label">هدف تغییر نرخ</label>
                <select className="field-select" value={bulkRateKind} onChange={(e) => { setBulkRateKind(e.target.value as "worker" | "machine"); setBulkRateFilter("all"); }}>
                  <option value="worker">حقوق پایه ۲۴ روز پرسنل</option>
                  <option value="machine">نرخ قرارداد ماشین‌آلات</option>
                </select>
              </div>
              <div>
                <label className="field-label">گروه هدف</label>
                <select className="field-select" value={bulkRateFilter} onChange={(e) => setBulkRateFilter(e.target.value)}>
                  <option value="all">همه موارد فعال</option>
                  {bulkRateKind === "worker" ? (
                    <>
                      <option value="پرسنل">فقط پرسنل</option>
                      <option value="نظارت">فقط نظارت</option>
                      <option value="مشاور">فقط مشاور</option>
                      <option value="کرمان">فقط کرمان</option>
                    </>
                  ) : (
                    <>
                      <option value="LIGHT">فقط ماشین‌آلات سبک</option>
                      <option value="HEAVY">فقط ماشین‌آلات سنگین</option>
                    </>
                  )}
                </select>
              </div>
              <div>
                <label className="field-label">تاریخ شروع اعمال (شمسی)</label>
                <input className="field-input" dir="ltr" placeholder="1406/01/01" value={bulkRateDate} onChange={(e) => setBulkRateDate(e.target.value)} />
              </div>
              <div>
                <label className="field-label">نوع افزایش</label>
                <select className="field-select" value={bulkRateMode} onChange={(e) => setBulkRateMode(e.target.value as "percent" | "fixed")}>
                  <option value="percent">درصدی (مثلاً +۲۵٪)</option>
                  <option value="fixed">مبلغ ثابت (ریال)</option>
                </select>
              </div>
              <div>
                <label className="field-label">{bulkRateMode === "percent" ? "درصد افزایش (٪)" : "مبلغ افزایش (ریال)"}</label>
                <input type="number" className="field-input" dir="ltr" value={bulkRateVal} onChange={(e) => setBulkRateVal(e.target.value)} />
              </div>
              <div>
                <label className="field-label">توضیح / علت</label>
                <input className="field-input" value={bulkRateReason} onChange={(e) => setBulkRateReason(e.target.value)} />
              </div>
            </div>
            <div style={{ marginTop: "9px", display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn-amber"
                disabled={bulkRateBusy}
                onClick={async () => {
                  const val = Number(bulkRateVal);
                  if (!Number.isFinite(val) || val === 0) {
                    onToast("مقدار افزایش نامعتبر است.", "warn");
                    return;
                  }
                  if (!window.confirm(`آیا از اعمال افزایش ${bulkRateMode === "percent" ? `${val}%` : `${val} ریال`} از تاریخ ${bulkRateDate} مطمئن هستید؟`)) return;
                  setBulkRateBusy(true);
                  try {
                    const res = await fetch("/api/rates", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        mode: "bulk",
                        kind: bulkRateKind,
                        effectiveFromDate: bulkRateDate,
                        changeType: bulkRateMode,
                        value: val,
                        filter: bulkRateFilter,
                        reason: bulkRateReason,
                      }),
                    });
                    const out = await res.json();
                    if (!res.ok) onToast(out.error || "خطا در اعمال افزایش نرخ", "warn");
                    else {
                      onToast(`نرخ جدید برای ${toFa(out.count)} مورد از تاریخ ${bulkRateDate} ثبت شد.`, "ok");
                      await onRefresh();
                    }
                  } finally {
                    setBulkRateBusy(false);
                  }
                }}
              >
                {bulkRateBusy ? "در حال اعمال..." : "اعمال تغییر نرخ گروهی"}
              </button>
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "8px" }}><ArrowLeftRight size={15} /> سطح اختیار جابه‌جایی نفرات و ماشین‌آلات</div>
            <div className="policy-grid">
              <button
                type="button"
                className={`policy-opt ${data.settings.transferPolicy === "free_notify" ? "active" : ""}`}
                onClick={() => saveSettings({ transferPolicy: "free_notify" }, "سیاست جابه‌جایی تغییر یافت.")}
              >
                <strong>آزاد با اعلان به مدیر</strong>
                <span className="wcard-sub">جابه‌جایی سرپرست به سرپرست پس از تأیید طرفین فوراً فعال می‌شود و اعلان برای مدیر ثبت می‌گردد.</span>
              </button>
              <button
                type="button"
                className={`policy-opt ${data.settings.transferPolicy !== "free_notify" ? "active" : ""}`}
                onClick={() => saveSettings({ transferPolicy: "require_approval" }, "سیاست جابه‌جایی تغییر یافت.")}
              >
                <strong>نیازمند تأیید مدیر</strong>
                <span className="wcard-sub">جابه‌جایی‌ها پس از تأیید سرپرست مقصد، وارد کارتابل «در انتظار تأیید مدیر» می‌شوند.</span>
              </button>
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "8px" }}>
              تعطیلات رسمی / اضافی ماه ({getMonthTitleFa(data.viewMonthKey)}) — پشتیبانی ۱۴۰۴ تا ۱۴۰۸
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "8px" }}>
              {customHolidaysInView.length ? (
                customHolidaysInView.map((h) => (
                  <span key={`${h.monthKey}_${h.jDay}`} className="badge holiday">
                    {toFa(h.jDay)} {h.title}{" "}
                    <button
                      type="button"
                      style={{ fontWeight: 700, marginRight: "3px" }}
                      onClick={async () => {
                        await fetch(`/api/holidays?monthKey=${encodeURIComponent(h.monthKey)}&jDay=${h.jDay}`, { method: "DELETE" });
                        await onRefresh();
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))
              ) : (
                <span className="wcard-sub">تعطیلی سفارشی ثبت نشده است (جمعه‌ها و تعطیلات رسمی شمسی خودکار هستند).</span>
              )}
            </div>
            <div className="row-flex">
              <input type="number" min={1} max={31} className="field-input" style={{ width: "90px" }} placeholder="روز (۱..۳۱)" value={holDay} onChange={(e) => setHolDay(e.target.value)} />
              <input className="field-input" style={{ flex: 1 }} placeholder="عنوان تعطیلی رسمی" value={holTitle} onChange={(e) => setHolTitle(e.target.value)} />
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  const dNum = Number(holDay);
                  if (dNum < 1 || dNum > 31) { onToast("روز معتبر بین ۱ تا ۳۱ وارد کنید.", "warn"); return; }
                  const res = await fetch("/api/holidays", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ monthKey: data.viewMonthKey, jDay: dNum, title: holTitle || "تعطیل رسمی" }),
                  });
                  if (res.ok) {
                    setHolDay(""); setHolTitle("");
                    onToast("تعطیلی اضافه شد.", "ok");
                    await onRefresh();
                  }
                }}
              >
                افزودن تعطیلی
              </button>
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "8px" }}>
              <Wallet size={15} /> تنظیمات فرمول حقوق (فرمت مرداد ۱۴۰۵) و فرجه پیش‌فرض بازگشایی
            </div>
            <div className="form-grid cols-2">
              <div>
                <label className="field-label">فرمول محاسبه حقوق پایه</label>
                <select
                  className="field-select"
                  value={setForm.payrollFormulaMode || "base24"}
                  onChange={(e) => setSetForm({ ...setForm, payrollFormulaMode: e.target.value })}
                >
                  <option value="base24">مبنای ۲۴ روزه اقماری (حضور × مبلغ ۲۴ روز ÷ ۲۴)</option>
                  <option value="month_days">مبنای کل ایام ماه (۳۰/۳۱ روز)</option>
                </select>
              </div>
              <div>
                <label className="field-label">مدت پیش‌فرض فرجه بازگشایی (دقیقه)</label>
                <input
                  type="number"
                  min={15}
                  max={10080}
                  className="field-input"
                  value={setForm.defaultUnlockMinutes || 240}
                  onChange={(e) => setSetForm({ ...setForm, defaultUnlockMinutes: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="field-label">ضریب اضافه‌کاری</label>
                <input
                  type="number"
                  step={0.1}
                  min={0.5}
                  max={4}
                  className="field-input"
                  value={setForm.overtimeCoeff ?? 1.4}
                  onChange={(e) => setSetForm({ ...setForm, overtimeCoeff: Number(e.target.value) })}
                />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", paddingTop: "18px" }}>
                <input
                  type="checkbox"
                  checked={Boolean(setForm.includeOvertimePay)}
                  onChange={(e) => setSetForm({ ...setForm, includeOvertimePay: e.target.checked })}
                />
                <span style={{ fontSize: "12px" }}>احتساب اضافه‌کاری در فرمول حقوق</span>
              </div>
            </div>
            <div style={{ marginTop: "9px", display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  saveSettings(
                    {
                      payrollFormulaMode: setForm.payrollFormulaMode || "base24",
                      includeOvertimePay: Boolean(setForm.includeOvertimePay),
                      overtimeCoeff: Number(setForm.overtimeCoeff) || 1.4,
                      defaultUnlockMinutes: Number(setForm.defaultUnlockMinutes) || 240,
                    },
                    "تنظیمات حقوق و فرجه بازگشایی ذخیره شد."
                  )
                }
              >
                <Save size={14} /> ذخیره تنظیمات حقوق و فرجه
              </button>
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "8px" }}>امضاکنندگان اسناد چاپی و PDF</div>
            <div className="form-grid cols-3">
              <div><label className="field-label">ستون اول (تهیه کننده)</label><input className="field-input" value={setForm.sigPreparer || ""} onChange={(e) => setSetForm({ ...setForm, sigPreparer: e.target.value })} /></div>
              <div><label className="field-label">ستون دوم (تایید کننده)</label><input className="field-input" value={setForm.sigReviewer || ""} onChange={(e) => setSetForm({ ...setForm, sigReviewer: e.target.value })} /></div>
              <div><label className="field-label">ستون سوم (تصویب کننده)</label><input className="field-input" value={setForm.sigApprover || ""} onChange={(e) => setSetForm({ ...setForm, sigApprover: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: "9px", display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => saveSettings({ sigPreparer: setForm.sigPreparer, sigReviewer: setForm.sigReviewer, sigApprover: setForm.sigApprover }, "امضاکنندگان چاپ ذخیره شدند.")}
              >
                <Save size={14} /> ذخیره امضاکنندگان
              </button>
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "8px" }}>
              <FileSpreadsheet size={15} /> ورود کارکرد ماهانه از اکسل ({getMonthTitleFa(data.viewMonthKey)})
            </div>
            <div className="row-flex" style={{ gap: "8px" }}>
              <select className="field-select" style={{ width: "auto", minWidth: "220px" }} value={impMode} onChange={(e) => setImpMode(e.target.value as "personnel_monthly" | "machinery_light" | "machinery_heavy")}>
                <option value="personnel_monthly">کارکرد ماهانه پرسنل انسانی</option>
                <option value="machinery_light">روکش ماشین‌آلات سبک</option>
                <option value="machinery_heavy">روکش ماشین‌آلات سنگین</option>
              </select>
              <label className="btn-amber" style={{ cursor: impBusy ? "wait" : "pointer" }}>
                <Upload size={14} /> {impBusy ? "در حال پردازش..." : "انتخاب و ورود فایل Excel"}
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  style={{ display: "none" }}
                  disabled={impBusy}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    setImpBusy(true);
                    try {
                      const fd = new FormData();
                      fd.append("file", f);
                      fd.append("mode", impMode);
                      fd.append("monthKey", data.viewMonthKey);
                      const res = await fetch("/api/import/excel", { method: "POST", body: fd });
                      const out = await res.json();
                      if (!res.ok) onToast(out.error || "خطا در ورود اکسل", "warn");
                      else {
                        onToast(`ورود موفق: ${toFa(out.matched)} تطبیق، ${toFa(out.recordsUpserted)} رکورد ثبت شد.`, "ok");
                        await onRefresh();
                      }
                    } finally {
                      setImpBusy(false);
                    }
                  }}
                />
              </label>
            </div>
          </section>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "8px" }}>لوگو، فاوآیکون برنامه و پشتیبان‌گیری</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              {/* Main Company Logo */}
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="text-xs font-bold">لوگوی اصلی شرکت (هدر، سایدبار و چاپ)</div>
                <div className="row-flex" style={{ justifyContent: "flex-start", gap: "10px" }}>
                  <div className="logo-preview-box">
                    {data.settings.logoDataUrl ? <img src={data.settings.logoDataUrl} alt="لوگو" /> : <DefaultLogoSvg size={48} />}
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                    <label className="btn-secondary" style={{ cursor: "pointer" }}>
                      <Upload size={13} /> آپلود لوگو
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: "none" }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const rd = new FileReader();
                          rd.onload = () => saveSettings({ logoDataUrl: String(rd.result || "") }, "لوگوی شرکت ذخیره شد.");
                          rd.readAsDataURL(f);
                        }}
                      />
                    </label>
                    {data.settings.logoDataUrl && (
                      <button type="button" className="btn-danger" onClick={() => saveSettings({ logoDataUrl: "" }, "لوگو حذف شد.")}>
                        حذف
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Dedicated Favicon & PWA App Icon */}
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="text-xs font-bold">لوگوی مجزای فاوآیکون و آیکون برنامه (مربعی / PWA)</div>
                <div className="row-flex" style={{ justifyContent: "flex-start", gap: "10px" }}>
                  <div className="logo-preview-box">
                    {data.settings.appIconDataUrl ? (
                      <img src={data.settings.appIconDataUrl} alt="آیکون برنامه" />
                    ) : data.settings.logoDataUrl ? (
                      <img src={data.settings.logoDataUrl} alt="آیکون فعلی" style={{ opacity: 0.6 }} />
                    ) : (
                      <DefaultLogoSvg size={48} />
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                    <label className="btn-primary" style={{ cursor: "pointer" }}>
                      <Upload size={13} /> آپلود آیکون مجزا
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/x-icon"
                        style={{ display: "none" }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const rd = new FileReader();
                          rd.onload = () => {
                            const rawUrl = String(rd.result || "");
                            const img = new Image();
                            img.onload = () => {
                              try {
                                const renderPng = (sz: number) => {
                                  const c = document.createElement("canvas");
                                  c.width = sz;
                                  c.height = sz;
                                  const ctx = c.getContext("2d");
                                  if (!ctx) return "";
                                  ctx.clearRect(0, 0, sz, sz);
                                  const scale = Math.min(sz / img.width, sz / img.height);
                                  const dw = img.width * scale;
                                  const dh = img.height * scale;
                                  ctx.drawImage(img, (sz - dw) / 2, (sz - dh) / 2, dw, dh);
                                  return c.toDataURL("image/png");
                                };
                                const png512 = renderPng(512);
                                const png192 = renderPng(192);
                                if (png512 && png192) {
                                  saveSettings(
                                    { appIconDataUrl: png512, appIcon192DataUrl: png192 } as Record<string, unknown>,
                                    "فاوآیکون و آیکون نصب برنامه (۱۹۲ و ۵۱۲) ذخیره شد."
                                  );
                                  return;
                                }
                              } catch {
                                // fallback
                              }
                              saveSettings({ appIconDataUrl: rawUrl }, "فاوآیکون و آیکون برنامه ذخیره شد.");
                            };
                            img.onerror = () => saveSettings({ appIconDataUrl: rawUrl }, "فاوآیکون و آیکون برنامه ذخیره شد.");
                            img.src = rawUrl;
                          };
                          rd.readAsDataURL(f);
                        }}
                      />
                    </label>
                    {data.settings.appIconDataUrl && (
                      <button type="button" className="btn-danger" onClick={() => saveSettings({ appIconDataUrl: "" }, "آیکون مجزا حذف شد.")}>
                        حذف
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: "7px", flexWrap: "wrap" }}>
              <a className="btn-primary" href="/api/backup" style={{ textDecoration: "none" }}>
                <Download size={14} /> دانلود بکاپ کامل JSON
              </a>
              <a className="btn-secondary" href="/api/backup/sqlite" style={{ textDecoration: "none" }}>
                <Database size={14} /> دانلود دیتابیس SQLite (.db)
              </a>
              <label className="btn-amber" style={{ cursor: "pointer" }}>
                <Upload size={14} /> بازیابی بکاپ JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  style={{ display: "none" }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    if (!window.confirm("بازیابی فایل JSON باعث جایگزینی داده‌های کارکرد با نسخه انتخابی می‌شود (حساب‌های کاربری حفظ می‌شوند). ادامه می‌دهید؟")) return;
                    try {
                      const txt = await f.text();
                      const res = await fetch("/api/backup", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: txt,
                      });
                      const out = await res.json();
                      if (!res.ok) onToast(out.error || "خطا در بازیابی", "warn");
                      else {
                        onToast("بکاپ JSON با موفقیت بازیابی شد.", "ok");
                        await onRefresh();
                      }
                    } catch {
                      onToast("فایل JSON معتبر نیست.", "warn");
                    }
                  }}
                />
              </label>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
