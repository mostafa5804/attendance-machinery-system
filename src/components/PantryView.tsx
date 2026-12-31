"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Download,
  Lock,
  MapPin,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  Truck,
  Unlock,
  UserCheck,
  Users,
  Utensils,
  XCircle,
} from "lucide-react";
import { getMonthTitleFa, toFa } from "@/lib/jalali";
import type { BootstrapResponse, PantryLocationSplitDTO } from "@/lib/types";
import { JalaliDatePicker } from "./JalaliDatePicker";

interface PresentWorkerItem {
  workerId: string;
  personKey: string;
  fullName: string;
  role: string;
  unitId?: string;
  unitName?: string;
  included: boolean;
  delivered: boolean;
  deliveredAt: string | null;
  deliveredBy: string;
}

interface PantryUnitRow {
  unitId: string;
  unitCode: string;
  unitName: string;
  supervisorName: string;
  totalActiveWorkers: number;
  presentCount: number;
  lunchCount: number;
  deliveredCount: number;
  presentWorkers: PresentWorkerItem[];
  locationSplits: PantryLocationSplitDTO[];
  submissionStatus: "submitted" | "draft" | "pending";
}

interface RentedDriverItem {
  personKey: string;
  displayName: string;
  machines: string[];
  unitName: string;
  included: boolean;
  delivered?: boolean;
  deliveredAt?: string | null;
  deliveredBy?: string;
}

interface ManualEntryItem {
  id: string;
  section: "client" | "guest";
  fullName: string;
  count: number;
  hostUnitId: string;
  hostUnitName: string;
  note: string;
  createdBy: string;
}

interface DailyResponse {
  dateKey: string;
  monthKey: string;
  jalaliLabel: string;
  daySummary: {
    status: string;
    foodNote: string;
    finalizedBy: string;
  };
  units: PantryUnitRow[];
  supervisionWorkers?: PresentWorkerItem[];
  rentedList: RentedDriverItem[];
  dedupedWithPersonnel: number;
  clientEntries: ManualEntryItem[];
  guestEntries: ManualEntryItem[];
  locationSummary: { location: string; count: number; units: { unitName: string; count: number }[] }[];
  totals: {
    autoPresent: number;
    personnelLunch: number;
    rentedLunch: number;
    supervisionLunch?: number;
    clientLunch: number;
    guestLunch: number;
    grandLunch: number;
    totalDelivered: number;
    submittedUnits: number;
    totalUnits: number;
  };
}

interface MonthlyResponse {
  monthKey: string;
  monthTitle: string;
  days: {
    jDay: number;
    dateKey: string;
    jalaliLabel: string;
    autoPresent: number;
    rented?: number;
    supClient: number;
    guests: number;
    grandLunch: number;
    foodNote: string;
  }[];
  totals: {
    autoPresent: number;
    rented?: number;
    supClient: number;
    guests: number;
    grandLunch: number;
  };
}

export type PantryTab = "daily" | "monthly";

