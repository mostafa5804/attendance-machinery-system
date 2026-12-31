"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  CalendarDays,
  CheckCircle2,
  FileBarChart2,
  Grid3X3,
  HardHat,
  Home,
  KeyRound,
  Lock,
  Settings,
  Shield,
  TrendingUp,
  Truck,
  Unlock,
  UserPlus,
  Users,
  Utensils,
  Wallet,
} from "lucide-react";
import {
  WEEKDAY_FA,
  g2j,
  getMonthTitleFa,
  JALALI_MONTHS,
  jalaliToDateKey,
  pad2,
  parseMonthKey,
  toFa,
} from "@/lib/jalali";
import { getPendingTransfersCount } from "@/lib/domain";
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
import { DefaultLogoSvg } from "./LogoSvg";
import { KarkardShell, type ShellNavItem } from "./KarkardShell";
import { SupervisorView, type SupervisorTab } from "./SupervisorView";
import { ManagerView, type ManagerTab } from "./ManagerView";
import { HrView, type HrTab } from "./HrView";
import { PantryView, type PantryTab } from "./PantryView";
import {
  BatchPrintModal,
  MachineLifetimeModal,
  MachineReportModal,
  WorkerLifetimeModal,
  WorkerPayslipModal,
  WorkerReportModal,
} from "./PrintModals";
import { OfficialMehrReportModal, OfficialMordadPayrollModal } from "./OfficialReportsModals";
import { NotificationsCenterModal, UnreadNotificationsPopup } from "./NotificationsCenter";
import { AttendanceCellCommentsModal } from "./AttendanceCommentsModal";
import {
  ChangePasswordModal,
  EditAttendanceCellModal,
  EditMachineCellModal,
  EditMachineMonthlyMetaModal,
  ExitMachineModal,
  ExitWorkerModal,
  GuestPickModal,
  MachineFormModal,
  NewBundleModal,
  NewTransferModal,
  PreCloseChecklistModal,
  UnitAllocationModal,
  UnitFormModal,
  UnlockRequestModal,
  UnlockSlotModal,
  UserFormModal,
  WorkerDeductionsModal,
  WorkerFormModal,
} from "./CrudModals";

type ModalState =
  | null
  | { type: "checklist" }
  | { type: "notifications"; initialTab?: "inbox" | "send" }
  | { type: "cellComments"; worker: WorkerDTO; jDay: number }
  | { type: "changePassword" }
  | { type: "unitAlloc"; unit: UnitDTO }
  | { type: "officialMehr"; unitId: string }
  | { type: "officialMordad"; unitId: string }
  | { type: "unlockRequest"; unitId: string; dateKey: string; label: string; scope: "attendance" | "machinery" }
  | { type: "editAttCell"; worker: WorkerDTO; jDay: number; existing?: AttendanceDTO }
  | { type: "editMachCell"; machine: MachineDTO; jDay: number; existing?: MachineLogDTO }
  | { type: "editMachMeta"; machine: MachineDTO; existing?: MachineMonthlyMetaDTO }
  | { type: "workerReport"; worker: WorkerDTO }
  | { type: "batchPrint"; workers: WorkerDTO[]; unitName: string }
  | { type: "workerLifetime"; workerId: string }
  | { type: "machineReport"; machine: MachineDTO }
  | { type: "machineLifetime"; machineId: string }
  | { type: "workerForm"; worker: WorkerDTO | null }
  | { type: "exitWorker"; worker: WorkerDTO }
  | { type: "workerDeductions"; worker: WorkerDTO }
  | { type: "workerPayslip"; worker: WorkerDTO }
  | { type: "machineForm"; machine: MachineDTO | null; cat: "LIGHT" | "HEAVY"; unitId: string }
  | { type: "exitMachine"; machine: MachineDTO }
  | { type: "unitForm"; unit: UnitDTO | null }
  | {
      type: "userForm";
      user: UserLiteDTO | null;
      defaultRole?: "SUPERVISOR" | "SITE_SUPERVISOR" | "MANAGER" | "ADMIN_HR" | "PANTRY";
      defaultUnitId?: string;
      defaultFullName?: string;
    }
  | { type: "unlock"; unitId: string; dateKey: string; label: string }
  | { type: "guest"; kind: "worker" | "machine"; unitId: string; dateKey: string }
  | { type: "transfer"; bundle?: CrewBundleDTO }
  | { type: "bundle" };

const THEME_STORAGE_KEY = "karkard_theme";

function formatTehranJalaliNow(): string {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || "0");
    const gy = get("year");
    const gm = get("month");
    const gd = get("day");
    const hh = get("hour") === 24 ? 0 : get("hour");
    const mm = get("minute");
    const [jy, jm, jd] = g2j(gy, gm, gd);
    const wdIdx = new Date(Date.UTC(gy, gm - 1, gd, 12, 0, 0)).getUTCDay();
    const wd = WEEKDAY_FA[wdIdx] || "";
    return `${wd} ${toFa(jd)} ${JALALI_MONTHS[jm]} ${toFa(jy)} • ${toFa(pad2(hh))}:${toFa(pad2(mm))}`;
  } catch {
    return "";
  }
}

