"use client";

import React, { useEffect, useState } from "react";
import { ArrowLeftRight, Bell, Eye, FileSpreadsheet, Lock, Plus, Search, TrendingUp, Unlock, UserPlus, Users, Wallet } from "lucide-react";
import { isSupervisionUnit, sortWorkers, type WorkerSortMode } from "@/lib/domain";
import { getMonthTitleFa, toFa } from "@/lib/jalali";
import type { BootstrapResponse, WorkerDTO } from "@/lib/types";
import { ActiveTransfersStrip, MonthSwitcherBar } from "./MonthSwitcherBar";
import { PersonnelMatrix } from "./PersonnelMatrix";
import { PayrollSummaryPanel } from "./PayrollSummaryPanel";
import { TrendsPanel } from "./TrendsPanel";
import { TransfersPanel } from "./TransfersPanel";
import { AlertsPanel } from "./AlertsPanel";
import { UnlockRequestsPanel } from "./UnlockRequestsPanel";

export type HrTab = "monthly" | "payroll" | "personnel" | "trends" | "transfers" | "unlocks" | "alerts";

interface Props {
  data: BootstrapResponse;
  activeTab?: HrTab;
  onChangeTab?: (tab: HrTab) => void;
  jumpAlertsNonce?: number;
  onSwitchMonth: (mk: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
  onOpenWorkerReport: (w: WorkerDTO) => void;
  onOpenWorkerLifetime: (id: string) => void;
  onOpenOfficialMehr: (unitId: string) => void;
  onOpenOfficialMordad: (unitId: string) => void;
  onOpenDeductions: (w: WorkerDTO) => void;
  onOpenPayslip: (w: WorkerDTO) => void;
  onAddWorker: () => void;
  onEditWorker: (w: WorkerDTO) => void;
  onExitWorker: (w: WorkerDTO) => void;
  onOpenCellComments?: (w: WorkerDTO, jDay: number) => void;
}

export function HrView({
  data,
  activeTab,
  onChangeTab,
  jumpAlertsNonce,
  onSwitchMonth,
  onRefresh,
  onToast,
  onOpenWorkerReport,
  onOpenWorkerLifetime,
  onOpenOfficialMehr,
  onOpenOfficialMordad,
  onOpenDeductions,
  onOpenPayslip,
  onAddWorker,
  onEditWorker,
  onExitWorker,
  onOpenCellComments,
}: Props) {
  // ADMIN_HR strictly has personnel & payroll access ONLY — ZERO machinery tabs, ZERO workshop attendance editing!
  const [internalTab, setInternalTab] = useState<HrTab>("monthly");
  const [persSearch, setPersSearch] = useState("");
  const [persStatus, setPersStatus] = useState<"active" | "inactive" | "all">("active");
  const [persUnit, setPersUnit] = useState("all");
  const [persSortBy, setPersSortBy] = useState<WorkerSortMode>("entryDate");
  const tab = activeTab ?? internalTab;
  const setTab = (t: HrTab) => {
    setInternalTab(t);
    onChangeTab?.(t);
  };

  useEffect(() => {
    if (jumpAlertsNonce) setTab("alerts");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpAlertsNonce]);

  const isMonthLocked = Boolean(data.monthStates.find((m) => m.monthKey === data.viewMonthKey)?.isLocked);
  // STRICT PRIVACY: Never show machinery alerts in HR view!
  const hrAlerts = data.alerts.filter(
    (a) =>
      !a.id.startsWith("brk_") &&
      !a.id.startsWith("std_") &&
      !a.title.includes("ماشین") &&
      !a.title.includes("دستگاه")
  );

  const activeW = data.workers.filter((w) => w.status !== "inactive");
  const attSet = new Set(data.attendance.filter((a) => a.monthKey === data.viewMonthKey).map((a) => `${a.workerId}__${a.jDay}`));
  let logged = 0;
  const totalPossible = activeW.length * Math.max(1, data.currentMonthDay);
  for (const w of activeW) {
    for (let d = 1; d <= data.currentMonthDay; d++) {
      if (attSet.has(`${w.id}__${d}`)) logged++;
    }
  }
  const readiness = totalPossible > 0 ? Math.round((logged / totalPossible) * 100) : 0;

  return (
    <div className="space-y-3">
      {/* Deep Petrol Header Banner (Anbar Nasr Style) */}
      <section className="rounded-2xl bg-[#0a1628] text-white p-4 sm:p-5 shadow-lg relative overflow-hidden no-print">
        <div className="pointer-events-none absolute inset-0 bg-industrial-grid" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 flex items-center justify-center shadow">
              <Eye className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-extrabold text-sm sm:text-base">
                پنل امور اداری و پرسنلی — {getMonthTitleFa(data.viewMonthKey)}
              </div>
              <div className="text-[11px] text-amber-300/90 mt-0.5">
                فقط نفرات و حقوق · بدون دسترسی به ماشین‌آلات
              </div>
            </div>
          </div>
          {isMonthLocked ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold">
              <Lock className="w-3.5 h-3.5" /> قفل نهایی ماه
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold">
              <Unlock className="w-3.5 h-3.5" /> ماه باز
            </span>
          )}
        </div>
        <div className="relative z-10 mt-3">
          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
            <span>شاخص آمادگی بستن ماه (پرسنل)</span>
            <strong className="text-amber-300">{toFa(readiness)}٪</strong>
          </div>
          <div className="h-2 rounded-full bg-white/15 overflow-hidden">
            <div className="h-full bg-gradient-to-l from-amber-400 to-emerald-400 rounded-full transition-all" style={{ width: `${readiness}%` }} />
          </div>
        </div>
      </section>

      {tab === "monthly" && (
        <PersonnelMatrix
          workers={data.workers}
          units={data.units}
          attendance={data.attendance}
          attendanceComments={data.attendanceComments}
          onOpenCellComments={onOpenCellComments}
          viewMonthKey={data.viewMonthKey}
          currentMonthDay={data.currentMonthDay}
          stdHours={data.settings.standardShiftHours}
          monthLocked={isMonthLocked}
          isHr={true}
          customHolidays={data.customHolidays}
          settings={data.settings}
          onOpenOfficialMehr={onOpenOfficialMehr}
          onOpenWorkerReport={(wid) => {
            const w = data.workers.find((x) => x.id === wid);
            if (w) onOpenWorkerReport(w);
          }}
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
          canApplyComments={false}
        />
      )}

      {tab === "personnel" && (() => {
        const q = persSearch.trim().toLowerCase();
        const list = sortWorkers(
          data.workers.filter((w) => {
            if (persStatus !== "all" && w.status !== persStatus) return false;
            if (persUnit !== "all" && w.unitId !== persUnit) return false;
            if (q && !`${w.fullName} ${w.code} ${w.role} ${w.empType}`.toLowerCase().includes(q)) return false;
            return true;
          }),
          persSortBy
        );
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <section className="card card-navy-top" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <div className="row-flex">
                <div className="section-title">
                  <UserPlus size={16} /> اضافه و کسر نفرات ({toFa(list.length)} نفر)
                </div>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <a
                    className="btn-secondary"
                    href={`/api/export/personnel?monthKey=${encodeURIComponent(data.viewMonthKey)}&unitId=${encodeURIComponent(persUnit)}&status=${encodeURIComponent(persStatus)}&search=${encodeURIComponent(persSearch.trim())}&sortBy=${encodeURIComponent(persSortBy)}&sheet=roster&format=xlsx`}
                    style={{ textDecoration: "none" }}
                  >
                    <FileSpreadsheet size={14} /> خروجی اکسل کل نفرات (.xlsx)
                  </a>
                  <button type="button" className="btn-amber" onClick={onAddWorker}>
                    <Plus size={14} /> افزودن نیرو
                  </button>
                </div>
              </div>
              <div className="row-flex">
                <div className="search-wrap">
                  <span className="search-ico"><Search size={14} /></span>
                  <input className="search-input" placeholder="جستجو نام، کد یا سمت..." value={persSearch} onChange={(e) => setPersSearch(e.target.value)} />
                </div>
                <select className="field-select" style={{ width: "auto", minWidth: "150px" }} value={persUnit} onChange={(e) => setPersUnit(e.target.value)}>
                  <option value="all">همه واحدها</option>
                  {data.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
                <select
                  className="field-select"
                  style={{ width: "auto", minWidth: "135px" }}
                  value={persSortBy}
                  onChange={(e) => setPersSortBy(e.target.value as WorkerSortMode)}
                >
                  <option value="entryDate">مرتب‌سازی: تاریخ ورود</option>
                  <option value="lastName">مرتب‌سازی: نام خانوادگی</option>
                  <option value="firstName">مرتب‌سازی: نام</option>
                  <option value="code">مرتب‌سازی: کد پرسنلی</option>
                </select>
                <div className="filter-pills">
                  {(["active", "inactive", "all"] as const).map((st) => (
                    <button key={st} type="button" className={`filter-pill ${persStatus === st ? "active" : ""}`} onClick={() => setPersStatus(st)}>
                      {st === "active" ? "فعال" : st === "inactive" ? "تسویه‌شده" : "همه"}
                    </button>
                  ))}
                </div>
              </div>
            </section>
            <div className="matrix-scroll">
              <table className="compact-table">
                <thead>
                  <tr>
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
                  {list.map((w) => {
                    const u = data.units.find((x) => x.id === w.unitId);
                    const inact = w.status === "inactive";
                    return (
                      <tr key={w.id} className={inact ? "is-inactive" : ""}>
                        <td>{toFa(w.code)}</td>
                        <td className="text-right"><strong>{w.fullName}</strong></td>
                        <td>{w.role}</td>
                        <td>{w.empType}</td>
                        <td>{u?.name || "—"}</td>
                        <td><span className={`badge ${inact ? "err" : "ok"}`}>{inact ? "تسویه" : "فعال"}</span></td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          {!isSupervisionUnit(u) && (
                            <>
                              <button type="button" className="micro-btn" onClick={() => onOpenWorkerLifetime(w.id)}>پرونده</button>{" "}
                            </>
                          )}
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
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {tab === "trends" && (
        <TrendsPanel
          workers={data.allWorkersLite}
          isHrOnly={true}
          onOpenWorkerLifetime={onOpenWorkerLifetime}
        />
      )}

      {tab === "transfers" && (
        <TransfersPanel
          role="ADMIN_HR"
          hideMachinery={true}
          transferPolicy={data.settings.transferPolicy}
          transfers={data.transfers.filter((t) => t.kind === "worker")}
          bundles={data.bundles}
          units={data.units}
          allWorkersLite={data.allWorkersLite}
          allMachinesLite={[]}
          onActionTransfer={async () => {}}
          onOpenNewTransfer={() => {}}
          onOpenNewBundle={() => {}}
          onDeleteBundle={async () => {}}
        />
      )}

      {tab === "unlocks" && (
        <UnlockRequestsPanel
          role="ADMIN_HR"
          requests={(data.unlockRequests || []).filter((r) => r.scope !== "machinery")}
          units={data.units}
          allWorkersLite={data.allWorkersLite}
          defaultUnlockMinutes={data.settings.defaultUnlockMinutes || 240}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}

      {tab === "alerts" && (
        <AlertsPanel
          alerts={hrAlerts}
          onBulkDone={async () => {
            onToast("همه هشدارها خوانده و بسته شدند.", "ok");
            await onRefresh();
          }}
          onUpdateAlert={async (id, status, note) => {
            try {
              const res = await fetch(`/api/alerts/${encodeURIComponent(id)}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status, note }),
              });
              const out = await res.json().catch(() => ({}));
              if (!res.ok) {
                onToast(out.error || "خطا در ثبت وضعیت هشدار.", "warn");
                return;
              }
              onToast("وضعیت هشدار ثبت شد.", "ok");
              await onRefresh();
            } catch {
              onToast("خطا در ارتباط با سرور.", "warn");
            }
          }}
        />
      )}

      {/* Hidden icon imports kept clean */}
      <span className="hidden" aria-hidden="true">
        <Users /> <Wallet /> <TrendingUp /> <ArrowLeftRight /> <Bell />
      </span>
    </div>
  );
}