export function PantryView({
  data,
  activeTab,
  onChangeTab,
  onToast,
}: {
  data: BootstrapResponse;
  activeTab?: PantryTab;
  onChangeTab?: (tab: PantryTab) => void;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
}) {
  const isFullAccess = data.user.role === "MANAGER" || data.user.role === "SITE_SUPERVISOR";
  const [internalTab, setInternalTab] = useState<PantryTab>("daily");
  const tab = activeTab ?? internalTab;
  const setTab = (t: PantryTab) => {
    setInternalTab(t);
    onChangeTab?.(t);
  };

  const [sectionTab, setSectionTab] = useState<"personnel" | "rented" | "client" | "guest">("personnel");
  const [dateKey, setDateKey] = useState(data.liveDays[0]?.key || "");
  const [monthKey, setMonthKey] = useState(data.viewMonthKey || data.settings.activeMonthKey);
  const [daily, setDaily] = useState<DailyResponse | null>(null);
  const [monthly, setMonthly] = useState<MonthlyResponse | null>(null);
  const [foodNote, setFoodNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  // All checklist accordions start CLOSED by default
  const [expandedUnits, setExpandedUnits] = useState<Record<string, boolean>>({});
  const [supChecklistOpen, setSupChecklistOpen] = useState(false);

  // Manual entry form state (Client / Supervision / Guest)
  const [newName, setNewName] = useState("");
  const [newCount, setNewCount] = useState(1);
  const [newHostUnitId, setNewHostUnitId] = useState("");
  const [newNote, setNewNote] = useState("");
  const [addingEntry, setAddingEntry] = useState(false);

  const noteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (data.viewMonthKey) setMonthKey(data.viewMonthKey);
  }, [data.viewMonthKey]);

  const loadDaily = useCallback(
    async (dk: string) => {
      setLoading(true);
      try {
        const q = dk ? `?dateKey=${encodeURIComponent(dk)}` : "";
        const res = await fetch(`/api/pantry/daily${q}`, { cache: "no-store" });
        const json = (await res.json()) as DailyResponse & { error?: string };
        if (!res.ok) {
          onToast(json.error || "خطا در دریافت آمار آبدارخانه", "warn");
          return;
        }
        setDaily(json);
        setFoodNote(json.daySummary.foodNote || "");
        if (!dk && json.dateKey) setDateKey(json.dateKey);
      } catch {
        onToast("خطا در ارتباط با سرور", "warn");
      } finally {
        setLoading(false);
      }
    },
    [onToast]
  );

  const loadMonthly = useCallback(async (mk: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/pantry/monthly?monthKey=${encodeURIComponent(mk)}`, { cache: "no-store" });
      const json = (await res.json()) as MonthlyResponse & { error?: string };
      if (res.ok) setMonthly(json);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "daily") loadDaily(dateKey);
    else loadMonthly(monthKey);
  }, [tab, dateKey, monthKey, loadDaily, loadMonthly]);

  const isFinalized = daily?.daySummary.status === "finalized";
  const isLocked = isFinalized && !isFullAccess;

  // PRIMARY ACTION: Instant Lunch Delivery Checklist toggle (تحویل ناهار شد / نشد)
  async function toggleDelivered(
    targetId: string,
    section: "personnel" | "rented" | "supervision",
    nextDelivered: boolean
  ) {
    if (!daily || isLocked) return;
    setSaveState("saving");
    setDaily((prev) => {
      if (!prev) return prev;
      if (section === "personnel") {
        const units = prev.units.map((u) => {
          const workers = u.presentWorkers.map((w) =>
            w.workerId === targetId ? { ...w, delivered: nextDelivered } : w
          );
          const deliveredCount = workers.filter((w) => w.included && w.delivered).length;
          return { ...u, presentWorkers: workers, deliveredCount };
        });
        const manualExtras =
          prev.guestEntries.reduce((s, e) => s + e.count, 0) +
          prev.clientEntries.reduce((s, e) => s + e.count, 0);
        const totalDeliv =
          units.reduce((s, u) => s + u.deliveredCount, 0) +
          prev.rentedList.filter((r) => r.included && r.delivered).length +
          (prev.supervisionWorkers || []).filter((w) => w.included && w.delivered).length +
          manualExtras;
        return { ...prev, units, totals: { ...prev.totals, totalDelivered: totalDeliv } };
      } else if (section === "supervision") {
        const supervisionWorkers = (prev.supervisionWorkers || []).map((w) =>
          w.workerId === targetId ? { ...w, delivered: nextDelivered } : w
        );
        const manualExtras =
          prev.guestEntries.reduce((s, e) => s + e.count, 0) +
          prev.clientEntries.reduce((s, e) => s + e.count, 0);
        const totalDeliv =
          prev.units.reduce((s, u) => s + u.deliveredCount, 0) +
          prev.rentedList.filter((r) => r.included && r.delivered).length +
          supervisionWorkers.filter((w) => w.included && w.delivered).length +
          manualExtras;
        return { ...prev, supervisionWorkers, totals: { ...prev.totals, totalDelivered: totalDeliv } };
      } else {
        const rentedList = prev.rentedList.map((r) =>
          r.personKey === targetId ? { ...r, delivered: nextDelivered } : r
        );
        const manualExtras =
          prev.guestEntries.reduce((s, e) => s + e.count, 0) +
          prev.clientEntries.reduce((s, e) => s + e.count, 0);
        const totalDeliv =
          prev.units.reduce((s, u) => s + u.deliveredCount, 0) +
          rentedList.filter((r) => r.included && r.delivered).length +
          (prev.supervisionWorkers || []).filter((w) => w.included && w.delivered).length +
          manualExtras;
        return { ...prev, rentedList, totals: { ...prev.totals, totalDelivered: totalDeliv } };
      }
    });

    try {
      const res = await fetch("/api/pantry/deliver", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dateKey: daily.dateKey, workerId: targetId, delivered: nextDelivered }),
      });
      if (!res.ok) {
        await loadDaily(daily.dateKey);
        onToast("خطا در ثبت وضعیت تحویل ناهار", "warn");
      } else {
        setSaveState("saved");
      }
    } catch {
      await loadDaily(daily.dateKey);
    }
  }

  async function toggleUnitDeliveredAll(unitId: string, nextDelivered: boolean) {
    if (!daily || isLocked) return;
    setSaveState("saving");
    try {
      const res = await fetch("/api/pantry/deliver", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dateKey: daily.dateKey, unitId, delivered: nextDelivered, deliveredAll: true }),
      });
      if (res.ok) {
        setSaveState("saved");
        await loadDaily(daily.dateKey);
      } else {
        onToast("خطا در ثبت تحویل گروهی", "warn");
      }
    } catch {
      onToast("خطا در ارتباط با سرور", "warn");
    }
  }

  // SECONDARY ACTION: Lunch Opt-Out (انصراف از ناهار)
  async function toggleOptOut(
    personKey: string,
    section: "personnel" | "rented" | "supervision",
    displayName: string,
    nextIncluded: boolean
  ) {
    if (!daily || isLocked) return;
    setSaveState("saving");
    setDaily((prev) => {
      if (!prev) return prev;
      if (section === "personnel") {
        let pLunch = 0;
        const units = prev.units.map((u) => {
          const workers = u.presentWorkers.map((w) => (w.personKey === personKey ? { ...w, included: nextIncluded } : w));
          const lunchCount = workers.filter((w) => w.included).length;
          const deliveredCount = workers.filter((w) => w.included && w.delivered).length;
          pLunch += lunchCount;
          return { ...u, presentWorkers: workers, lunchCount, deliveredCount };
        });
        return {
          ...prev,
          units,
          totals: {
            ...prev.totals,
            personnelLunch: pLunch,
            grandLunch: pLunch + prev.totals.rentedLunch + prev.totals.clientLunch + prev.totals.guestLunch,
          },
        };
      } else if (section === "supervision") {
        const supervisionWorkers = (prev.supervisionWorkers || []).map((w) =>
          w.personKey === personKey ? { ...w, included: nextIncluded } : w
        );
        const supLunch = supervisionWorkers.filter((w) => w.included).length;
        const clientManual = prev.clientEntries.reduce((s, e) => s + e.count, 0);
        const cLunch = supLunch + clientManual;
        return {
          ...prev,
          supervisionWorkers,
          totals: {
            ...prev.totals,
            supervisionLunch: supLunch,
            clientLunch: cLunch,
            grandLunch: prev.totals.personnelLunch + prev.totals.rentedLunch + cLunch + prev.totals.guestLunch,
          },
        };
      } else {
        const rentedList = prev.rentedList.map((r) => (r.personKey === personKey ? { ...r, included: nextIncluded } : r));
        const rLunch = rentedList.filter((r) => r.included).length;
        return {
          ...prev,
          rentedList,
          totals: {
            ...prev.totals,
            rentedLunch: rLunch,
            grandLunch: prev.totals.personnelLunch + rLunch + prev.totals.clientLunch + prev.totals.guestLunch,
          },
        };
      }
    });

    try {
      const apiSec = section === "rented" ? "rented" : "personnel";
      const res = await fetch("/api/pantry/opt-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dateKey: daily.dateKey, personKey, section: apiSec, displayName, included: nextIncluded }),
      });
      if (!res.ok) {
        await loadDaily(daily.dateKey);
        onToast("خطا در ثبت انصراف از ناهار", "warn");
      } else {
        setSaveState("saved");
      }
    } catch {
      await loadDaily(daily.dateKey);
    }
  }

  async function addManualEntry(section: "client" | "guest") {
    if (!daily || !newName.trim()) {
      onToast("نام را وارد کنید.", "warn");
      return;
    }
    setAddingEntry(true);
    try {
      const res = await fetch("/api/pantry/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dateKey: daily.dateKey,
          section,
          fullName: newName.trim(),
          count: Math.max(1, Number(newCount) || 1),
          hostUnitId: newHostUnitId || undefined,
          note: newNote.trim(),
        }),
      });
      if (!res.ok) {
        const out = await res.json().catch(() => ({}));
        onToast(out.error || "خطا در ثبت", "warn");
      } else {
        setNewName("");
        setNewCount(1);
        setNewNote("");
        onToast("با موفقیت اضافه شد.", "ok");
        await loadDaily(daily.dateKey);
      }
    } finally {
      setAddingEntry(false);
    }
  }

  async function deleteManualEntry(id: string) {
    if (!daily) return;
    const res = await fetch(`/api/pantry/entries?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      await loadDaily(daily.dateKey);
    }
  }

  function handleNoteChange(val: string) {
    setFoodNote(val);
    if (!daily || isLocked) return;
    setSaveState("saving");
    if (noteTimerRef.current) clearTimeout(noteTimerRef.current);
    noteTimerRef.current = setTimeout(async () => {
      await fetch("/api/pantry/daily", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dateKey: daily.dateKey, foodNote: val }),
      });
      setSaveState("saved");
    }, 500);
  }

  async function toggleFinalize(nextStatus: "open" | "finalized") {
    if (!daily) return;
    const res = await fetch("/api/pantry/daily", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dateKey: daily.dateKey, foodNote, status: nextStatus }),
    });
    if (res.ok) {
      onToast(nextStatus === "finalized" ? "آمار ناهار امروز نهایی شد." : "قفل امروز بازگشایی شد.", "ok");
      await loadDaily(daily.dateKey);
    }
  }

  const supWorkers = daily?.supervisionWorkers || [];
  const supLunchCount = supWorkers.filter((w) => w.included).length;
  const supDelivCount = supWorkers.filter((w) => w.included && w.delivered).length;
  const supUnitId = supWorkers[0]?.unitId || "";

  return (
    <div className="space-y-3">
      {/* Compact Header — Mobile-optimized action buttons */}
      <section className="rounded-2xl bg-[#0a1628] text-white p-4 shadow-lg relative overflow-visible no-print space-y-3">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 shrink-0">
              <Utensils className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-sm sm:text-base flex items-center gap-2 flex-wrap">
                آبدارخانه و ناهار (تفکیک ۴ بخش)
                {saveState === "saving" && <span className="text-[11px] text-amber-300">در حال ذخیره...</span>}
                {saveState === "saved" && (
                  <span className="text-[11px] text-emerald-300 inline-flex items-center gap-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5" /> ذخیره شد
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-300">
                {tab === "daily" ? daily?.jalaliLabel || "..." : getMonthTitleFa(monthKey)}
              </div>
            </div>
          </div>

          <div className="flex gap-2 flex-wrap items-center w-full sm:w-auto">
            {tab === "daily" && (
              <JalaliDatePicker value={dateKey} onChange={setDateKey} title="انتخاب تاریخ" />
            )}
            <button
              type="button"
              className="min-h-[40px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
              disabled={loading}
              onClick={() => (tab === "daily" ? loadDaily(dateKey) : loadMonthly(monthKey))}
            >
              <RefreshCw className="w-4 h-4" /> بروزرسانی
            </button>
            <a
              className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5"
              style={{ textDecoration: "none" }}
              href={`/api/export/daily-pantry-html?dateKey=${encodeURIComponent(dateKey)}&view=inline`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Download className="w-4 h-4" /> HTML
            </a>
            <button
              type="button"
              className="min-h-[40px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5"
              onClick={() => window.print()}
            >
              <Printer className="w-4 h-4" /> چاپ
            </button>
          </div>
        </div>
      </section>

      {tab === "daily" && daily && (
        <>
          {/* 4 Independent Section KPI Cards + High-Contrast Grand Total */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <button
              type="button"
              onClick={() => setSectionTab("personnel")}
              className={`card rounded-2xl p-3.5 text-right transition cursor-pointer ${
                sectionTab === "personnel" ? "ring-2 ring-sky-500" : ""
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-300">۱. پرسنل</span>
                <Users className="w-4 h-4 text-sky-600" />
              </div>
              <div className="text-2xl font-black text-sky-700 dark:text-sky-400">{toFa(daily.totals.personnelLunch)}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">از {toFa(daily.totals.autoPresent)} حاضر</div>
            </button>

            <button
              type="button"
              onClick={() => setSectionTab("rented")}
              className={`card rounded-2xl p-3.5 text-right transition cursor-pointer ${
                sectionTab === "rented" ? "ring-2 ring-amber-500" : ""
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-300">۲. استیجاری</span>
                <Truck className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-black text-amber-700 dark:text-amber-400">{toFa(daily.totals.rentedLunch)}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">بدون سوئیچ تحویل</div>
            </button>

            <button
              type="button"
              onClick={() => setSectionTab("client")}
              className={`card rounded-2xl p-3.5 text-right transition cursor-pointer ${
                sectionTab === "client" ? "ring-2 ring-violet-500" : ""
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-300">۳. کارفرما و نظارت</span>
                <Building2 className="w-4 h-4 text-violet-600" />
              </div>
              <div className="text-2xl font-black text-violet-700 dark:text-violet-400">{toFa(daily.totals.clientLunch)}</div>
              <div className="text-[11px] text-violet-600 dark:text-violet-300 font-bold">
                {toFa(supLunchCount)} نظارت · {toFa(daily.clientEntries.length)} دستی
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSectionTab("guest")}
              className={`card rounded-2xl p-3.5 text-right transition cursor-pointer ${
                sectionTab === "guest" ? "ring-2 ring-cyan-500" : ""
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-300">۴. مهمانان</span>
                <Coffee className="w-4 h-4 text-cyan-600" />
              </div>
              <div className="text-2xl font-black text-cyan-700 dark:text-cyan-400">{toFa(daily.totals.guestLunch)}</div>
              <div className="text-[11px] text-cyan-600 dark:text-cyan-300 font-bold">+ ثبت دستی ({toFa(daily.guestEntries.length)})</div>
            </button>

            {/* High-Contrast Grand Total Card */}
            <div
              className="col-span-2 sm:col-span-1 rounded-2xl p-3.5 shadow-lg border border-emerald-400/30 flex flex-col justify-between"
              style={{
                background: "linear-gradient(135deg, #064e3b 0%, #047857 100%)",
                color: "#ffffff",
              }}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-extrabold text-emerald-100">جمع کل ناهار</span>
                <Utensils className="w-4 h-4 text-amber-300" />
              </div>
              <div className="text-3xl font-black text-white leading-tight">{toFa(daily.totals.grandLunch)}</div>
              <div className="text-xs font-bold text-amber-200 mt-1">
                تعداد تحویلی: {toFa(daily.totals.totalDelivered)} از {toFa(daily.totals.grandLunch)} (شامل مهمانان)
              </div>
            </div>
          </div>

          {/* Mobile-optimized 4-Section Tab Bar (large touch targets min-h-[46px]) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 no-print">
            {(
              [
                ["personnel", "۱. پرسنل", daily.totals.personnelLunch],
                ["rented", "۲. استیجاری", daily.totals.rentedLunch],
                ["client", "۳. کارفرما و نظارت", daily.totals.clientLunch],
                ["guest", "۴. مهمانان", daily.totals.guestLunch],
              ] as const
            ).map(([key, label, cnt]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSectionTab(key)}
                className={`min-h-[46px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer flex items-center justify-between gap-1.5 border ${
                  sectionTab === key
                    ? "bg-[#0a1628] text-white border-amber-400/70 shadow-md"
                    : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-sky-400"
                }`}
              >
                <span className="truncate">{label}</span>
                <span
                  className={`px-2 py-0.5 rounded-lg text-xs font-black shrink-0 ${
                    sectionTab === key ? "bg-amber-400 text-slate-950" : "bg-slate-100 dark:bg-slate-700"
                  }`}
                >
                  {toFa(cnt)}
                </span>
              </button>
            ))}
          </div>

          {/* Location Summary Strip */}
          {daily.locationSummary.length > 0 && (
            <section className="card rounded-2xl p-3">
              <div className="text-xs font-bold mb-2 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-sky-600" /> توزیع مکانی ناهار (محل تحویل واحدها)
              </div>
              <div className="flex flex-wrap gap-2">
                {daily.locationSummary.map((loc) => (
                  <div
                    key={loc.location}
                    className="px-3 py-1.5 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/50 text-xs font-bold text-sky-900 dark:text-sky-200"
                  >
                    {loc.location}: <span className="text-sky-700 dark:text-sky-300">{toFa(loc.count)} پرس</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* SECTION 1: PERSONNEL DELIVERY CHECKLIST (All units collapsed by default!) */}
          {sectionTab === "personnel" && (
            <section className="card rounded-2xl space-y-2.5">
              <div className="text-xs sm:text-sm font-bold flex items-center justify-between flex-wrap gap-2">
                <span>۱. چک‌لیست تحویل ناهار پرسنل — روی هر واحد بزنید تا لیست باز شود</span>
                <span className="badge ok">
                  تحویل: {toFa(daily.units.reduce((s, u) => s + u.deliveredCount, 0))} / {toFa(daily.totals.personnelLunch)}
                </span>
              </div>
              {daily.units.map((u) => {
                const open = Boolean(expandedUnits[u.unitId]);
                const allDeliv = u.lunchCount > 0 && u.deliveredCount >= u.lunchCount;
                return (
                  <div key={u.unitId} className="border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 sm:p-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setExpandedUnits((p) => ({ ...p, [u.unitId]: !p[u.unitId] }))}
                        className="flex-1 min-h-[42px] flex items-center justify-between gap-2 text-right cursor-pointer min-w-0"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          {open ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                          <strong className="text-xs sm:text-sm">{u.unitName}</strong>
                          <span className={`badge ${u.submissionStatus === "submitted" ? "ok" : "warn"}`} style={{ fontSize: "10.5px" }}>
                            {u.submissionStatus === "submitted" ? "ثبت‌شده" : "در انتظار"}
                          </span>
                        </div>
                        <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0">
                          {toFa(u.deliveredCount)} / {toFa(u.lunchCount)} پرس
                        </span>
                      </button>
                      {!isLocked && u.presentWorkers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleUnitDeliveredAll(u.unitId, !allDeliv)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-bold shrink-0 cursor-pointer"
                        >
                          {allDeliv ? "لغو همه" : "تحویل همه ✓"}
                        </button>
                      )}
                    </div>
                    {open && (
                      <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-700 pantry-chk-grid">
                        {u.presentWorkers.length === 0 ? (
                          <span className="text-xs text-slate-400">حاضری ثبت نشده است.</span>
                        ) : (
                          u.presentWorkers.map((w) => (
                            <div
                              key={w.workerId}
                              className={`pantry-chk-chip min-h-[46px] ${w.included && w.delivered ? "pantry-chk-delivered" : ""}`}
                              style={!w.included ? { opacity: 0.5 } : undefined}
                            >
                              <button
                                type="button"
                                disabled={isLocked || !w.included}
                                onClick={() => toggleDelivered(w.workerId, "personnel", !w.delivered)}
                                className="flex-1 min-h-[38px] flex items-center gap-2 text-right min-w-0 cursor-pointer disabled:cursor-not-allowed"
                              >
                                <span className="pantry-chk-box">{w.included && w.delivered && <Check size={13} />}</span>
                                <span
                                  className="flex-1 truncate text-xs sm:text-sm font-bold"
                                  style={!w.included ? { textDecoration: "line-through" } : undefined}
                                >
                                  {w.fullName}
                                </span>
                                {w.included && w.delivered && (
                                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">تحویل شد</span>
                                )}
                              </button>
                              {!isLocked && (
                                <button
                                  type="button"
                                  title={w.included ? "انصراف از ناهار" : "بازگردانی به لیست ناهار"}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleOptOut(w.personKey, "personnel", w.fullName, !w.included);
                                  }}
                                  className={`min-h-[34px] px-2 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition ${
                                    w.included
                                      ? "text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                      : "text-rose-600 bg-rose-100 dark:bg-rose-950/60"
                                  }`}
                                >
                                  {w.included ? <XCircle className="w-4 h-4" /> : "انصراف"}
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          {/* SECTION 2: RENTED MACHINERY DRIVERS DELIVERY CHECKLIST */}
          {sectionTab === "rented" && (
            <section className="card rounded-2xl space-y-2.5">
              <div className="text-xs sm:text-sm font-bold flex items-center justify-between flex-wrap gap-2">
                <span>۲. چک‌لیست تحویل ناهار استیجاری (خودکار · بدون سوئیچ تحویل)</span>
                <span className="badge warn">
                  تحویل: {toFa(daily.rentedList.filter((r) => r.included && r.delivered).length)} / {toFa(daily.totals.rentedLunch)}
                </span>
              </div>
              {daily.dedupedWithPersonnel > 0 && (
                <div className="text-xs px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-800">
                  <UserCheck className="w-4 h-4 inline ml-1" />
                  {toFa(daily.dedupedWithPersonnel)} مورد مشترک با لیست «پرسنل» حذف تکرار شد. ماشین‌آلات شرکتی و استیجاری «سوئیچ تحویل» نیز در این لیست نمی‌آیند.
                </div>
              )}
              {daily.rentedList.length === 0 ? (
                <div className="text-xs text-slate-500 text-center py-4">
                  ماشین استیجاری با راننده (غیر سوئیچ تحویل) فعال برای امروز ثبت نشده است.
                </div>
              ) : (
                <div className="pantry-chk-grid">
                  {daily.rentedList.map((r) => (
                    <div
                      key={r.personKey}
                      className={`pantry-chk-chip min-h-[48px] ${r.included && r.delivered ? "pantry-chk-delivered" : ""}`}
                      style={!r.included ? { opacity: 0.5 } : undefined}
                    >
                      <button
                        type="button"
                        disabled={isLocked || !r.included}
                        onClick={() => toggleDelivered(r.personKey, "rented", !r.delivered)}
                        className="flex-1 min-h-[40px] flex items-center gap-2 text-right min-w-0 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <span className="pantry-chk-box">{r.included && r.delivered && <Check size={13} />}</span>
                        <span className="flex-1 min-w-0">
                          <span
                            className="block text-xs sm:text-sm font-bold truncate"
                            style={!r.included ? { textDecoration: "line-through" } : undefined}
                          >
                            {r.displayName}
                          </span>
                          <span className="block text-[11px] opacity-75 truncate">{r.machines.join("، ")}</span>
                        </span>
                        {r.included && r.delivered && (
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">تحویل شد</span>
                        )}
                      </button>
                      {!isLocked && (
                        <button
                          type="button"
                          title={r.included ? "انصراف از ناهار" : "بازگردانی به لیست ناهار"}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleOptOut(r.personKey, "rented", r.displayName, !r.included);
                          }}
                          className={`min-h-[34px] px-2 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition ${
                            r.included
                              ? "text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              : "text-rose-600 bg-rose-100 dark:bg-rose-950/60"
                          }`}
                        >
                          {r.included ? <XCircle className="w-4 h-4" /> : "انصراف"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* SECTION 3: CLIENT & SUPERVISION (Auto Supervision checklist ON TOP + Manual entry BELOW!) */}
          {sectionTab === "client" && (
            <section className="card rounded-2xl space-y-3.5">
              {/* Auto-filled Supervision Unit Checklist (collapsed by default) */}
              <div className="border border-violet-200 dark:border-violet-800/70 rounded-xl p-3 bg-violet-50/40 dark:bg-violet-950/20">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setSupChecklistOpen((o) => !o)}
                    className="flex-1 min-h-[42px] flex items-center justify-between gap-2 text-right cursor-pointer min-w-0"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      {supChecklistOpen ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                      <strong className="text-xs sm:text-sm text-violet-900 dark:text-violet-200">
                        نفرات واحد نظارت (خودکار از حضور و غیاب)
                      </strong>
                    </div>
                    <span className="text-xs font-extrabold text-violet-700 dark:text-violet-300 shrink-0">
                      تحویل: {toFa(supDelivCount)} / {toFa(supLunchCount)} پرس
                    </span>
                  </button>
                  {!isLocked && supWorkers.length > 0 && supUnitId && (
                    <button
                      type="button"
                      onClick={() => toggleUnitDeliveredAll(supUnitId, supDelivCount < supLunchCount)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold shrink-0 cursor-pointer"
                    >
                      {supDelivCount >= supLunchCount && supLunchCount > 0 ? "لغو همه" : "تحویل همه ✓"}
                    </button>
                  )}
                </div>

                {supChecklistOpen && (
                  <div className="mt-2.5 pt-2.5 border-t border-violet-200 dark:border-violet-800/60 pantry-chk-grid">
                    {supWorkers.length === 0 ? (
                      <span className="text-xs text-slate-500">حاضری در واحد نظارت برای امروز ثبت نشده است.</span>
                    ) : (
                      supWorkers.map((w) => (
                        <div
                          key={w.workerId}
                          className={`pantry-chk-chip min-h-[46px] ${w.included && w.delivered ? "pantry-chk-delivered" : ""}`}
                          style={!w.included ? { opacity: 0.5 } : undefined}
                        >
                          <button
                            type="button"
                            disabled={isLocked || !w.included}
                            onClick={() => toggleDelivered(w.workerId, "supervision", !w.delivered)}
                            className="flex-1 min-h-[38px] flex items-center gap-2 text-right min-w-0 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <span className="pantry-chk-box">{w.included && w.delivered && <Check size={13} />}</span>
                            <span
                              className="flex-1 truncate text-xs sm:text-sm font-bold"
                              style={!w.included ? { textDecoration: "line-through" } : undefined}
                            >
                              {w.fullName}
                            </span>
                            {w.included && w.delivered && (
                              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">تحویل شد</span>
                            )}
                          </button>
                          {!isLocked && (
                            <button
                              type="button"
                              title={w.included ? "انصراف از ناهار" : "بازگردانی به لیست ناهار"}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleOptOut(w.personKey, "supervision", w.fullName, !w.included);
                              }}
                              className={`min-h-[34px] px-2 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition ${
                                w.included
                                  ? "text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                  : "text-rose-600 bg-rose-100 dark:bg-rose-950/60"
                              }`}
                            >
                              {w.included ? <XCircle className="w-4 h-4" /> : "انصراف"}
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Manual Client / Supervision Entry Form BELOW */}
              <div className="space-y-2.5">
                <div className="text-xs sm:text-sm font-bold">افزودن دستی کارفرما / نظارت (علاوه بر لیست بالا)</div>
                {!isLocked && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 items-center">
                    <input
                      className="field-input min-h-[44px] sm:col-span-4"
                      placeholder="نام نماینده کارفرما یا نظارت *"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                    />
                    <div className="sm:col-span-3 min-h-[44px] flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <span className="text-xs font-bold text-slate-500">تعداد:</span>
                      <div className="mini-stepper">
                        <button
                          type="button"
                          className="mini-step-btn"
                          style={{ width: "32px", height: "32px", fontSize: "16px" }}
                          disabled={newCount <= 1}
                          onClick={() => setNewCount((c) => Math.max(1, c - 1))}
                        >
                          −
                        </button>
                        <span className="mini-step-val nonzero" style={{ minWidth: "28px", fontSize: "14px" }}>
                          {toFa(newCount)}
                        </span>
                        <button
                          type="button"
                          className="mini-step-btn"
                          style={{ width: "32px", height: "32px", fontSize: "16px" }}
                          disabled={newCount >= 200}
                          onClick={() => setNewCount((c) => Math.min(200, c + 1))}
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <select
                      className="field-select min-h-[44px] sm:col-span-3"
                      value={newHostUnitId}
                      onChange={(e) => setNewHostUnitId(e.target.value)}
                    >
                      <option value="">واحد میزبان (عمومی)</option>
                      {data.units
                        .filter((u) => u.status !== "inactive")
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      className="btn-primary min-h-[44px] sm:col-span-2 justify-center text-sm font-extrabold"
                      disabled={addingEntry}
                      onClick={() => addManualEntry("client")}
                    >
                      <Plus size={16} /> افزودن
                    </button>
                    <input
                      className="field-input min-h-[42px] sm:col-span-12"
                      placeholder="توضیحات اختیاری..."
                      value={newNote}
                      onChange={(e) => setNewNote(e.target.value)}
                    />
                  </div>
                )}

                {daily.clientEntries.length === 0 ? (
                  <div className="text-xs text-slate-500 text-center py-2">مورد دستی ثبت نشده است.</div>
                ) : (
                  <div className="space-y-1.5">
                    {daily.clientEntries.map((it) => (
                      <div key={it.id} className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold">
                            {it.fullName} <span className="badge ok mr-1">{toFa(it.count)} پرس</span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            واحد میزبان: {it.hostUnitName}
                            {it.note ? ` · ${it.note}` : ""}
                          </div>
                        </div>
                        {!isLocked && (
                          <button
                            type="button"
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 cursor-pointer"
                            onClick={() => deleteManualEntry(it.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* SECTION 4: GUESTS MANUAL ENTRIES */}
          {sectionTab === "guest" && (
            <section className="card rounded-2xl space-y-3">
              <div className="text-xs sm:text-sm font-bold">۴. ثبت دستی مهمانان (نام، تعداد پرس، واحد میزبان)</div>
              {!isLocked && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 items-center">
                  <input
                    className="field-input min-h-[44px] sm:col-span-4"
                    placeholder="نام مهمان *"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                  <div className="sm:col-span-3 min-h-[44px] flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <span className="text-xs font-bold text-slate-500">تعداد:</span>
                    <div className="mini-stepper">
                      <button
                        type="button"
                        className="mini-step-btn"
                        style={{ width: "32px", height: "32px", fontSize: "16px" }}
                        disabled={newCount <= 1}
                        onClick={() => setNewCount((c) => Math.max(1, c - 1))}
                      >
                        −
                      </button>
                      <span className="mini-step-val nonzero" style={{ minWidth: "28px", fontSize: "14px" }}>
                        {toFa(newCount)}
                      </span>
                      <button
                        type="button"
                        className="mini-step-btn"
                        style={{ width: "32px", height: "32px", fontSize: "16px" }}
                        disabled={newCount >= 200}
                        onClick={() => setNewCount((c) => Math.min(200, c + 1))}
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <select
                    className="field-select min-h-[44px] sm:col-span-3"
                    value={newHostUnitId}
                    onChange={(e) => setNewHostUnitId(e.target.value)}
                  >
                    <option value="">واحد میزبان (عمومی)</option>
                    {data.units
                      .filter((u) => u.status !== "inactive")
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="btn-primary min-h-[44px] sm:col-span-2 justify-center text-sm font-extrabold"
                    disabled={addingEntry}
                    onClick={() => addManualEntry("guest")}
                  >
                    <Plus size={16} /> افزودن
                  </button>
                  <input
                    className="field-input min-h-[42px] sm:col-span-12"
                    placeholder="توضیحات اختیاری..."
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                  />
                </div>
              )}

              {daily.guestEntries.length === 0 ? (
                <div className="text-xs text-slate-500 text-center py-3">مهمانی ثبت نشده است.</div>
              ) : (
                <div className="space-y-1.5">
                  {daily.guestEntries.map((it) => (
                    <div key={it.id} className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold">
                          {it.fullName} <span className="badge ok mr-1">{toFa(it.count)} پرس</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          واحد میزبان: {it.hostUnitName}
                          {it.note ? ` · ${it.note}` : ""}
                        </div>
                      </div>
                      {!isLocked && (
                        <button
                          type="button"
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 cursor-pointer"
                          onClick={() => deleteManualEntry(it.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Food Note + Finalize */}
          <section className="card rounded-2xl space-y-2.5">
            <label className="field-label">توضیحات نوع غذای امروز (ذخیره خودکار):</label>
            <textarea
              className="field-input"
              rows={2}
              disabled={isLocked}
              placeholder="مثال: چلوخورشت قیمه + ۱۲ پرس خوراک مرغ"
              value={foodNote}
              onChange={(e) => handleNoteChange(e.target.value)}
            />
            <div className="flex justify-between items-center flex-wrap gap-2 pt-1">
              <span className="text-xs text-slate-500 flex items-center gap-1">
                <Clock className="w-4 h-4" /> تمام تیک‌های تحویل به‌صورت آنی ذخیره می‌شوند.
              </span>
              {!isFinalized ? (
                <button type="button" className="btn-amber min-h-[44px] px-4 text-xs sm:text-sm font-extrabold" onClick={() => toggleFinalize("finalized")}>
                  <Lock size={15} /> نهایی‌سازی آمار امروز
                </button>
              ) : isFullAccess ? (
                <button type="button" className="btn-secondary min-h-[44px] px-4 text-xs sm:text-sm font-bold" onClick={() => toggleFinalize("open")}>
                  <Unlock size={15} /> بازگشایی
                </button>
              ) : null}
            </div>
          </section>
        </>
      )}

      {tab === "monthly" && monthly && (
        <section className="card rounded-2xl">
          <div className="section-title mb-2">گزارش ماهانه تغذیه — {monthly.monthTitle}</div>
          <div className="table-wrap">
            <table className="readiness-table" style={{ fontSize: "11.5px" }}>
              <thead>
                <tr>
                  <th>تاریخ</th>
                  <th>پرسنل</th>
                  <th>استیجاری</th>
                  <th>کارفرما و نظارت</th>
                  <th>مهمانان</th>
                  <th>جمع کل ناهار</th>
                  <th className="text-right">توضیحات</th>
                </tr>
              </thead>
              <tbody>
                {monthly.days.map((d) => (
                  <tr key={d.dateKey}>
                    <td>{d.jalaliLabel}</td>
                    <td>{toFa(d.autoPresent)}</td>
                    <td>{toFa(d.rented || 0)}</td>
                    <td>{toFa(d.supClient)}</td>
                    <td>{toFa(d.guests)}</td>
                    <td>
                      <strong>{toFa(d.grandLunch)}</strong>
                    </td>
                    <td className="text-right">{d.foodNote || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