export default function KarkardApp({ initialUser }: { initialUser: UserLiteDTO }) {
  const router = useRouter();
  const offlineQueueKey = `karkard_offline_queue_v2_${initialUser.id}`;
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [viewMonth, setViewMonth] = useState<string>("");
  const viewMonthRef = useRef<string>("");
  const flushingRef = useRef(false);
  const [darkMode, setDarkMode] = useState(false);
  const [tehranClock, setTehranClock] = useState<string>("");
  const [previewRole, setPreviewRole] = useState<
    "MANAGER" | "SUPERVISOR" | "SITE_SUPERVISOR" | "ADMIN_HR" | "PANTRY"
  >(initialUser.role);
  const [modal, setModal] = useState<ModalState>(null);
  const [dismissedNotifSig, setDismissedNotifSig] = useState<string>("");
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: "ok" | "warn" | "info" }[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [jumpAlertsNonce, setJumpAlertsNonce] = useState(0);
  const [jumpTabReq, setJumpTabReq] = useState<{ tab: string; nonce: number } | null>(null);

  // Lifted navigation tabs driven by KarkardShell (sidebar + drawer + mobile dock)
  const [managerTab, setManagerTab] = useState<ManagerTab>("overview");
  const [supTab, setSupTab] = useState<SupervisorTab>("home");
  const [hrTab, setHrTab] = useState<HrTab>("monthly");
  const [pantryTab, setPantryTab] = useState<PantryTab>("daily");

  useEffect(() => {
    viewMonthRef.current = viewMonth;
  }, [viewMonth]);

  const readQueueCount = useCallback(() => {
    try {
      const raw = localStorage.getItem(offlineQueueKey);
      const arr = raw ? (JSON.parse(raw) as unknown[]) : [];
      setPendingSyncCount(Array.isArray(arr) ? arr.length : 0);
    } catch {
      setPendingSyncCount(0);
    }
  }, [offlineQueueKey]);

  const showToast = useCallback((msg: string, kind: "ok" | "warn" | "info" = "info") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, msg, kind }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3200);
  }, []);

  const loadData = useCallback(
    async (mk?: string) => {
      const q = mk ? `?viewMonth=${encodeURIComponent(mk)}` : "";
      const res = await fetch(`/api/bootstrap${q}`, { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const json = (await res.json()) as BootstrapResponse;
      setData(json);
      setViewMonth(json.viewMonthKey);
    },
    [router]
  );

  const flushOfflineQueue = useCallback(async () => {
    if (flushingRef.current) return;
    flushingRef.current = true;
    try {
      const raw = localStorage.getItem(offlineQueueKey);
      if (!raw) return;
      const queue = JSON.parse(raw) as { url: string; body: unknown }[];
      if (!Array.isArray(queue) || !queue.length) return;
      const remaining: { url: string; body: unknown }[] = [];
      let synced = 0;
      let rejected = 0;
      for (const item of queue) {
        try {
          const res = await fetch(item.url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(item.body),
          });
          if (res.ok) {
            synced++;
          } else if (res.status === 401) {
            remaining.push(item);
            showToast("نشست کاربری منقضی شده؛ لطفاً دوباره وارد شوید.", "warn");
          } else if (res.status >= 400 && res.status < 500) {
            rejected++;
          } else {
            remaining.push(item);
          }
        } catch {
          remaining.push(item);
        }
      }
      localStorage.setItem(offlineQueueKey, JSON.stringify(remaining));
      setPendingSyncCount(remaining.length);
      if (synced > 0) {
        showToast(`${toFa(synced)} ثبت آفلاین با سرور همگام‌سازی شد.`, "ok");
        await loadData(viewMonthRef.current || undefined);
      }
      if (rejected > 0) {
        showToast(`${toFa(rejected)} ثبت آفلاین به دلیل قفل یا تداخل رد شد.`, "warn");
      }
    } catch {
      // ignore storage errors
    } finally {
      flushingRef.current = false;
    }
  }, [loadData, offlineQueueKey, showToast]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const online = navigator.onLine;
    setIsOnline(online);
    readQueueCount();
    if (online) flushOfflineQueue();
    const onOnline = () => {
      setIsOnline(true);
      flushOfflineQueue();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [flushOfflineQueue, readQueueCount]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Dynamically sync browser tab favicon with dedicated appIconDataUrl (fallback to logoDataUrl)
  useEffect(() => {
    const iconUrl = data?.settings.appIconDataUrl || data?.settings.logoDataUrl;
    if (!iconUrl) return;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = iconUrl;
  }, [data?.settings.appIconDataUrl, data?.settings.logoDataUrl]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "dark") {
        setDarkMode(true);
        document.documentElement.setAttribute("data-theme", "dark");
        document.documentElement.classList.add("dark");
      }
    } catch {
      // ignore
    }
    setTehranClock(formatTehranJalaliNow());
    const timer = setInterval(() => setTehranClock(formatTehranJalaliNow()), 30000);
    return () => clearInterval(timer);
  }, []);

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.setAttribute("data-theme", "dark");
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.removeAttribute("data-theme");
        document.documentElement.classList.remove("dark");
      }
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next ? "dark" : "light");
      } catch {
        // ignore
      }
      return next;
    });
  };

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function handleSwitchMonth(mk: string) {
    setViewMonth(mk);
    await loadData(mk);
  }

  // SITE_SUPERVISOR has 100% full access identical to MANAGER!
  const isFullAccessRole =
    initialUser.role === "MANAGER" || initialUser.role === "SITE_SUPERVISOR";
  const isDualHrSup =
    initialUser.role === "SUPERVISOR" &&
    Boolean(initialUser.hasHrAccess || data?.user.hasHrAccess);
  const hasDualPantry =
    !isFullAccessRole &&
    initialUser.role !== "PANTRY" &&
    Boolean(initialUser.hasPantryAccess || data?.user.hasPantryAccess);

  const effectiveRole = isFullAccessRole
    ? initialUser.role
    : initialUser.role === "PANTRY"
    ? "PANTRY"
    : previewRole === "PANTRY" && hasDualPantry
    ? "PANTRY"
    : isDualHrSup && previewRole === "ADMIN_HR"
    ? "ADMIN_HR"
    : initialUser.role;

  const isExecutivePanel =
    effectiveRole === "MANAGER" || effectiveRole === "SITE_SUPERVISOR";

  const visibleAlerts = data
    ? effectiveRole === "ADMIN_HR"
      ? data.alerts.filter(
          (a) =>
            !a.id.startsWith("brk_") &&
            !a.id.startsWith("std_") &&
            !a.title.includes("ماشین") &&
            !a.title.includes("دستگاه")
        )
      : data.alerts
    : [];
  const openAlerts = visibleAlerts.filter((a) => a.alertStatus !== "done").length;
  const pendingTr = data ? getPendingTransfersCount(data.transfers) : 0;
  const pendingUnlockReqs = data
    ? (data.unlockRequests || []).filter((r) => r.status === "pending").length
    : 0;
  const isMonthLocked = Boolean(
    data?.monthStates.find((m) => m.monthKey === data?.viewMonthKey)?.isLocked
  );
  const mustChangePwd = Boolean(data?.user.mustChangePassword);

  const queueOffline = useCallback(
    (url: string, body: unknown) => {
      try {
        const raw = localStorage.getItem(offlineQueueKey);
        const arr = raw ? (JSON.parse(raw) as { url: string; body: unknown }[]) : [];
        arr.push({ url, body });
        localStorage.setItem(offlineQueueKey, JSON.stringify(arr));
        setPendingSyncCount(arr.length);
      } catch {
        // ignore
      }
    },
    [offlineQueueKey]
  );

  const dateKeyForDay = (mk: string, jDay: number) => {
    const { jy, jm } = parseMonthKey(mk);
    return jalaliToDateKey(jy, jm, jDay);
  };

  const pendingLeaves = data?.pendingLeaveCount || 0;

  // Build grouped role-based navigation for KarkardShell
  const navItems: ShellNavItem[] = useMemo(() => {
    if (isExecutivePanel) {
      return [
        { id: "overview", label: "داشبورد اجرایی", shortLabel: "داشبورد", group: "عملیات روزانه", icon: Shield },
        { id: "daily", label: "ثبت روزانه کل کارگاه", shortLabel: "ثبت روز", group: "عملیات روزانه", icon: CheckCircle2 },
        { id: "pantry", label: "آبدارخانه و تغذیه", shortLabel: "آبدارخانه", group: "عملیات روزانه", icon: Utensils },
        { id: "reports", label: "گزارشات جامع", shortLabel: "گزارشات", group: "گزارشات", icon: FileBarChart2 },
        { id: "monthly", label: "ماهانه نفرات", shortLabel: "نفرات", group: "کارکرد و حقوق", icon: Grid3X3 },
        { id: "payroll", label: "حقوق و اداری", shortLabel: "حقوق", group: "کارکرد و حقوق", icon: Wallet },
        { id: "monthlyMachines", label: "ماهانه ماشین‌آلات", shortLabel: "ماشین‌آلات", group: "کارکرد و حقوق", icon: Truck },
        { id: "trends", label: "روند و مقایسه ماهانه", shortLabel: "روند", group: "کارکرد و حقوق", icon: TrendingUp },
        { id: "transfers", label: "جابه‌جایی و اکیپ", shortLabel: "جابه‌جایی", group: "کنترل و نظارت", icon: ArrowLeftRight, badge: pendingTr, badgeColor: "amber" },
        { id: "alerts", label: "هشدارها", shortLabel: "هشدار", group: "کنترل و نظارت", icon: Bell, badge: openAlerts, badgeColor: "red" },
        { id: "leaves", label: "درخواست‌های مرخصی", shortLabel: "مرخصی", group: "کنترل و نظارت", icon: CalendarDays, badge: pendingLeaves, badgeColor: "sky" },
        { id: "locks", label: "قفل و درخواست‌ها", shortLabel: "قفل", group: "کنترل و نظارت", icon: Lock, badge: pendingUnlockReqs, badgeColor: "sky" },
        { id: "personnel", label: "مدیریت نفرات", shortLabel: "پرسنل", group: "مدیریت پایه", icon: UserPlus },
        { id: "machines", label: "مدیریت ماشین‌آلات", shortLabel: "ماشین‌آلات", group: "مدیریت پایه", icon: Truck },
        { id: "supervisors", label: "واحدها و کاربران", shortLabel: "واحدها", group: "مدیریت پایه", icon: HardHat },
        { id: "settings", label: "تنظیمات و بکاپ", shortLabel: "تنظیمات", group: "مدیریت پایه", icon: Settings },
      ];
    }
    if (effectiveRole === "SUPERVISOR") {
      return [
        { id: "home", label: "ثبت روزانه واحد", shortLabel: "ثبت روز", group: "عملیات واحد", icon: Home },
        { id: "leaves", label: "درخواست مرخصی", shortLabel: "مرخصی", group: "عملیات واحد", icon: CalendarDays, badge: pendingLeaves, badgeColor: "sky" },
        { id: "myMonthly", label: "کارکرد ماهانه واحد", shortLabel: "ماهانه", group: "گزارش و کارتابل", icon: Grid3X3 },
        { id: "unlocks", label: "درخواست بازگشایی", shortLabel: "بازگشایی", group: "گزارش و کارتابل", icon: Unlock, badge: pendingUnlockReqs, badgeColor: "sky" },
        { id: "transfers", label: "جابه‌جایی", shortLabel: "جابه‌جایی", group: "گزارش و کارتابل", icon: ArrowLeftRight, badge: pendingTr, badgeColor: "amber" },
        { id: "alerts", label: "هشدارها", shortLabel: "هشدار", group: "گزارش و کارتابل", icon: Bell, badge: openAlerts, badgeColor: "red" },
      ];
    }
    if (effectiveRole === "PANTRY") {
      return [
        { id: "daily", label: "آمار روزانه تغذیه", shortLabel: "روزانه", group: "آبدارخانه", icon: Utensils },
        { id: "monthly", label: "گزارش ماهانه تغذیه", shortLabel: "ماهانه", group: "آبدارخانه", icon: Grid3X3 },
      ];
    }
    return [
      { id: "monthly", label: "ماهانه نفرات", shortLabel: "ماهانه", group: "امور اداری", icon: Users },
      { id: "payroll", label: "حقوق و دستمزد", shortLabel: "حقوق", group: "امور اداری", icon: Wallet },
      { id: "personnel", label: "مدیریت نفرات (اضافه/کسر)", shortLabel: "پرسنل", group: "امور اداری", icon: UserPlus },
      { id: "trends", label: "روند ماهانه پرسنل", shortLabel: "روند", group: "امور اداری", icon: TrendingUp },
      { id: "transfers", label: "جابه‌جایی نفرات", shortLabel: "جابه‌جایی", group: "امور اداری", icon: ArrowLeftRight },
      { id: "unlocks", label: "درخواست‌های بازگشایی", shortLabel: "بازگشایی", group: "امور اداری", icon: Unlock },
      { id: "alerts", label: "هشدارهای پرسنلی", shortLabel: "هشدار", group: "امور اداری", icon: Bell, badge: openAlerts, badgeColor: "red" },
    ];
  }, [effectiveRole, isExecutivePanel, openAlerts, pendingTr, pendingUnlockReqs, pendingLeaves]);

  const activeTab = isExecutivePanel
    ? managerTab
    : effectiveRole === "SUPERVISOR"
    ? supTab
    : effectiveRole === "PANTRY"
    ? pantryTab
    : hrTab;

  const handleSelectTab = (tabId: string) => {
    if (isExecutivePanel) setManagerTab(tabId as ManagerTab);
    else if (effectiveRole === "SUPERVISOR") setSupTab(tabId as SupervisorTab);
    else if (effectiveRole === "PANTRY") setPantryTab(tabId as PantryTab);
    else setHrTab(tabId as HrTab);
  };

  const userRoleLabel =
    effectiveRole === "MANAGER"
      ? "مدیر سایت"
      : effectiveRole === "SITE_SUPERVISOR"
      ? "سرپرست کارگاه (دسترسی کامل)"
      : effectiveRole === "ADMIN_HR"
      ? "مسئول اداری"
      : effectiveRole === "PANTRY"
      ? "مسئول آبدارخانه"
      : "سرپرست واحد";

  const activeNavTitle =
    navItems.find((i) => i.id === activeTab)?.label || "سامانه کارکرد و ماشین‌آلات";

  const dualRoleOptions =
    !isFullAccessRole && (isDualHrSup || hasDualPantry)
      ? [
          {
            key: initialUser.role,
            label: initialUser.role === "SUPERVISOR" ? "پنل سرپرست واحد" : "پنل امور اداری",
            active: effectiveRole === initialUser.role,
            onSelect: () => setPreviewRole(initialUser.role),
          },
          ...(isDualHrSup
            ? [
                {
                  key: "ADMIN_HR",
                  label: "بخش اداری سایت",
                  active: effectiveRole === "ADMIN_HR",
                  onSelect: () => setPreviewRole("ADMIN_HR"),
                },
              ]
            : []),
          ...(hasDualPantry
            ? [
                {
                  key: "PANTRY",
                  label: "پنل آبدارخانه",
                  active: effectiveRole === "PANTRY",
                  onSelect: () => setPreviewRole("PANTRY"),
                },
              ]
            : []),
        ]
      : undefined;

  const hideMobileDock = false;

  return (
    <>
      <div className="toast-wrap no-print" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <span>{t.msg}</span>
          </div>
        ))}
      </div>

      {/* Official Print Header */}
      {data && (
        <div className="print-header">
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            {data.settings.logoDataUrl ? (
              <img
                src={data.settings.logoDataUrl}
                alt="لوگو"
                style={{ width: 44, height: 44, objectFit: "contain" }}
              />
            ) : (
              <DefaultLogoSvg size={44} />
            )}
            <div>
              <div style={{ fontSize: "14px", fontWeight: 700, color: "#0a1628" }}>
                {data.settings.companyName}
              </div>
              <div style={{ fontSize: "11px", color: "#334155" }}>
                {data.settings.projectName} • {data.settings.subdomainLabel}
              </div>
            </div>
          </div>
          <div style={{ textAlign: "left", fontSize: "10.5px" }}>
            <div>
              <strong>ماه گزارش:</strong> {getMonthTitleFa(data.viewMonthKey)}
            </div>
            {effectiveRole !== "PANTRY" && (
              <div>
                <strong>شیفت پایه:</strong> {toFa(data.settings.standardShiftHours)} ساعت
              </div>
            )}
          </div>
        </div>
      )}

      <KarkardShell
        companyName={data?.settings.companyName || "شرکت نمونه صنعتی"}
        projectName={data?.settings.projectName || "پروژه اجرایی نمونه"}
        logoDataUrl={data?.settings.logoDataUrl || ""}
        pageTitle={activeNavTitle}
        userFullName={initialUser.fullName}
        userRoleLabel={userRoleLabel}
        unitName={initialUser.unit?.name}
        tehranClock={tehranClock}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        isOnline={isOnline}
        pendingSyncCount={pendingSyncCount}
        onFlushOffline={flushOfflineQueue}
        openAlerts={data?.unreadNotificationsCount ?? 0}
        showAlertsBell={true}
        onJumpAlerts={() => setModal({ type: "notifications" })}
        viewMonthKey={effectiveRole !== "PANTRY" && effectiveRole !== "SUPERVISOR" ? data?.viewMonthKey : undefined}
        monthOptions={
          effectiveRole !== "PANTRY" && effectiveRole !== "SUPERVISOR" && data
            ? data.monthStates.map((m) => ({
                monthKey: m.monthKey,
                label: getMonthTitleFa(m.monthKey),
                isLocked: m.isLocked,
              }))
            : undefined
        }
        onSwitchMonth={handleSwitchMonth}
        onOpenChangePassword={() => setModal({ type: "changePassword" })}
        onLogout={handleLogout}
        navItems={navItems}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        hideMobileDock={hideMobileDock}
        dualRoleOptions={dualRoleOptions}
      >
        {mustChangePwd && (
          <div className="mb-3 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold no-print">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              هشدار امنیتی: حساب کاربری شما همچنان از رمز عبور پیش‌فرض استفاده می‌کند. لطفاً بلافاصله رمز عبور را تغییر دهید.
            </span>
            <button
              type="button"
              className="btn-amber"
              style={{ padding: "4px 10px", fontSize: "11.5px" }}
              onClick={() => setModal({ type: "changePassword" })}
            >
              <KeyRound size={13} /> تغییر رمز عبور
            </button>
          </div>
        )}

        {!data ? (
          <div className="card rounded-2xl flex flex-col items-center justify-center gap-3 py-14">
            <div className="w-9 h-9 border-4 border-sky-700 border-t-amber-400 rounded-full animate-spin" />
            <span className="text-xs font-bold text-slate-600">
              در حال بارگذاری اطلاعات واقعی از سرور...
            </span>
          </div>
        ) : effectiveRole === "SUPERVISOR" ? (
          <SupervisorView
            data={data}
            isManagerPreview={false}
            activeTab={supTab}
            onChangeTab={setSupTab}
            jumpAlertsNonce={jumpAlertsNonce}
            onRefresh={() => loadData(viewMonth)}
            onQueueOffline={queueOffline}
            onToast={showToast}
            onOpenWorkerReport={(worker) => setModal({ type: "workerReport", worker })}
            onOpenWorkerLifetime={(workerId) => setModal({ type: "workerLifetime", workerId })}
            onOpenBatchPrint={(workers, unitName) => setModal({ type: "batchPrint", workers, unitName })}
            onOpenMachineReport={(machine) => setModal({ type: "machineReport", machine })}
            onOpenMachineLifetime={(machineId) => setModal({ type: "machineLifetime", machineId })}
            onOpenOfficialMehr={(unitId) => setModal({ type: "officialMehr", unitId })}
            onOpenUnlockRequest={(unitId, dateKey, label, scope) =>
              setModal({ type: "unlockRequest", unitId, dateKey, label, scope })
            }
            onAddMachine={(cat, unitId) => setModal({ type: "machineForm", machine: null, cat, unitId })}
            onEditMachine={(machine) =>
              setModal({
                type: "machineForm",
                machine,
                cat: machine.category as "LIGHT" | "HEAVY",
                unitId: machine.unitId,
              })
            }
            onOpenNewTransfer={(bundle) => setModal({ type: "transfer", bundle })}
            onOpenNewBundle={() => setModal({ type: "bundle" })}
            onOpenGuestWorker={(unitId, dateKey) => setModal({ type: "guest", kind: "worker", unitId, dateKey })}
            onOpenGuestMachine={(unitId, dateKey) => setModal({ type: "guest", kind: "machine", unitId, dateKey })}
            onOpenCellComments={(worker, jDay) => setModal({ type: "cellComments", worker, jDay })}
            onOpenNotifications={() => setModal({ type: "notifications" })}
          />
        ) : isExecutivePanel ? (
          <ManagerView
            data={data}
            activeTab={managerTab}
            onChangeTab={setManagerTab}
            jumpAlertsNonce={jumpAlertsNonce}
            jumpTabReq={jumpTabReq}
            onSwitchMonth={handleSwitchMonth}
            onRefresh={() => loadData(viewMonth)}
            onToast={showToast}
            onOpenChecklist={() => setModal({ type: "checklist" })}
            onOpenSendNotification={() => setModal({ type: "notifications", initialTab: "send" })}
            onOpenWorkerReport={(worker) => setModal({ type: "workerReport", worker })}
            onOpenWorkerLifetime={(workerId) => setModal({ type: "workerLifetime", workerId })}
            onOpenMachineReport={(machine) => setModal({ type: "machineReport", machine })}
            onOpenMachineLifetime={(machineId) => setModal({ type: "machineLifetime", machineId })}
            onOpenOfficialMehr={(unitId) => setModal({ type: "officialMehr", unitId })}
            onOpenOfficialMordad={(unitId) => setModal({ type: "officialMordad", unitId })}
            onAddWorker={() => setModal({ type: "workerForm", worker: null })}
            onEditWorker={(worker) => setModal({ type: "workerForm", worker })}
            onExitWorker={(worker) => setModal({ type: "exitWorker", worker })}
            onAddMachine={(cat) =>
              setModal({
                type: "machineForm",
                machine: null,
                cat,
                unitId: data.units.find((u) => u.id === "u_machinery")?.id || data.units[0]?.id || "",
              })
            }
            onEditMachine={(machine) =>
              setModal({
                type: "machineForm",
                machine,
                cat: machine.category as "LIGHT" | "HEAVY",
                unitId: machine.unitId,
              })
            }
            onExitMachine={(machine) => setModal({ type: "exitMachine", machine })}
            onOpenDeductions={(worker) => setModal({ type: "workerDeductions", worker })}
            onOpenPayslip={(worker) => setModal({ type: "workerPayslip", worker })}
            onOpenCellComments={(worker, jDay) => setModal({ type: "cellComments", worker, jDay })}
            onEditAttCell={(worker, jDay, existing) => setModal({ type: "editAttCell", worker, jDay, existing })}
            onEditMachCell={(machine, jDay, existing) => setModal({ type: "editMachCell", machine, jDay, existing })}
            onEditMachMeta={(machine, existing) => setModal({ type: "editMachMeta", machine, existing })}
            onAddUnit={() => setModal({ type: "unitForm", unit: null })}
            onEditUnit={(unit) => setModal({ type: "unitForm", unit })}
            onAllocateUnit={(unit) => setModal({ type: "unitAlloc", unit })}
            onAddUser={(prefill) =>
              setModal({
                type: "userForm",
                user: null,
                defaultRole: prefill?.role,
                defaultUnitId: prefill?.unitId,
                defaultFullName: prefill?.fullName,
              })
            }
            onEditUser={(user) => setModal({ type: "userForm", user })}
            onUnlockSlot={(unitId, dateKey, label) => setModal({ type: "unlock", unitId, dateKey, label })}
            onOpenNewTransfer={(bundle) => setModal({ type: "transfer", bundle })}
            onOpenNewBundle={() => setModal({ type: "bundle" })}
            onQueueOffline={queueOffline}
            onOpenBatchPrint={(workers, unitName) => setModal({ type: "batchPrint", workers, unitName })}
            onOpenUnlockRequest={(unitId, dateKey, label, scope) =>
              setModal({ type: "unlockRequest", unitId, dateKey, label, scope })
            }
            onOpenGuestWorker={(unitId, dateKey) => setModal({ type: "guest", kind: "worker", unitId, dateKey })}
            onOpenGuestMachine={(unitId, dateKey) => setModal({ type: "guest", kind: "machine", unitId, dateKey })}
          />
        ) : effectiveRole === "PANTRY" ? (
          <PantryView
            data={data}
            activeTab={pantryTab}
            onChangeTab={setPantryTab}
            onToast={showToast}
          />
        ) : (
          <HrView
            data={data}
            activeTab={hrTab}
            onChangeTab={setHrTab}
            jumpAlertsNonce={jumpAlertsNonce}
            onSwitchMonth={handleSwitchMonth}
            onRefresh={() => loadData(viewMonth)}
            onToast={showToast}
            onOpenWorkerReport={(worker) => setModal({ type: "workerReport", worker })}
            onOpenWorkerLifetime={(workerId) => setModal({ type: "workerLifetime", workerId })}
            onOpenOfficialMehr={(unitId) => setModal({ type: "officialMehr", unitId })}
            onOpenOfficialMordad={(unitId) => setModal({ type: "officialMordad", unitId })}
            onOpenDeductions={(worker) => setModal({ type: "workerDeductions", worker })}
            onOpenPayslip={(worker) => setModal({ type: "workerPayslip", worker })}
            onAddWorker={() => setModal({ type: "workerForm", worker: null })}
            onEditWorker={(worker) => setModal({ type: "workerForm", worker })}
            onExitWorker={(worker) => setModal({ type: "exitWorker", worker })}
            onOpenCellComments={(worker, jDay) => setModal({ type: "cellComments", worker, jDay })}
          />
        )}
      </KarkardShell>

      {/* Modals */}
      {data && modal?.type === "officialMehr" && (
        <OfficialMehrReportModal
          workers={data.workers}
          units={data.units}
          unitIdFilter={modal.unitId}
          attendance={data.attendance}
          viewMonthKey={data.viewMonthKey}
          settings={data.settings}
          monthLocked={isMonthLocked}
          onClose={() => setModal(null)}
        />
      )}
      {data && modal?.type === "officialMordad" && (
        <OfficialMordadPayrollModal
          workers={data.workers}
          units={data.units}
          unitIdFilter={modal.unitId}
          attendance={data.attendance}
          workerMonthlyPayrolls={data.workerMonthlyPayrolls || []}
          workerRateHistory={data.workerRateHistory}
          viewMonthKey={data.viewMonthKey}
          settings={data.settings}
          customHolidays={data.customHolidays}
          monthLocked={isMonthLocked}
          allowLockedEdit={isExecutivePanel}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
          onClose={() => setModal(null)}
        />
      )}
      {data && modal?.type === "unlockRequest" && (
        <UnlockRequestModal
          unitId={modal.unitId}
          dateKey={modal.dateKey}
          label={modal.label}
          defaultScope={modal.scope}
          workers={data.workers}
          defaultMinutes={data.settings.defaultUnlockMinutes || 240}
          onClose={() => setModal(null)}
          onSubmitted={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "checklist" && (
        <PreCloseChecklistModal
          data={data}
          onClose={() => setModal(null)}
          onLocked={() => loadData(viewMonth)}
          onJump={(tab) => setJumpTabReq({ tab, nonce: Date.now() })}
          onToast={showToast}
        />
      )}
      {modal?.type === "changePassword" && (
        <ChangePasswordModal
          onClose={() => setModal(null)}
          onChanged={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "unitAlloc" && (
        <UnitAllocationModal
          unit={modal.unit}
          units={data.units}
          workers={data.workers}
          machines={data.machines}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "editAttCell" && (
        <EditAttendanceCellModal
          worker={modal.worker}
          monthKey={data.viewMonthKey}
          jDay={modal.jDay}
          dateKey={dateKeyForDay(data.viewMonthKey, modal.jDay)}
          existing={modal.existing}
          stdHours={data.settings.standardShiftHours}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "editMachCell" && (
        <EditMachineCellModal
          machine={modal.machine}
          monthKey={data.viewMonthKey}
          jDay={modal.jDay}
          dateKey={dateKeyForDay(data.viewMonthKey, modal.jDay)}
          existing={modal.existing}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "editMachMeta" && (
        <EditMachineMonthlyMetaModal
          machine={modal.machine}
          monthKey={data.viewMonthKey}
          existing={modal.existing}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "workerReport" && (
        <WorkerReportModal
          worker={modal.worker}
          units={data.units}
          attendance={data.attendance}
          viewMonthKey={data.viewMonthKey}
          settings={data.settings}
          customHolidays={data.customHolidays}
          monthLocked={isMonthLocked}
          onClose={() => setModal(null)}
        />
      )}
      {data && modal?.type === "batchPrint" && (
        <BatchPrintModal
          workers={modal.workers}
          units={data.units}
          unitName={modal.unitName}
          attendance={data.attendance}
          viewMonthKey={data.viewMonthKey}
          settings={data.settings}
          customHolidays={data.customHolidays}
          monthLocked={isMonthLocked}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === "workerLifetime" && (
        <WorkerLifetimeModal workerId={modal.workerId} onClose={() => setModal(null)} />
      )}
      {data && modal?.type === "machineReport" && (
        <MachineReportModal
          machine={modal.machine}
          machineLogs={data.machineLogs}
          machineMonthlyMeta={data.machineMonthlyMeta}
          machineRateHistory={data.machineRateHistory}
          viewMonthKey={data.viewMonthKey}
          settings={data.settings}
          customHolidays={data.customHolidays}
          monthLocked={isMonthLocked}
          hideFinancials={!isExecutivePanel}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === "machineLifetime" && (
        <MachineLifetimeModal machineId={modal.machineId} onClose={() => setModal(null)} />
      )}
      {data && modal?.type === "workerForm" && (
        <WorkerFormModal
          worker={modal.worker}
          units={data.units}
          users={data.users}
          workerCategoriesJson={data.settings.workerCategoriesJson}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "exitWorker" && (
        <ExitWorkerModal
          worker={modal.worker}
          defaultDate={data.liveDays[0]?.fullJalali || ""}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "workerDeductions" && (
        <WorkerDeductionsModal
          userRole={data.user.role}
          worker={modal.worker}
          monthKey={data.viewMonthKey}
          attendance={data.attendance}
          monthlyAdj={(data.workerMonthlyPayrolls || []).find((p) => p.workerId === modal.worker.id && p.monthKey === data.viewMonthKey) || null}
          rateHistory={data.workerRateHistory}
          settings={data.settings}
          customHolidays={data.customHolidays}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "workerPayslip" && (
        <WorkerPayslipModal
          worker={modal.worker}
          unitName={data.units.find((u) => u.id === modal.worker.unitId)?.name || "—"}
          attendance={data.attendance}
          monthlyAdj={(data.workerMonthlyPayrolls || []).find((p) => p.workerId === modal.worker.id && p.monthKey === data.viewMonthKey) || null}
          rateHistory={data.workerRateHistory}
          viewMonthKey={data.viewMonthKey}
          settings={data.settings}
          customHolidays={data.customHolidays}
          monthLocked={isMonthLocked}
          onClose={() => setModal(null)}
        />
      )}
      {data && modal?.type === "exitMachine" && (
        <ExitMachineModal
          machine={modal.machine}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "machineForm" && (
        <MachineFormModal
          machine={modal.machine}
          defaultCat={modal.cat}
          defaultUnitId={modal.unitId}
          units={data.units}
          hideFinancials={!isExecutivePanel}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "notifications" && (
        <NotificationsCenterModal
          notifications={data.notifications || []}
          unreadCount={data.unreadNotificationsCount || 0}
          user={data.user}
          units={data.units}
          users={data.users}
          canSend={isExecutivePanel || effectiveRole === "ADMIN_HR"}
          initialTab={modal.initialTab}
          onClose={() => setModal(null)}
          onRefresh={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data &&
        modal === null &&
        (data.unreadNotificationsCount || 0) > 0 &&
        (() => {
          const unreadList = (data.notifications || []).filter((n) => !n.isRead);
          const sig = unreadList.map((n) => n.id).join(",");
          if (!sig || dismissedNotifSig === sig) return null;
          return (
            <UnreadNotificationsPopup
              notifications={unreadList}
              onDismiss={() => setDismissedNotifSig(sig)}
              onOpenCenter={() => {
                setDismissedNotifSig(sig);
                setModal({ type: "notifications", initialTab: "inbox" });
              }}
              onMarkAllRead={async () => {
                setDismissedNotifSig(sig);
                await fetch("/api/notifications", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "read_all" }),
                });
                await loadData(viewMonth);
              }}
            />
          );
        })()}
      {data && modal?.type === "cellComments" && (
        <AttendanceCellCommentsModal
          worker={modal.worker}
          monthKey={data.viewMonthKey}
          jDay={modal.jDay}
          dateKey={dateKeyForDay(data.viewMonthKey, modal.jDay)}
          comments={data.attendanceComments || []}
          canReview={isExecutivePanel || effectiveRole === "ADMIN_HR"}
          canApplyToAttendance={isExecutivePanel}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {modal?.type === "unitForm" && (
        <UnitFormModal
          unit={modal.unit}
          workers={data?.workers || []}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "userForm" && (
        <UserFormModal
          userObj={modal.user}
          units={data.units}
          defaultRole={modal.defaultRole}
          defaultUnitId={modal.defaultUnitId}
          defaultFullName={modal.defaultFullName}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {modal?.type === "unlock" && (
        <UnlockSlotModal
          unitId={modal.unitId}
          dateKey={modal.dateKey}
          label={modal.label}
          defaultMinutes={data?.settings.defaultUnlockMinutes || 240}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "guest" && (
        <GuestPickModal
          kind={modal.kind}
          unitId={modal.unitId}
          dateKey={modal.dateKey}
          data={data}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "transfer" && (
        <NewTransferModal
          bundle={modal.bundle}
          data={data}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
      {data && modal?.type === "bundle" && (
        <NewBundleModal
          data={data}
          onClose={() => setModal(null)}
          onSaved={() => loadData(viewMonth)}
          onToast={showToast}
        />
      )}
    </>
  );
}
