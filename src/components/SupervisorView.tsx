"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Edit2,
  FileText,
  Grid3X3,
  Info,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  Truck,
  Unlock,
  UserPlus,
  Users,
  Wrench,
  X,
} from "lucide-react";
import {
  WEEKDAY_FA,
  formatDurationFa,
  getMachineShifts,
  isFridayJ,
  isHolidayOrFriday,
  toFa,
} from "@/lib/jalali";
import { getLockInfo, getPendingTransfersCount, isSupervisionUnit, sortWorkers, type WorkerSortMode } from "@/lib/domain";
import type { BootstrapResponse, CrewBundleDTO, MachineDTO, WorkerDTO } from "@/lib/types";
import { AlertsPanel } from "./AlertsPanel";
import { TransfersPanel } from "./TransfersPanel";
import { PersonnelMatrix } from "./PersonnelMatrix";
import { MachineryMatrix } from "./MachineryMatrix";
import { UnlockRequestsPanel } from "./UnlockRequestsPanel";
import { LeaveRequestsPanel } from "./LeaveRequestsPanel";

export type SupervisorTab = "home" | "attendance" | "machinery" | "myMonthly" | "leaves" | "unlocks" | "transfers" | "alerts";

function CountdownBadge({ expiresAtMs }: { expiresAtMs: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const rem = Math.max(0, expiresAtMs - now);
  return (
    <span className="countdown-badge">
      <Clock size={12} /> {formatDurationFa(rem)}
    </span>
  );
}

function SupervisorMealLocationCard({
  unitId,
  dateKey,
  presentCount,
  isRO,
  onToast,
}: {
  unitId: string;
  dateKey: string;
  presentCount: number;
  isRO: boolean;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<{ location: string; count: number; note?: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!unitId || !dateKey) return;
    setLoading(true);
    fetch(`/api/pantry/locations?dateKey=${encodeURIComponent(dateKey)}&unitId=${encodeURIComponent(unitId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.splits) setRows(d.splits.map((s: { location: string; count: number; note?: string }) => ({ location: s.location, count: s.count, note: s.note || "" })));
      })
      .catch(() => null)
      .finally(() => setLoading(false));
  }, [unitId, dateKey]);

  const totalSplit = rows.reduce((s, r) => s + (Number(r.count) || 0), 0);
  const rem = presentCount - totalSplit;

  async function saveSplits(copyFromPrevDay = false) {
    setSaving(true);
    try {
      const res = await fetch("/api/pantry/locations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dateKey,
          unitId,
          copyFromPrevDay,
          splits: copyFromPrevDay ? undefined : rows,
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(out.error || "خطا در ثبت محل توزیع غذا", "warn");
        return;
      }
      if (out.splits) {
        setRows(out.splits.map((s: { location: string; count: number; note?: string }) => ({ location: s.location, count: s.count, note: s.note || "" })));
      }
      onToast(copyFromPrevDay ? "توزیع مکانی غذا از دیروز کپی شد." : "توزیع مکانی غذا برای آبدارخانه ثبت شد.", "ok");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card" style={{ padding: "10px 12px" }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", cursor: "pointer" }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontWeight: 700, fontSize: "12.5px" }}>
          <MapPin size={14} color="#2563eb" />
          توزیع مکانی ناهار واحد
          {rows.length > 0 && (
            <span className="pantry-loc-chip">{toFa(rows.length)} محل · {toFa(totalSplit)} پرس</span>
          )}
        </span>
        <span style={{ fontSize: "11px", color: "var(--text-sec)" }}>{open ? "بستن ▲" : "تنظیم محل غذا ▼"}</span>
      </button>

      {open && (
        <div style={{ marginTop: "10px", paddingTop: "10px", borderTop: "1px dashed var(--border)", display: "flex", flexDirection: "column", gap: "8px" }}>
          {!isRO && (
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="micro-btn"
                onClick={() => setRows((prev) => [...prev, { location: "", count: 1, note: "" }])}
              >
                <Plus size={12} /> افزودن محل تحویل
              </button>
              <button type="button" className="micro-btn" disabled={saving} onClick={() => saveSplits(true)}>
                <Copy size={11} /> کپی از دیروز
              </button>
            </div>
          )}

          {loading ? (
            <div style={{ fontSize: "11px", color: "var(--text-sec)" }}>در حال دریافت...</div>
          ) : rows.length === 0 ? (
            <div style={{ fontSize: "11px", color: "var(--text-sec)" }}>
              محل تحویل خاصی ثبت نشده است (همه {toFa(presentCount)} نفر حاضر در کارگاه).
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {rows.map((row, idx) => (
                <div key={idx} style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                  <input
                    className="field-input"
                    disabled={isRO}
                    style={{ flex: 1, padding: "6px 8px", fontSize: "12px" }}
                    placeholder="نام محل تحویل را وارد کنید..."
                    value={row.location}
                    onChange={(e) => setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, location: e.target.value } : r)))}
                  />
                  <div className="mini-stepper" title="تعداد نفرات این محل">
                    <button
                      type="button"
                      className="mini-step-btn"
                      disabled={isRO || row.count <= 0}
                      onClick={() =>
                        setRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, count: Math.max(0, (Number(r.count) || 0) - 1) } : r))
                        )
                      }
                    >
                      −
                    </button>
                    <span className={`mini-step-val ${row.count > 0 ? "nonzero" : ""}`}>{toFa(row.count)}</span>
                    <button
                      type="button"
                      className="mini-step-btn"
                      disabled={isRO || row.count >= 500}
                      onClick={() =>
                        setRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, count: Math.min(500, (Number(r.count) || 0) + 1) } : r))
                        )
                      }
                    >
                      +
                    </button>
                  </div>
                  {!isRO && (
                    <button
                      type="button"
                      className="micro-btn"
                      style={{ color: "var(--absent)" }}
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
            <span style={{ fontSize: "11px", fontWeight: 600, color: rem < 0 ? "var(--absent)" : "var(--text-sec)" }}>
              حاضرین: {toFa(presentCount)} | تخصیص‌یافته: {toFa(totalSplit)}
              {rem > 0 ? ` | باقیمانده: ${toFa(rem)}` : rem < 0 ? ` ⚠ مازاد ${toFa(Math.abs(rem))} نفر!` : " ✓ کامل"}
            </span>
            {!isRO && (
              <button type="button" className="btn-primary" style={{ padding: "6px 14px", fontSize: "12px" }} disabled={saving} onClick={() => saveSplits(false)}>
                {saving ? "..." : "اعلام به آبدارخانه"}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

interface Props {
  data: BootstrapResponse;
  isManagerPreview: boolean;
  activeTab?: SupervisorTab;
  onChangeTab?: (tab: SupervisorTab) => void;
  jumpAlertsNonce?: number;
  onRefresh: () => Promise<void>;
  onQueueOffline?: (url: string, body: unknown) => void;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
  onOpenWorkerReport: (w: WorkerDTO) => void;
  onOpenWorkerLifetime?: (workerId: string) => void;
  onOpenBatchPrint: (workers: WorkerDTO[], unitName: string) => void;
  onOpenMachineReport: (m: MachineDTO) => void;
  onOpenMachineLifetime?: (machineId: string) => void;
  onOpenOfficialMehr: (unitId: string) => void;
  onOpenUnlockRequest: (unitId: string, dateKey: string, label: string, scope: "attendance" | "machinery") => void;
  onAddMachine: (cat: "LIGHT" | "HEAVY", unitId: string) => void;
  onEditMachine: (m: MachineDTO) => void;
  onOpenNewTransfer: (bundle?: CrewBundleDTO) => void;
  onOpenNewBundle: () => void;
  onOpenGuestWorker: (unitId: string, dateKey: string) => void;
  onOpenGuestMachine: (unitId: string, dateKey: string) => void;
  onOpenCellComments?: (w: WorkerDTO, jDay: number) => void;
  onOpenNotifications?: () => void;
}

export function SupervisorView({
  data,
  isManagerPreview,
  activeTab,
  onChangeTab,
  jumpAlertsNonce,
  onRefresh,
  onQueueOffline,
  onToast,
  onOpenWorkerReport,
  onOpenWorkerLifetime,
  onOpenBatchPrint,
  onOpenMachineReport,
  onOpenMachineLifetime,
  onOpenOfficialMehr,
  onOpenUnlockRequest,
  onAddMachine,
  onEditMachine,
  onOpenNewTransfer,
  onOpenNewBundle,
  onOpenGuestWorker,
  onOpenGuestMachine,
  onOpenCellComments,
  onOpenNotifications,
}: Props) {
  const activeUnits = data.units.filter((u) => u.status !== "inactive");
  const initialUnitId = isManagerPreview
    ? "all"
    : data.user.role === "SUPERVISOR" && data.user.unitId
    ? data.user.unitId
    : activeUnits[0]?.id || "u_exec";
  const [selectedUnitId, setSelectedUnitId] = useState(initialUnitId);
  const isAllUnits = isManagerPreview && selectedUnitId === "all";
  const unitNameMap = useMemo(() => new Map(data.units.map((u) => [u.id, u.name])), [data.units]);
  const supervisionUnitIds = useMemo(
    () => new Set(data.units.filter((u) => isSupervisionUnit(u)).map((u) => u.id)),
    [data.units]
  );
  const canViewWorkerHistory =
    data.user.role === "MANAGER" ||
    data.user.role === "SITE_SUPERVISOR" ||
    data.settings.supervisorWorkerHistoryEnabled !== false;
  const [selectedDateKey, setSelectedDateKey] = useState(data.liveDays[0]?.key || "");
  const [internalTab, setInternalTab] = useState<SupervisorTab>("attendance");
  const tab = activeTab ?? internalTab;
  const setTab = (t: SupervisorTab) => {
    setInternalTab(t);
    onChangeTab?.(t);
  };
  const [machCat, setMachCat] = useState<"LIGHT" | "HEAVY">("LIGHT");
  const [machSearch, setMachSearch] = useState("");
  const [machOwnFilter, setMachOwnFilter] = useState<"all" | "RENTED" | "COMPANY">("all");
  const [machStatusFilter, setMachStatusFilter] = useState<"all" | "active" | "standby" | "breakdown">("all");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState<WorkerSortMode>("entryDate");
  const [attViewMode, setAttViewMode] = useState<"compact" | "full">("compact");
  const [machViewMode, setMachViewMode] = useState<"compact" | "full">("compact");
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [openNoteWorkerId, setOpenNoteWorkerId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [openNoteMachineId, setOpenNoteMachineId] = useState<string | null>(null);
  const [machNoteDraft, setMachNoteDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [machSubmitting, setMachSubmitting] = useState(false);
  const [openSection, setOpenSection] = useState<"none" | "attendance" | "machinery">("none");
  const attAccordionOpen = openSection === "attendance";
  const machAccordionOpen = openSection === "machinery";
  const setAttAccordionOpen = (v: boolean | ((o: boolean) => boolean)) =>
    setOpenSection((prev) => {
      const next = typeof v === "function" ? v(prev === "attendance") : v;
      return next ? "attendance" : prev === "attendance" ? "none" : prev;
    });
  const setMachAccordionOpen = (v: boolean | ((o: boolean) => boolean)) =>
    setOpenSection((prev) => {
      const next = typeof v === "function" ? v(prev === "machinery") : v;
      return next ? "machinery" : prev === "machinery" ? "none" : prev;
    });
  const isUnifiedDaily = tab === "home" || tab === "attendance" || tab === "machinery";
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleRefresh = () => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      onRefresh().catch(() => null);
    }, 900);
  };
  useEffect(() => () => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
  }, []);
  // Optimistic local overrides for zero-latency mobile taps!
  const [optAtt, setOptAtt] = useState<Record<string, { status: string; baseHours: number; overtime: number; totalHours: number; note: string }>>({});
  const [optMach, setOptMach] = useState<Record<string, { status: string; hours: number; stopNoWork: boolean; stopUnavailable: boolean; stopRepair: boolean; stopWeather: boolean; note: string }>>({});

  useEffect(() => {
    if (jumpAlertsNonce) setTab("alerts");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpAlertsNonce]);

  useEffect(() => {
    setOptAtt({});
    setOptMach({});
  }, [data.attendance, data.machineLogs]);

  const unit = isAllUnits
    ? { id: "all", code: "all", name: "همه واحدها و جبهه‌ها (کل کارگاه)", supervisorName: data.user.fullName, phone: "", location: "", status: "active", sortOrder: 0 }
    : data.units.find((u) => u.id === selectedUnitId) || activeUnits[0];
  const day = data.liveDays.find((d) => d.key === selectedDateKey) || data.liveDays[0];
  const stdHours = data.settings.standardShiftHours || 10;
  const viewMonthLocked = Boolean(data.monthStates.find((m) => m.monthKey === data.viewMonthKey)?.isLocked);

  const unlockObj = data.unlocks.find((u) => u.unitId === unit?.id && u.dateKey === day?.key) || null;
  const monthLocked = Boolean(data.monthStates.find((m) => m.monthKey === day?.monthKey)?.isLocked);
  const lockInfo = getLockInfo({
    dateKey: day?.key || "",
    lockHours: data.settings.lockHours,
    unlock: unlockObj,
    monthLocked,
  });
  // ZERO LOCKS for MANAGER and SITE_SUPERVISOR (100% access)
  const isFullAccess = data.user.role === "MANAGER" || data.user.role === "SITE_SUPERVISOR";
  const isRO = isFullAccess ? false : lockInfo.isLocked;
  const isSupervisor = data.user.role === "SUPERVISOR";
  const pendingReqs = (data.unlockRequests || []).filter((r) => r.status === "pending").length;

  const subObj = isAllUnits
    ? activeUnits.every((u) => data.submissions.some((s) => s.unitId === u.id && s.dateKey === day?.key))
      ? { unitId: "all", dateKey: day?.key || "", submittedBy: "همه واحدها", submittedAt: "" }
      : undefined
    : data.submissions.find((s) => s.unitId === unit?.id && s.dateKey === day?.key);

  const attMap = useMemo(() => {
    const m = new Map<string, { status: string; baseHours: number; overtime: number; totalHours: number; note: string }>();
    for (const r of data.attendance) {
      if (r.dateKey === day?.key) m.set(r.workerId, r);
    }
    const prefix = `${day?.key}__`;
    for (const [k, v] of Object.entries(optAtt)) {
      if (k.startsWith(prefix)) m.set(k.slice(prefix.length), v);
    }
    return m;
  }, [data.attendance, day?.key, optAtt]);

  const machMap = useMemo(() => {
    const m = new Map<string, { machineId: string; monthKey: string; jDay: number; dateKey: string; status: string; hours: number; stopNoWork: boolean; stopUnavailable: boolean; stopRepair: boolean; stopWeather: boolean; note: string }>();
    for (const r of data.machineLogs) {
      if (r.dateKey === day?.key) m.set(r.machineId, r);
    }
    const prefix = `${day?.key}__`;
    for (const [k, v] of Object.entries(optMach)) {
      if (k.startsWith(prefix)) {
        const mid = k.slice(prefix.length);
        m.set(mid, { machineId: mid, monthKey: day?.monthKey || "", jDay: day?.jDay || 1, dateKey: day?.key || "", ...v });
      }
    }
    return m;
  }, [data.machineLogs, day?.key, day?.monthKey, day?.jDay, optMach]);

  const homeWorkers = isAllUnits
    ? data.workers.filter((w) => w.status !== "inactive")
    : data.workers.filter((w) => w.unitId === unit?.id && w.status !== "inactive");
  const guestWorkersForDay = isAllUnits
    ? []
    : data.guests
    .filter((g) => g.dateKey === day?.key && g.kind === "worker" && g.toUnitId === unit?.id)
    .map((g) => {
      const fullW = data.workers.find((w) => w.id === g.itemId);
      const lite = data.allWorkersLite.find((w) => w.id === g.itemId);
      const workerObj: WorkerDTO | null =
        fullW ||
        (lite
          ? {
              id: lite.id,
              code: lite.code,
              firstName: lite.fullName.split(" ")[0] || "",
              lastName: lite.fullName.split(" ").slice(1).join(" ") || "",
              fullName: lite.fullName,
              role: lite.role,
              empType: lite.empType,
              unitId: lite.unitId,
              status: lite.status,
              phone: "",
              nationalId: "",
              birthDate: "",
              bankName: "",
              iban: "",
              baseSalary24Days: null,
              startDate: "",
              exitDate: "",
              exitReason: "",
              monthNote: "",
            }
          : null);
      return workerObj ? { g, worker: workerObj, fromName: data.units.find((u) => u.id === g.fromUnitId)?.name || g.fromUnitId } : null;
    })
    .filter(Boolean) as { g: typeof data.guests[number]; worker: WorkerDTO; fromName: string }[];

  const guestWorkerFromMap = new Map(guestWorkersForDay.map((gw) => [gw.worker.id, gw.fromName]));

  const loanedOutWorkers = isAllUnits
    ? []
    : homeWorkers
    .map((w) => {
      const g = data.guests.find((x) => x.dateKey === day?.key && x.kind === "worker" && x.itemId === w.id && x.toUnitId !== unit?.id);
      return g ? { worker: w, toUnitName: data.units.find((u) => u.id === g.toUnitId)?.name || g.toUnitId } : null;
    })
    .filter(Boolean) as { worker: WorkerDTO; toUnitName: string }[];

  const rawHomeMachines = isAllUnits
    ? data.machines.filter((m) => m.status !== "inactive")
    : data.machines.filter((m) => m.unitId === unit?.id && m.status !== "inactive");
  const loanedOutMachineIds = new Set(
    isAllUnits
      ? []
      : data.guests
          .filter((g) => g.dateKey === day?.key && g.kind === "machine" && g.toUnitId !== unit?.id)
          .map((g) => g.itemId)
  );
  const homeMachines = rawHomeMachines.filter((m) => !loanedOutMachineIds.has(m.id));
  const guestMachinesForDay = isAllUnits
    ? []
    : data.guests
    .filter((g) => g.dateKey === day?.key && g.kind === "machine" && g.toUnitId === unit?.id)
    .map((g) => {
      const fullM = data.machines.find((m) => m.id === g.itemId);
      const lite = data.allMachinesLite.find((m) => m.id === g.itemId);
      const mObj: MachineDTO | null =
        fullM ||
        (lite
          ? {
              id: lite.id,
              code: lite.code,
              type: lite.type,
              ownershipType: lite.ownershipType,
              category: lite.category,
              ownerName: lite.ownerName,
              operatorName: "—",
              unitId: lite.unitId,
              unitRate: 0,
              deduction: 0,
              status: lite.status,
              startDate: "",
              exitDate: "",
              monthNote: "",
            }
          : null);
      return mObj ? { g, machine: mObj, fromName: data.units.find((u) => u.id === g.fromUnitId)?.name || g.fromUnitId } : null;
    })
    .filter(Boolean) as { g: typeof data.guests[number]; machine: MachineDTO; fromName: string }[];

  const guestMachineFromMap = new Map(guestMachinesForDay.map((gm) => [gm.machine.id, gm.fromName]));

  // Include guest workers & helper machines right in active editable lists!
  const activeWorkersForDay = [
    ...homeWorkers.filter((w) => !loanedOutWorkers.some((l) => l.worker.id === w.id)),
    ...guestWorkersForDay.map((gw) => gw.worker),
  ];

  const stats = useMemo(() => {
    const s = { total: 0, present: 0, absent: 0, leave: 0, mission: 0, overtime: 0, totalHours: 0, otWorkers: 0 };
    for (const w of activeWorkersForDay) {
      s.total++;
      const r = attMap.get(w.id) || { status: "present", baseHours: stdHours, overtime: 0, totalHours: stdHours };
      if (r.status === "present") s.present++;
      else if (r.status === "absent") s.absent++;
      else if (r.status === "leave") s.leave++;
      else if (r.status === "mission") s.mission++;
      const ot = Number(r.overtime) || 0;
      s.overtime += ot;
      s.totalHours += r.status === "absent" || r.status === "leave" || r.status === "settled" ? 0 : (r.totalHours || stdHours);
      if (ot > 0) s.otWorkers++;
    }
    return s;
  }, [activeWorkersForDay, attMap, stdHours]);

  const uniqueRoles = Array.from(new Set(activeWorkersForDay.map((w) => w.role))).sort();
  const filteredWorkers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = activeWorkersForDay.filter((w) => {
      const r = attMap.get(w.id) || { status: "present", overtime: 0 };
      if (filter === "overtime") {
        if ((Number(r.overtime) || 0) <= 0) return false;
      } else if (filter !== "all" && r.status !== filter) return false;
      if (q && !`${w.fullName} ${w.code} ${w.role}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return sortWorkers(list, sort);
  }, [activeWorkersForDay, attMap, filter, search, sort]);

  const selectedCount = Object.values(selectedIds).filter(Boolean).length;
  const openAlerts = data.alerts.filter((a) => a.alertStatus !== "done").length;
  const pendingTr = getPendingTransfersCount(data.transfers);

  async function saveAttendance(
    records: { workerId: string; status: string; baseHours?: number; overtime?: number; note?: string }[],
    toastMsg?: string
  ) {
    if (!unit || !day) return;
    // Optimistic UI update — instant feedback on mobile!
    setOptAtt((prev) => {
      const next = { ...prev };
      for (const r of records) {
        const isZero = r.status === "absent" || r.status === "leave" || r.status === "settled";
        const base = isZero ? 0 : (r.baseHours ?? stdHours);
        const ot = isZero ? 0 : (r.overtime ?? 0);
        next[`${day.key}__${r.workerId}`] = {
          status: r.status,
          baseHours: base,
          overtime: ot,
          totalHours: isZero ? 0 : base + ot,
          note: r.note ?? attMap.get(r.workerId)?.note ?? "",
        };
      }
      return next;
    });

    const payload = { unitId: unit.id, dateKey: day.key, records };
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const out = await res.json();
      if (!res.ok) {
        onToast(out.error || "خطا در ذخیره حضور و غیاب", "warn");
        await onRefresh();
        return;
      }
      if (toastMsg) onToast(toastMsg, "ok");
      scheduleRefresh();
    } catch {
      if (onQueueOffline) onQueueOffline("/api/attendance", payload);
      onToast("اینترنت قطع است؛ تغییر موقتاً روی گوشی ذخیره شد و پس از اتصال ارسال می‌شود.", "warn");
    }
  }

  async function submitDay() {
    if (!unit || !day) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/attendance/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unitId: unit.id, dateKey: day.key, totalHours: stats.totalHours }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا در ثبت نهایی", "warn");
      else {
        const extra = out.autoFilledCount ? ` (${toFa(out.autoFilledCount)} نفر ثبت‌نشده به‌عنوان حاضر ذخیره شدند)` : "";
        onToast(`کارکرد روز ${day.shortJalali} ثبت نهایی شد.${extra}`, "ok");
        setAttAccordionOpen(false);
        await onRefresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function copyYesterday() {
    const idx = data.liveDays.findIndex((d) => d.key === day?.key);
    if (idx < 0 || idx >= data.liveDays.length - 1) return;
    const yKey = data.liveDays[idx + 1].key;
    const yMap = new Map(data.attendance.filter((r) => r.dateKey === yKey).map((r) => [r.workerId, r]));
    const recs = activeWorkersForDay
      .map((w) => yMap.get(w.id))
      .filter(Boolean)
      .map((r) => ({
        workerId: r!.workerId,
        status: r!.status === "unlogged" ? "present" : r!.status,
        baseHours: r!.baseHours,
        overtime: r!.overtime,
        note: r!.note,
      }));
    if (!recs.length) {
      onToast("سابقه‌ای برای دیروز یافت نشد.", "warn");
      return;
    }
    await saveAttendance(recs, "وضعیت و اضافه‌کاری دیروز با موفقیت کپی شد.");
  }

  async function saveMachineLog(payload: {
    machineId: string;
    status: "active" | "standby" | "breakdown" | "leave";
    hours: number;
    stopNoWork?: boolean;
    stopUnavailable?: boolean;
    stopRepair?: boolean;
    stopWeather?: boolean;
    note?: string;
  }) {
    if (!unit || !day) return;
    // Optimistic UI update for instant taps
    setOptMach((prev) => ({
      ...prev,
      [`${day.key}__${payload.machineId}`]: {
        status: payload.status,
        hours: payload.hours,
        stopNoWork: Boolean(payload.stopNoWork),
        stopUnavailable: Boolean(payload.stopUnavailable),
        stopRepair: Boolean(payload.stopRepair),
        stopWeather: Boolean(payload.stopWeather),
        note: payload.note ?? "",
      },
    }));

    const body = { unitId: unit.id, dateKey: day.key, ...payload };
    try {
      const res = await fetch("/api/machinery/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const out = await res.json();
      if (!res.ok) {
        onToast(out.error || "خطا در ذخیره دستگاه", "warn");
        await onRefresh();
      } else {
        scheduleRefresh();
      }
    } catch {
      if (onQueueOffline) onQueueOffline("/api/machinery/logs", body);
      onToast("آفلاین: تغییر دستگاه موقتاً روی گوشی ذخیره شد.", "warn");
    }
  }

  async function bulkMachineAction(action: "mark_all_active" | "copy_yesterday") {
    if (!unit || !day) return;
    const res = await fetch("/api/machinery/logs/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unitId: unit.id, dateKey: day.key, category: machCat, action }),
    });
    const out = await res.json();
    if (!res.ok) onToast(out.error || "خطا", "warn");
    else {
      onToast(
        action === "mark_all_active"
          ? `${toFa(out.count)} دستگاه روی حالت فعال (مبنا) ثبت شدند.`
          : `وضعیت ${toFa(out.count)} دستگاه از دیروز کپی شد.`,
        "ok"
      );
      await onRefresh();
    }
  }

  async function submitMachineryDay() {
    if (!unit || !day) return;
    setMachSubmitting(true);
    try {
      const res = await fetch("/api/machinery/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unitId: unit.id, dateKey: day.key, category: "ALL" }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا", "warn");
      else {
        onToast(`کارکرد ماشین‌آلات روز ${day.shortJalali} ثبت نهایی شد (${toFa(out.autoFilledCount)} دستگاه ذخیره خودکار).`, "ok");
        setMachAccordionOpen(false);
        await onRefresh();
      }
    } finally {
      setMachSubmitting(false);
    }
  }

  async function removeGuest(kind: "worker" | "machine", itemId: string) {
    if (!day) return;
    const res = await fetch(`/api/guests?dateKey=${encodeURIComponent(day.key)}&kind=${kind}&itemId=${encodeURIComponent(itemId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      onToast("مورد از لیست مهمان حذف و در واحد مبدا آزاد شد.", "ok");
      await onRefresh();
    }
  }

  const allEditableMachines = [...homeMachines, ...guestMachinesForDay.map((gm) => gm.machine)];
  const lightMachines = allEditableMachines.filter((m) => m.category === "LIGHT");
  const heavyMachines = allEditableMachines.filter((m) => m.category === "HEAVY");
  const rawMachList = machCat === "HEAVY" ? heavyMachines : lightMachines;
  const activeMachList = rawMachList.filter((m) => {
    if (machOwnFilter !== "all" && m.ownershipType !== machOwnFilter) return false;
    const rec = machMap.get(m.id);
    const st = rec?.status || "active";
    if (machStatusFilter !== "all" && st !== machStatusFilter) return false;
    const q = machSearch.trim().toLowerCase();
    if (q && !`${m.type} ${m.code} ${m.ownerName} ${m.operatorName}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const isLight = machCat === "LIGHT";
  const isDayHol = day ? isHolidayOrFriday(day.jYear, day.jMonth, day.jDay, data.customHolidays) : false;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      {/* Unit header card */}
      <section className="card card-navy-top" style={{ padding: "9px 10px" }}>
        {isManagerPreview ? (
          <select
            className="field-select"
            style={{ fontWeight: 700, padding: "8px" }}
            value={selectedUnitId}
            onChange={(e) => { setSelectedUnitId(e.target.value); setSelectedIds({}); }}
          >
            <option value="all">همه واحدها و جبهه‌ها (کل کارگاه — {toFa(data.workers.filter((w) => w.status !== "inactive").length)} نفر / {toFa(data.machines.filter((m) => m.status !== "inactive").length)} دستگاه)</option>
            {activeUnits.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} — {u.supervisorName}
              </option>
            ))}
          </select>
        ) : (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <div style={{ fontWeight: 700, fontSize: "13.5px", color: "var(--text)" }}>
              {unit?.name || "واحد من"} — سرپرست: {unit?.supervisorName}
            </div>
            <button
              type="button"
              className={tab === "leaves" ? "btn-primary" : "btn-amber"}
              style={{ padding: "5px 11px", fontSize: "11.5px", fontWeight: 800, display: "inline-flex", alignItems: "center", gap: "5px", borderRadius: "10px" }}
              onClick={() => setTab(tab === "leaves" ? "home" : "leaves")}
            >
              <CalendarDays size={13} />
              درخواست مرخصی
              {(data.pendingLeaveCount || 0) > 0 && (
                <span style={{ background: "#0f172a", color: "#fff", borderRadius: "999px", padding: "0 5px", fontSize: "10px" }}>
                  {toFa(data.pendingLeaveCount || 0)}
                </span>
              )}
            </button>
          </div>
        )}
        <div className="row-flex" style={{ marginTop: "6px", fontSize: "11px", color: "var(--text-sec)" }}>
          <span>
            نیروهای فعال واحد: <strong style={{ color: "var(--text)" }}>{toFa(homeWorkers.length)} نفر</strong>
            {guestWorkersForDay.length > 0 ? ` + ${toFa(guestWorkersForDay.length)} مهمان` : ""}
          </span>
          {subObj ? (
            <span className="badge ok">
              <CheckCircle2 size={11} /> ثبت‌شده ({subObj.submittedBy})
            </span>
          ) : (
            <span className="badge warn">
              <Clock size={11} /> در انتظار ثبت
            </span>
          )}
        </div>
      </section>

      {/* Compact one-line Jalali Date Selector Dropdown (replaces 4 large day cards) */}
      <section className="card" style={{ padding: "8px 10px" }}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">
            تاریخ ثبت کارکرد:
          </label>
          <select
            className="field-select flex-1 min-w-[180px] font-bold text-xs"
            value={day?.key || ""}
            onChange={(e) => setSelectedDateKey(e.target.value)}
          >
            {data.liveDays.map((d) => {
              const dUnlock = data.unlocks.find((u) => u.unitId === unit?.id && u.dateKey === d.key) || null;
              const dML = Boolean(data.monthStates.find((m) => m.monthKey === d.monthKey)?.isLocked);
              const dli = getLockInfo({ dateKey: d.key, lockHours: data.settings.lockHours, unlock: dUnlock, monthLocked: dML });
              const dSub = data.submissions.some((s) => s.unitId === unit?.id && s.dateKey === d.key);
              const wd = WEEKDAY_FA[new Date(Date.parse(`${d.key}T12:00:00Z`)).getUTCDay()];
              const prefix = dli.isLocked ? "🔒 " : dSub ? "✓ " : "⏳ ";
              return (
                <option key={d.key} value={d.key}>
                  {prefix}{d.label} — {d.shortJalali} ({wd})
                </option>
              );
            })}
          </select>
        </div>
      </section>

      {/* 48h Lock Banner */}
      {lockInfo.isMonthLocked ? (
        <div className={`lock-banner ${isRO ? "locked" : "unlocked"}`}>
          <div className="lock-banner-main">
            {isRO ? <Lock size={14} /> : <Unlock size={14} />}
            <div>
              <div className="lock-banner-title">
                {isRO ? "ماه قفل نهایی شده (فقط‌خواندنی)" : "دسترسی کامل مدیر فعال است (ماه قفل‌شده)"}
              </div>
              <div className="lock-banner-desc">
                {isRO
                  ? "این ماه توسط مدیر سایت قفل نهایی شده است."
                  : "هیچ قفلی برای مدیر سایت اعمال نمی‌شود؛ تغییرات شما در لاگ ثبت می‌گردد."}
              </div>
            </div>
          </div>
          {isSupervisor && unit && day ? (
            <button
              type="button"
              className="btn-amber"
              style={{ padding: "4px 9px", fontSize: "11px" }}
              onClick={() => onOpenUnlockRequest(unit.id, day.key, day.shortJalali, tab === "machinery" ? "machinery" : "attendance")}
            >
              درخواست بازگشایی / اصلاح
            </button>
          ) : (
            <span className="countdown-badge">{isRO ? "قفل ماه" : "باز برای مدیر"}</span>
          )}
        </div>
      ) : lockInfo.isUnlockedOverride ? (
        <div className="lock-banner unlocked">
          <div className="lock-banner-main">
            <Unlock size={14} />
            <div>
              <div className="lock-banner-title">بازگشایی‌شده با مجوز مدیر سایت</div>
              <div className="lock-banner-desc">دلیل: {lockInfo.unlock?.reason}</div>
            </div>
          </div>
          <span className="countdown-badge">
            {lockInfo.unlock?.expiresAt ? (
              <CountdownBadge expiresAtMs={Date.parse(lockInfo.unlock.expiresAt)} />
            ) : (
              "مجاز"
            )}
          </span>
        </div>
      ) : lockInfo.isLocked ? (
        <div className={`lock-banner ${isRO ? "locked" : "unlocked"}`}>
          <div className="lock-banner-main">
            {isRO ? <Lock size={14} /> : <Unlock size={14} />}
            <div>
              <div className="lock-banner-title">
                {isRO ? "قفل‌شده (فقط‌خواندنی)" : "دسترسی کامل مدیر فعال است"}
              </div>
              <div className="lock-banner-desc">
                {isRO
                  ? `مهلت ${toFa(data.settings.lockHours)} ساعته به پایان رسیده است.`
                  : "می‌توانید بدون محدودیت زمانی ویرایش کنید."}
              </div>
            </div>
          </div>
          {isSupervisor && unit && day ? (
            <button
              type="button"
              className="btn-amber"
              style={{ padding: "4px 9px", fontSize: "11px" }}
              onClick={() => onOpenUnlockRequest(unit.id, day.key, day.shortJalali, tab === "machinery" ? "machinery" : "attendance")}
            >
              درخواست بازگشایی / اصلاح
            </button>
          ) : (
            <span className="countdown-badge">{isRO ? "قفل" : "باز"}</span>
          )}
        </div>
      ) : (
        <div className={`lock-banner ${lockInfo.remainingMs < (data.settings.lockHours / 2) * 3600000 ? "warning" : ""}`}>
          <div className="lock-banner-main">
            {lockInfo.remainingMs < (data.settings.lockHours / 2) * 3600000 ? <AlertTriangle size={14} /> : <Clock size={14} />}
            <div>
              <div className="lock-banner-title">
                {lockInfo.remainingMs < (data.settings.lockHours / 2) * 3600000
                  ? `هشدار: نزدیک به پایان مهلت ${toFa(data.settings.lockHours)} ساعته`
                  : "پنجره ویرایش باز است"}
              </div>
              <div className="lock-banner-desc">شیفت استاندارد: {toFa(stdHours)} ساعت روزانه</div>
            </div>
          </div>
          <CountdownBadge expiresAtMs={Date.now() + lockInfo.remainingMs} />
        </div>
      )}

      {/* Sub-tabs (hidden when shell drives navigation) */}
      {!onChangeTab && (
      <div className="sup-tabs-grid no-print">
        <button type="button" className={`sub-tab ${tab === "attendance" ? "active" : ""}`} onClick={() => setTab("attendance")}>
          <Users size={13} /> نفرات ({toFa(activeWorkersForDay.length)})
        </button>
        <button type="button" className={`sub-tab ${tab === "machinery" ? "active" : ""}`} onClick={() => setTab("machinery")}>
          <Truck size={13} /> ماشین‌آلات ({toFa(allEditableMachines.length)})
        </button>
        <button type="button" className={`sub-tab ${tab === "myMonthly" ? "active" : ""}`} onClick={() => setTab("myMonthly")}>
          <Grid3X3 size={13} /> کارکرد ماهانه واحد
        </button>
        <button type="button" className={`sub-tab ${tab === "leaves" ? "active" : ""}`} onClick={() => setTab("leaves")}>
          <CalendarDays size={13} /> درخواست مرخصی
        </button>
        <button type="button" className={`sub-tab ${tab === "unlocks" ? "active" : ""}`} onClick={() => setTab("unlocks")}>
          <Unlock size={13} /> درخواست بازگشایی ({toFa(pendingReqs)})
        </button>
        <button type="button" className={`sub-tab ${tab === "transfers" ? "active" : ""}`} onClick={() => setTab("transfers")}>
          <ArrowLeftRight size={13} /> جابه‌جایی ({toFa(pendingTr)})
        </button>
        <button type="button" className={`sub-tab ${tab === "alerts" ? "active" : ""}`} onClick={() => setTab("alerts")}>
          <Bell size={13} /> هشدارها ({toFa(openAlerts)})
        </button>
      </div>
      )}

      {/* UNIFIED DAILY ACCORDION 1: PERSONNEL ATTENDANCE */}
      {isUnifiedDaily && unit && day && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1c2e] shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setAttAccordionOpen((o) => !o)}
            className="w-full p-3.5 sm:p-4 flex items-center justify-between gap-3 text-right bg-gradient-to-l from-[#0a1628] to-[#132a47] text-white cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-sm flex items-center gap-2 flex-wrap">
                  ثبت حضور و غیاب نفرات ({toFa(activeWorkersForDay.length)} نفر)
                  {subObj && <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">ثبت‌شده ✓</span>}
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  حاضر: {toFa(stats.present)} · غایب: {toFa(stats.absent)} · مرخصی: {toFa(stats.leave)}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-bold shrink-0">
              {attAccordionOpen ? <>بستن <ChevronUp className="w-4 h-4" /></> : <>باز کردن <ChevronDown className="w-4 h-4" /></>}
            </span>
          </button>

          {attAccordionOpen && (
            <div className="p-3 space-y-2.5">
          <section className="card" style={{ padding: "9px", display: "flex", flexDirection: "column", gap: "7px" }}>
            {isDayHol && (
              <div className="badge holiday" style={{ alignSelf: "flex-start" }}>
                <Info size={12} /> {isFridayJ(day.jYear, day.jMonth, day.jDay) ? "جمعه" : "تعطیل رسمی"} — ساعات ثبت‌شده به‌عنوان تعطیل/جمعه‌کاری تفکیک می‌شوند
              </div>
            )}
            <div className="row-flex">
              <button
                type="button"
                className="btn-bulk"
                disabled={isRO}
                onClick={() =>
                  saveAttendance(
                    activeWorkersForDay.map((w) => ({
                      workerId: w.id,
                      status: "present",
                      baseHours: stdHours,
                      overtime: 0,
                      note: attMap.get(w.id)?.note || "",
                    })),
                    `همه نفرات روی حاضر (${toFa(stdHours)} س) تنظیم شدند.`
                  )
                }
              >
                <CheckCircle2 size={14} /> همه حاضر ({toFa(stdHours)} س)
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={isRO || data.liveDays.findIndex((d) => d.key === day.key) >= data.liveDays.length - 1}
                onClick={copyYesterday}
              >
                <Copy size={13} /> کپی از دیروز
              </button>
              {!isAllUnits && (
                <button type="button" className="btn-secondary" disabled={isRO} onClick={() => onOpenGuestWorker(unit.id, day.key)}>
                  <UserPlus size={13} /> نیروی مهمان
                </button>
              )}
              <div className="view-mode-switch" style={{ marginRight: "auto" }}>
                <button
                  type="button"
                  className={`vm-btn ${attViewMode === "compact" ? "active" : ""}`}
                  onClick={() => setAttViewMode("compact")}
                >
                  فشرده
                </button>
                <button
                  type="button"
                  className={`vm-btn ${attViewMode === "full" ? "active" : ""}`}
                  onClick={() => setAttViewMode("full")}
                >
                  کارت کامل
                </button>
              </div>
            </div>

            <div className="row-flex" style={{ gap: "6px" }}>
              <div className="search-wrap" style={{ flex: 1 }}>
                <span className="search-ico"><Search size={14} /></span>
                <input
                  type="text"
                  className="search-input"
                  placeholder="جستجو نام، کد یا سمت..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button type="button" className="search-clear" onClick={() => setSearch("")}>
                    <X size={13} />
                  </button>
                )}
              </div>
              <select
                className="field-select"
                style={{ width: "auto", minWidth: "120px" }}
                value={sort}
                onChange={(e) => setSort(e.target.value as WorkerSortMode)}
                title="مرتب‌سازی نفرات"
              >
                <option value="entryDate">تاریخ ورود</option>
                <option value="lastName">نام خانوادگی</option>
                <option value="firstName">نام</option>
                <option value="code">کد پرسنلی</option>
              </select>
            </div>
          </section>

          {attViewMode === "compact" ? (
            <div className="compact-sup-list">
              {filteredWorkers.map((w) => {
                const r = attMap.get(w.id) || { status: "present", baseHours: stdHours, overtime: 0, totalHours: stdHours, note: "" };
                const ot = Number(r.overtime) || 0;
                const otDis = isRO || r.status === "absent" || r.status === "leave" || r.status === "settled";
                return (
                  <div key={w.id} className={`compact-sup-row st-${r.status}`}>
                    <div className="c-row-info">
                      <div className="c-row-name">
                        {w.fullName}
                        {guestWorkerFromMap.has(w.id) && (
                          <span className="guest-badge" style={{ marginRight: "4px", fontSize: "9.5px", padding: "0 5px" }}>
                            مهمان
                          </span>
                        )}
                      </div>
                      <div className="c-row-sub" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <span>
                          {w.role}
                          {isAllUnits ? ` · ${unitNameMap.get(w.unitId) || ""}` : ""}
                        </span>
                        {canViewWorkerHistory && onOpenWorkerLifetime && !supervisionUnitIds.has(w.unitId) && (
                          <button
                            type="button"
                            onClick={() => onOpenWorkerLifetime(w.id)}
                            className="px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-900/50 text-sky-800 dark:text-sky-200 border border-sky-300 dark:border-sky-700 text-[10.5px] font-bold cursor-pointer"
                          >
                            تاریخچه کل ماه‌ها
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="c-row-controls">
                      <div className="c-seg">
                        <button
                          type="button"
                          disabled={isRO}
                          title="حاضر"
                          className={`c-seg-btn ${r.status === "present" || r.status === "mission" ? "is-pr" : ""}`}
                          onClick={() =>
                            saveAttendance([{ workerId: w.id, status: "present", baseHours: stdHours, overtime: ot, note: r.note }])
                          }
                        >
                          ح
                        </button>
                        <button
                          type="button"
                          disabled={isRO}
                          title="مرخصی"
                          className={`c-seg-btn ${r.status === "leave" ? "is-lv" : ""}`}
                          onClick={() =>
                            saveAttendance([{ workerId: w.id, status: "leave", baseHours: 0, overtime: 0, note: r.note }])
                          }
                        >
                          م
                        </button>
                        <button
                          type="button"
                          disabled={isRO}
                          title="غایب"
                          className={`c-seg-btn ${r.status === "absent" ? "is-ab" : ""}`}
                          onClick={() =>
                            saveAttendance([{ workerId: w.id, status: "absent", baseHours: 0, overtime: 0, note: r.note }])
                          }
                        >
                          غ
                        </button>
                      </div>
                      <div className="mini-stepper" title="اضافه‌کاری (ساعت)">
                        <button
                          type="button"
                          className="mini-step-btn"
                          disabled={otDis || ot <= 0}
                          onClick={() =>
                            saveAttendance([
                              {
                                workerId: w.id,
                                status: r.status === "unlogged" ? "present" : r.status,
                                baseHours: stdHours,
                                overtime: Math.max(0, ot - 1),
                                note: r.note,
                              },
                            ])
                          }
                        >
                          −
                        </button>
                        <span className={`mini-step-val ${ot > 0 ? "nonzero" : ""}`}>{toFa(ot)}</span>
                        <button
                          type="button"
                          className="mini-step-btn"
                          disabled={otDis || ot >= 12}
                          onClick={() =>
                            saveAttendance([
                              {
                                workerId: w.id,
                                status: r.status === "unlogged" ? "present" : r.status,
                                baseHours: stdHours,
                                overtime: Math.min(12, ot + 1),
                                note: r.note,
                              },
                            ])
                          }
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
          /* Full worker cards */
          <div className="list-grid cols-2">
            {filteredWorkers.map((w) => {
              const r = attMap.get(w.id) || { status: "present", baseHours: stdHours, overtime: 0, totalHours: stdHours, note: "" };
              const ot = Number(r.overtime) || 0;
              const tot = r.status === "absent" || r.status === "leave" || r.status === "settled" ? 0 : (r.totalHours || stdHours);
              const otDis = isRO || r.status === "absent" || r.status === "leave" || r.status === "settled";
              const noteOpen = openNoteWorkerId === w.id;
              return (
                <article key={w.id} className={`wcard st-${r.status} ${selectedIds[w.id] ? "selected" : ""}`}>
                  <div className="wcard-head">
                    <div className="wcard-id">
                      <input
                        type="checkbox"
                        className="wcard-check"
                        checked={Boolean(selectedIds[w.id])}
                        onChange={(e) => setSelectedIds({ ...selectedIds, [w.id]: e.target.checked })}
                      />
                      <div className="wcard-name-wrap">
                        <div className="wcard-name">
                          {w.fullName}{" "}
                          {guestWorkerFromMap.has(w.id) && (
                            <span className="guest-badge" style={{ marginRight: "4px" }}>
                              مهمان از {guestWorkerFromMap.get(w.id)}
                            </span>
                          )}
                        </div>
                        <div className="wcard-sub">{toFa(w.code)} · {w.role}</div>
                      </div>
                    </div>
                    <div className="wcard-meta-left">
                      <span className={`hours-chip ${tot === 0 ? "zero" : ot > 0 ? "ot" : ""}`}>{toFa(tot)} س</span>
                      {guestWorkerFromMap.has(w.id) && !isRO && (
                        <button type="button" className="icon-btn" title="حذف نیروی مهمان" onClick={() => removeGuest("worker", w.id)}>
                          <X size={12} color="#DC2626" />
                        </button>
                      )}
                      <button
                        type="button"
                        className={`icon-btn ${r.note ? "has-note" : ""}`}
                        onClick={() => {
                          if (noteOpen) setOpenNoteWorkerId(null);
                          else { setOpenNoteWorkerId(w.id); setNoteDraft(r.note || ""); }
                        }}
                      >
                        <FileText size={13} />
                      </button>
                    </div>
                  </div>

                  <div className="status-seg">
                    {(
                      [
                        ["present", "حاضر"],
                        ["absent", "غایب"],
                        ["leave", "مرخصی"],
                        ["mission", "مأموریت"],
                      ] as const
                    ).map(([st, lbl]) => (
                      <button
                        key={st}
                        type="button"
                        className={`seg-btn ${r.status === st ? `active-${st}` : ""}`}
                        disabled={isRO}
                        onClick={() =>
                          saveAttendance([
                            {
                              workerId: w.id,
                              status: st,
                              baseHours: st === "present" || st === "mission" ? stdHours : 0,
                              overtime: st === "present" || st === "mission" ? ot : 0,
                              note: r.note || "",
                            },
                          ])
                        }
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="wcard-actions">
                    <div className="ot-inline">
                      <span className="ot-lbl">اضافه‌کاری:</span>
                      <div className="mini-stepper">
                        <button
                          type="button"
                          className="mini-step-btn"
                          disabled={otDis || ot <= 0}
                          onClick={() => saveAttendance([{ workerId: w.id, status: r.status === "unlogged" ? "present" : r.status, baseHours: stdHours, overtime: Math.max(0, ot - 1), note: r.note }])}
                        >
                          −
                        </button>
                        <span className={`mini-step-val ${ot > 0 ? "nonzero" : ""}`}>{toFa(ot)}</span>
                        <button
                          type="button"
                          className="mini-step-btn"
                          disabled={otDis || ot >= 12}
                          onClick={() => saveAttendance([{ workerId: w.id, status: r.status === "unlogged" ? "present" : r.status, baseHours: stdHours, overtime: Math.min(12, ot + 1), note: r.note }])}
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        className="q-ot-btn"
                        disabled={otDis || ot >= 12}
                        onClick={() => saveAttendance([{ workerId: w.id, status: r.status === "unlogged" ? "present" : r.status, baseHours: stdHours, overtime: Math.min(12, ot + 2), note: r.note }])}
                      >
                        +۲
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
                      {isManagerPreview && (
                        <button type="button" className="micro-btn" onClick={() => onOpenWorkerReport(w)}>
                          <FileText size={11} /> کارت تکی
                        </button>
                      )}
                      {canViewWorkerHistory && onOpenWorkerLifetime && !supervisionUnitIds.has(w.unitId) && (
                        <button
                          type="button"
                          className="micro-btn"
                          style={{ background: "#e0f2fe", color: "#0369a1", borderColor: "#7dd3fc" }}
                          onClick={() => onOpenWorkerLifetime(w.id)}
                        >
                          تاریخچه کل ماه‌ها
                        </button>
                      )}
                    </div>
                  </div>

                  {r.note && !noteOpen && (
                    <div className="note-preview"><FileText size={11} /><span>{r.note}</span></div>
                  )}
                  {noteOpen && (
                    <div className="inline-note-box">
                      <input
                        className="inline-note-input"
                        placeholder="علت غیبت، مرخصی یا توضیح..."
                        value={noteDraft}
                        disabled={isRO}
                        onChange={(e) => setNoteDraft(e.target.value)}
                      />
                      {!isRO && (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: "4px 8px" }}
                          onClick={async () => {
                            await saveAttendance([{ workerId: w.id, status: r.status === "unlogged" ? "present" : r.status, baseHours: r.baseHours || stdHours, overtime: ot, note: noteDraft }], "یادداشت ذخیره شد.");
                            setOpenNoteWorkerId(null);
                          }}
                        >
                          ذخیره
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          )}

          {!isAllUnits && unit && day && (
            <SupervisorMealLocationCard
              unitId={unit.id}
              dateKey={day.key}
              presentCount={activeWorkersForDay.filter((w) => {
                const st = attMap.get(w.id)?.status || "present";
                return st === "present";
              }).length}
              isRO={isRO}
              onToast={onToast}
            />
          )}

          {loanedOutWorkers.length > 0 && (
            <section className="card guest-lock-card">
              <div className="section-title" style={{ marginBottom: "5px", color: "#92400E" }}>
                <Lock size={14} /> قفل ضد‌تکرار (خارج‌شده از جمع امروز این واحد)
              </div>
              {loanedOutWorkers.map((lw) => (
                <div key={lw.worker.id} className="guest-lock-banner">
                  <Lock size={12} /> {lw.worker.fullName} — ثبت‌شده در {lw.toUnitName} — عدم ثبت تکراری
                </div>
              ))}
            </section>
          )}

          {/* Inline Attendance Submit Bar (auto-collapses accordion on save, large mobile-friendly button) */}
          <div className="rounded-2xl bg-[#0a1628] text-white p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-md no-print">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">حاضر: {toFa(stats.present)}</span>
              <span className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-400/30">غایب: {toFa(stats.absent)}</span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-400/30">مرخصی: {toFa(stats.leave)}</span>
              <span className="px-2.5 py-1 rounded-lg bg-sky-500/20 text-sky-200 border border-sky-400/30">جمع: {toFa(stats.totalHours)} س</span>
            </div>
            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setAttAccordionOpen(false)}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-slate-100 text-sm font-bold cursor-pointer"
              >
                بستن
              </button>
              <button
                type="button"
                disabled={isRO || submitting}
                onClick={submitDay}
                className="flex-1 sm:flex-none min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-l from-sky-600 to-sky-700 hover:from-sky-500 hover:to-sky-600 disabled:opacity-50 text-white border border-amber-400/60 font-extrabold text-sm sm:text-base shadow-lg transition cursor-pointer"
              >
                {isRO ? <Lock size={18} className="text-amber-300" /> : <Save size={18} className="text-amber-300" />}
                {isRO ? "قفل‌شده" : submitting ? "در حال ثبت..." : "ثبت کارکرد روز"}
              </button>
            </div>
          </div>
            </div>
          )}
        </div>
      )}

      {/* UNIFIED DAILY ACCORDION 2: MACHINERY */}
      {isUnifiedDaily && unit && day && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1c2e] shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setMachAccordionOpen((o) => !o)}
            className="w-full p-3.5 sm:p-4 flex items-center justify-between gap-3 text-right bg-slate-50 dark:bg-[#132238] cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-sky-600/15 border border-sky-500/30 flex items-center justify-center shrink-0">
                <Truck className="w-4 h-4 text-sky-600" />
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-sm">
                  ثبت کارکرد ماشین‌آلات ({toFa(allEditableMachines.length)} دستگاه)
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  سبک: {toFa(lightMachines.length)} · سنگین: {toFa(heavyMachines.length)}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200/70 dark:bg-white/10 text-[11px] font-bold shrink-0">
              {machAccordionOpen ? <>بستن <ChevronUp className="w-4 h-4" /></> : <>باز کردن <ChevronDown className="w-4 h-4" /></>}
            </span>
          </button>

          {machAccordionOpen && (
            <div className="p-3 space-y-2.5">
          <section className="card card-navy-top" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <div className="cat-toggle">
              <button type="button" className={`cat-btn ${isLight ? "active" : ""}`} onClick={() => setMachCat("LIGHT")}>
                <Truck size={14} /> سبک <span className="cat-sub">(۱۲ س · {toFa(lightMachines.length)})</span>
              </button>
              <button type="button" className={`cat-btn ${!isLight ? "active" : ""}`} onClick={() => setMachCat("HEAVY")}>
                <Wrench size={14} /> سنگین <span className="cat-sub">(۹ س · {toFa(heavyMachines.length)})</span>
              </button>
            </div>
            <div className="row-flex" style={{ gap: "6px", flexWrap: "wrap" }}>
              {!isRO && (
                <>
                  <button type="button" className="btn-bulk" onClick={() => bulkMachineAction("mark_all_active")}>
                    <CheckCircle2 size={13} /> همه فعال ({isLight ? "۱۲ س" : "۹ س"})
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => bulkMachineAction("copy_yesterday")}>
                    <Copy size={13} /> کپی از دیروز
                  </button>
                  {!isAllUnits && (
                    <button type="button" className="btn-secondary" onClick={() => onOpenGuestMachine(unit.id, day.key)}>
                      <Truck size={13} /> دستگاه کمکی
                    </button>
                  )}
                  <button type="button" className="btn-primary" onClick={() => onAddMachine(machCat, isAllUnits ? (activeUnits[0]?.id || "") : unit.id)}>
                    <Plus size={13} /> افزودن
                  </button>
                </>
              )}
              <div className="view-mode-switch" style={{ marginRight: "auto" }}>
                <button
                  type="button"
                  className={`vm-btn ${machViewMode === "compact" ? "active" : ""}`}
                  onClick={() => setMachViewMode("compact")}
                >
                  فشرده
                </button>
                <button
                  type="button"
                  className={`vm-btn ${machViewMode === "full" ? "active" : ""}`}
                  onClick={() => setMachViewMode("full")}
                >
                  کارت کامل
                </button>
              </div>
            </div>
            <div className="row-flex" style={{ gap: "6px", flexWrap: "wrap" }}>
              <div className="search-wrap" style={{ flex: 1, minWidth: "160px" }}>
                <span className="search-ico"><Search size={13} /></span>
                <input className="search-input" placeholder="جستجو نوع، کد یا مالک دستگاه..." value={machSearch} onChange={(e) => setMachSearch(e.target.value)} />
              </div>
              {!isRO && (
                <button type="button" className="btn-amber" disabled={machSubmitting} onClick={submitMachineryDay}>
                  <Save size={13} /> {machSubmitting ? "در حال ثبت..." : "ثبت نهایی ماشین‌آلات روز"}
                </button>
              )}
            </div>
          </section>

          {!activeMachList.length ? (
            <div className="empty-state">دستگاه {isLight ? "سبک" : "سنگین"} در این واحد ثبت نشده است.</div>
          ) : machViewMode === "compact" ? (
            <div className="compact-sup-list">
              {activeMachList.map((m) => {
                const defH = isLight ? 12 : 9;
                const rec = machMap.get(m.id) || {
                  machineId: m.id,
                  monthKey: day.monthKey,
                  jDay: day.jDay,
                  dateKey: day.key,
                  status: "active",
                  hours: defH,
                  stopNoWork: false,
                  stopUnavailable: false,
                  stopRepair: false,
                  stopWeather: false,
                  note: "",
                };
                const hrs = Number(rec.hours) || 0;
                const stClass = rec.status === "active" ? "st-present" : rec.status === "standby" ? "st-leave" : "st-absent";
                return (
                  <div key={m.id} className={`compact-sup-row ${stClass}`}>
                    <div className="c-row-info">
                      <div className="c-row-name">
                        {m.type} <span className="c-row-code">({m.code})</span>
                      </div>
                      <div className="c-row-sub">
                        {m.ownerName || m.operatorName || (m.ownershipType === "COMPANY" ? "شرکتی" : "—")}
                        {isAllUnits ? ` · ${unitNameMap.get(m.unitId) || ""}` : ""}
                      </div>
                    </div>
                    <div className="c-row-controls">
                      <div className="c-seg">
                        <button
                          type="button"
                          disabled={isRO}
                          title="فعال"
                          className={`c-seg-btn ${rec.status === "active" ? "is-pr" : ""}`}
                          onClick={() =>
                            saveMachineLog({
                              machineId: m.id,
                              status: "active",
                              hours: hrs > 0 ? hrs : defH,
                              stopNoWork: false,
                              stopRepair: false,
                              stopUnavailable: rec.stopUnavailable,
                              stopWeather: rec.stopWeather,
                              note: rec.note,
                            })
                          }
                        >
                          ف
                        </button>
                        <button
                          type="button"
                          disabled={isRO}
                          title="استندبای"
                          className={`c-seg-btn ${rec.status === "standby" ? "is-lv" : ""}`}
                          onClick={() =>
                            saveMachineLog({
                              machineId: m.id,
                              status: "standby",
                              hours: 0,
                              stopNoWork: true,
                              stopRepair: false,
                              stopUnavailable: rec.stopUnavailable,
                              stopWeather: rec.stopWeather,
                              note: rec.note,
                            })
                          }
                        >
                          ا
                        </button>
                        <button
                          type="button"
                          disabled={isRO}
                          title="مرخصی / توقف مرخصی"
                          className={`c-seg-btn ${rec.status === "leave" ? "is-lv" : ""}`}
                          style={rec.status === "leave" ? { background: "#7c3aed", color: "#fff", borderColor: "#6d28d9" } : undefined}
                          onClick={() =>
                            saveMachineLog({
                              machineId: m.id,
                              status: "leave",
                              hours: 0,
                              stopNoWork: false,
                              stopRepair: false,
                              stopUnavailable: false,
                              stopWeather: false,
                              note: rec.note || "مرخصی راننده",
                            })
                          }
                        >
                          مر
                        </button>
                        <button
                          type="button"
                          disabled={isRO}
                          title="خراب"
                          className={`c-seg-btn ${rec.status === "breakdown" ? "is-ab" : ""}`}
                          onClick={() =>
                            saveMachineLog({
                              machineId: m.id,
                              status: "breakdown",
                              hours: 0,
                              stopNoWork: false,
                              stopRepair: true,
                              stopUnavailable: rec.stopUnavailable,
                              stopWeather: rec.stopWeather,
                              note: rec.note,
                            })
                          }
                        >
                          خ
                        </button>
                      </div>
                      <div className="mini-stepper" title="ساعت کارکرد">
                        <button
                          type="button"
                          className="mini-step-btn"
                          disabled={isRO || hrs <= 0}
                          onClick={() =>
                            saveMachineLog({
                              ...rec,
                              status: hrs - 1 > 0 ? "active" : "standby",
                              hours: Math.max(0, hrs - 1),
                              stopNoWork: hrs - 1 <= 0 ? true : false,
                              stopRepair: false,
                            })
                          }
                        >
                          −
                        </button>
                        <span className={`mini-step-val ${hrs > 0 ? "nonzero" : ""}`}>{toFa(hrs)}</span>
                        <button
                          type="button"
                          className="mini-step-btn"
                          disabled={isRO || hrs >= 18}
                          onClick={() =>
                            saveMachineLog({
                              ...rec,
                              status: "active",
                              hours: Math.min(18, hrs + 1),
                              stopNoWork: false,
                              stopRepair: false,
                            })
                          }
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="list-grid cols-2">
              {activeMachList.map((m) => {
                const defH = isLight ? 12 : 9;
                const rec = machMap.get(m.id) || {
                  machineId: m.id,
                  monthKey: day.monthKey,
                  jDay: day.jDay,
                  dateKey: day.key,
                  status: "active",
                  hours: defH,
                  stopNoWork: false,
                  stopUnavailable: false,
                  stopRepair: false,
                  stopWeather: false,
                  note: "",
                };
                const hrs = Number(rec.hours) || 0;
                const sh = getMachineShifts(m.category as "LIGHT" | "HEAVY", hrs);
                const shiftLbl = hrs > 0 ? `${sh.s1Start}–${sh.s1End}${sh.s2Start ? ` | ${sh.s2Start}–${sh.s2End}` : ""}` : "بدون کارکرد";
                const mOpen = openNoteMachineId === m.id;
                const stClass = rec.status === "active" ? "st-present" : rec.status === "standby" ? "st-leave" : "st-absent";

                return (
                  <article key={m.id} className={`wcard ${stClass}`}>
                    <div className="wcard-head">
                      <div className="wcard-name-wrap">
                        <div className="wcard-name">
                          {m.type}{" "}
                          <span style={{ fontSize: "10.5px", color: "var(--text-sec)" }}>({m.code})</span>{" "}
                          <span className={`own-badge ${m.ownershipType === "RENTED" ? "rented" : "company"}`}>
                            {m.ownershipType === "RENTED" ? (m.isKeyHandover ? "استیجاری · سوئیچ تحویل" : "استیجاری") : "شرکتی"}
                          </span>
                          {guestMachineFromMap.has(m.id) && (
                            <span className="guest-badge" style={{ marginRight: "4px" }}>
                              کمکی از {guestMachineFromMap.get(m.id)}
                            </span>
                          )}
                        </div>
                        <div className="wcard-sub">
                          مالک: {m.ownerName || m.operatorName || "-"} · <span className="shift-pill">{shiftLbl}</span>
                        </div>
                      </div>
                      <div className="wcard-meta-left">
                        <span className={`hours-chip ${hrs > 0 ? "" : "zero"}`}>{toFa(hrs)} س</span>
                        {guestMachineFromMap.has(m.id) && !isRO && (
                          <button type="button" className="icon-btn" title="حذف دستگاه کمکی" onClick={() => removeGuest("machine", m.id)}>
                            <X size={12} color="#DC2626" />
                          </button>
                        )}
                        {!guestMachineFromMap.has(m.id) && !isRO && (
                          <button type="button" className="icon-btn" onClick={() => onEditMachine(m)}><Edit2 size={12} /></button>
                        )}
                        <button
                          type="button"
                          className={`icon-btn ${rec.note ? "has-note" : ""}`}
                          onClick={() => { if (mOpen) setOpenNoteMachineId(null); else { setOpenNoteMachineId(m.id); setMachNoteDraft(rec.note || ""); } }}
                        >
                          <FileText size={12} />
                        </button>
                      </div>
                    </div>

                    <div className="machine-seg">
                      {(
                        [
                          ["active", "فعال", "present"],
                          ["standby", "استندبای", "standby"],
                          ["leave", "مرخصی", "leave"],
                          ["breakdown", "خراب", "absent"],
                        ] as const
                      ).map(([st, lbl, cls]) => (
                        <button
                          key={st}
                          type="button"
                          className={`seg-btn ${rec.status === st ? `active-${cls}` : ""}`}
                          style={st === "leave" && rec.status === "leave" ? { background: "#7c3aed", color: "#fff", borderColor: "#6d28d9" } : undefined}
                          disabled={isRO}
                          onClick={() =>
                            saveMachineLog({
                              machineId: m.id,
                              status: st,
                              hours: st === "active" ? (hrs > 0 ? hrs : defH) : 0,
                              stopNoWork: st === "standby",
                              stopRepair: st === "breakdown",
                              stopUnavailable: rec.stopUnavailable,
                              stopWeather: rec.stopWeather,
                              note: st === "leave" && !rec.note ? "مرخصی راننده" : rec.note,
                            })
                          }
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <div className="wcard-actions">
                      <div className="ot-inline">
                        <span className="ot-lbl">ساعت:</span>
                        <div className="mini-stepper">
                          <button type="button" className="mini-step-btn" disabled={isRO || hrs <= 0} onClick={() => saveMachineLog({ ...rec, status: hrs - 1 > 0 ? "active" : "standby", hours: Math.max(0, hrs - 1), stopNoWork: hrs - 1 <= 0, stopRepair: false })}>−</button>
                          <span className={`mini-step-val ${hrs > 0 ? "nonzero" : ""}`}>{toFa(hrs)}</span>
                          <button type="button" className="mini-step-btn" disabled={isRO || hrs >= 18} onClick={() => saveMachineLog({ ...rec, status: "active", hours: Math.min(18, hrs + 1), stopNoWork: false, stopRepair: false })}>+</button>
                        </div>
                        {(isLight ? [12, 14] : [9, 7]).map((qh) => (
                          <button key={qh} type="button" className="ot-quick" disabled={isRO} onClick={() => saveMachineLog({ ...rec, status: "active", hours: qh, stopNoWork: false, stopRepair: false })}>
                            {toFa(qh)}
                          </button>
                        ))}
                      </div>
                      {isManagerPreview && (
                        <button type="button" className="micro-btn" onClick={() => onOpenMachineReport(m)}>
                          <Printer size={11} /> فرم تکی
                        </button>
                      )}
                    </div>

                    <div className="stop-grid">
                      <span style={{ fontSize: "10px", color: "var(--text-sec)", alignSelf: "center" }}>علت توقف:</span>
                      {(
                        [
                          ["stopNoWork", "نبود کار", true],
                          ["stopUnavailable", "نبود دستگاه", false],
                          ["stopRepair", "تعمیرات", false],
                          ["stopWeather", "شرایط جوی", true],
                        ] as const
                      ).map(([field, lbl, standbyTint]) => {
                        const act = Boolean(rec[field]);
                        return (
                          <button
                            key={field}
                            type="button"
                            disabled={isRO}
                            className={`stop-chip ${act ? (standbyTint ? "active-standby" : "active") : ""}`}
                            onClick={() => saveMachineLog({ ...rec, status: rec.status === "unlogged" ? "active" : (rec.status as "active" | "standby" | "breakdown" | "leave"), [field]: !act })}
                          >
                            {act ? "✓ " : ""}{lbl}
                          </button>
                        );
                      })}
                    </div>

                    {rec.note && !mOpen && <div className="note-preview"><FileText size={11} /><span>{rec.note}</span></div>}
                    {mOpen && (
                      <div className="inline-note-box">
                        <input className="inline-note-input" placeholder="توضیح (مثلاً نقص فنی-استارت)" value={machNoteDraft} disabled={isRO} onChange={(e) => setMachNoteDraft(e.target.value)} />
                        {!isRO && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: "4px 8px" }}
                            onClick={async () => {
                              await saveMachineLog({ ...rec, status: rec.status === "unlogged" ? "active" : (rec.status as "active" | "standby" | "breakdown" | "leave"), note: machNoteDraft });
                              setOpenNoteMachineId(null);
                              onToast("یادداشت دستگاه ذخیره شد.", "ok");
                            }}
                          >
                            ذخیره
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {/* Inline Machinery Submit Bar (auto-collapses accordion on save, large mobile-friendly button) */}
          <div className="rounded-2xl bg-[#0a1628] text-white p-3.5 flex items-center justify-between gap-2.5 shadow-md no-print">
            <button
              type="button"
              onClick={() => setMachAccordionOpen(false)}
              className="min-h-[48px] px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-slate-100 text-sm font-bold cursor-pointer"
            >
              بستن
            </button>
            <button
              type="button"
              disabled={isRO || machSubmitting}
              onClick={submitMachineryDay}
              className="flex-1 sm:flex-none min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-l from-sky-600 to-sky-700 hover:from-sky-500 hover:to-sky-600 disabled:opacity-50 text-white border border-amber-400/60 font-extrabold text-sm sm:text-base shadow-lg transition cursor-pointer"
            >
              {isRO ? <Lock size={18} className="text-amber-300" /> : <Save size={18} className="text-amber-300" />}
              {isRO ? "قفل‌شده" : machSubmitting ? "در حال ثبت..." : "ثبت نهایی ماشین‌آلات روز"}
            </button>
          </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Notifications & Leave-Mute Shortcut on Unified Daily Page */}
      {isUnifiedDaily && onOpenNotifications && (
        <button
          type="button"
          onClick={onOpenNotifications}
          className="w-full card rounded-2xl p-3.5 flex items-center justify-between hover:border-amber-400 transition cursor-pointer"
        >
          <span className="text-xs font-bold flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-500" />
            اعلان‌ها، فعال‌سازی نوتیف گوشی و حالت مرخصی
          </span>
          {(data.unreadNotificationsCount || 0) > 0 && (
            <span className="badge err">{toFa(data.unreadNotificationsCount || 0)} جدید</span>
          )}
        </button>
      )}

      {/* TAB: MY UNIT MONTHLY (READ-ONLY) */}
      {tab === "myMonthly" && unit && (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <PersonnelMatrix
            workers={isAllUnits ? data.workers : data.workers.filter((w) => w.unitId === unit.id)}
            units={data.units}
            attendance={data.attendance}
            viewMonthKey={data.viewMonthKey}
            currentMonthDay={data.currentMonthDay}
            stdHours={stdHours}
            monthLocked={viewMonthLocked}
            isHr={true}
            hideUnitFilter={!isAllUnits}
            hideExports={!isManagerPreview}
            customHolidays={data.customHolidays}
            settings={data.settings}
            onOpenOfficialMehr={isManagerPreview ? (uid) => onOpenOfficialMehr(isAllUnits ? uid : unit.id) : undefined}
            attendanceComments={data.attendanceComments}
            onOpenCellComments={onOpenCellComments}
            onOpenWorkerReport={(wid) => {
              const w = data.workers.find((x) => x.id === wid);
              if (w) onOpenWorkerReport(w);
            }}
            onOpenWorkerLifetime={canViewWorkerHistory ? (wid) => onOpenWorkerLifetime?.(wid) : undefined}
          />
          {(isAllUnits ? data.machines.length > 0 : data.machines.some((m) => m.unitId === unit.id)) && (
            <MachineryMatrix
              machines={isAllUnits ? data.machines : data.machines.filter((m) => m.unitId === unit.id)}
              units={data.units}
              machineLogs={data.machineLogs}
              machineMonthlyMeta={data.machineMonthlyMeta}
              machineRateHistory={data.machineRateHistory}
              viewMonthKey={data.viewMonthKey}
              currentMonthDay={data.currentMonthDay}
              monthLocked={viewMonthLocked}
              isHr={true}
              hideFinancials={isSupervisor}
              hideUnitFilter={!isAllUnits}
              hideExports={!isManagerPreview}
              customHolidays={data.customHolidays}
              settings={data.settings}
              onAddMachine={() => {}}
              onEditMachine={() => {}}
              onOpenMachineReport={(mid) => {
                const m = data.machines.find((x) => x.id === mid);
                if (m) onOpenMachineReport(m);
              }}
              onOpenMachineLifetime={(mid) => onOpenMachineLifetime?.(mid)}
            />
          )}
        </div>
      )}

      {/* TAB: LEAVE REQUESTS (FM06) */}
      {tab === "leaves" && (
        <LeaveRequestsPanel
          data={data}
          mode="supervisor"
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}

      {/* TAB: UNLOCK REQUESTS */}
      {tab === "unlocks" && (
        <UnlockRequestsPanel
          role={data.user.role === "MANAGER" || data.user.role === "SITE_SUPERVISOR" ? data.user.role : "SUPERVISOR"}
          requests={data.unlockRequests || []}
          units={data.units}
          allWorkersLite={data.allWorkersLite}
          defaultUnlockMinutes={data.settings.defaultUnlockMinutes || 240}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}

      {/* TAB: TRANSFERS */}
      {tab === "transfers" && (
        <TransfersPanel
          role={isFullAccess ? "MANAGER" : "SUPERVISOR"}
          currentUnitId={unit?.id}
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
            else { onToast("وضعیت جابه‌جایی به‌روزرسانی شد.", "ok"); await onRefresh(); }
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

      {/* TAB: ALERTS */}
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

    </div>
  );
}
