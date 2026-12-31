"use client";

import React, { useMemo, useState } from "react";
import { Copy, FileSpreadsheet, FileText, Folder, Printer, Search, Wallet } from "lucide-react";
import {
  fmtRial,
  getDaysInJalaliMonth,
  getMonthTitleFa,
  isHolidayOrFriday,
  parseMonthKey,
  toFa,
  toFaFixed,
  type CustomHolidayLite,
} from "@/lib/jalali";
import { computeMordadPayrollRow, isSupervisionUnit, sortWorkers, type WorkerSortMode } from "@/lib/domain";
import { MonthlyCommentsReviewPanel } from "./AttendanceCommentsModal";
import type { AttendanceCommentDTO, AttendanceDTO, SettingsDTO, UnitDTO, WorkerDTO, WorkerMonthlyPayrollDTO, WorkerRateHistoryDTO } from "@/lib/types";

interface Props {
  workers: WorkerDTO[];
  units: UnitDTO[];
  attendance: AttendanceDTO[];
  workerMonthlyPayrolls?: WorkerMonthlyPayrollDTO[];
  workerRateHistory?: WorkerRateHistoryDTO[];
  viewMonthKey: string;
  stdHours: number;
  customHolidays: CustomHolidayLite[];
  settings: SettingsDTO;
  monthLocked: boolean;
  onOpenOfficialMordad?: (unitId: string) => void;
  onOpenWorkerLifetime: (workerId: string) => void;
  onOpenDeductions?: (worker: WorkerDTO) => void;
  onOpenPayslip?: (worker: WorkerDTO) => void;
  onRefresh?: () => Promise<void>;
  onToast?: (msg: string, kind?: "ok" | "warn" | "info") => void;
  attendanceComments?: AttendanceCommentDTO[];
  canApplyComments?: boolean;
}

export function PayrollSummaryPanel({
  workers,
  units,
  attendance,
  workerMonthlyPayrolls,
  workerRateHistory,
  viewMonthKey,
  stdHours,
  customHolidays,
  settings,
  monthLocked,
  onOpenOfficialMordad,
  onOpenWorkerLifetime,
  onOpenDeductions,
  onOpenPayslip,
  onRefresh,
  onToast,
  attendanceComments = [],
  canApplyComments = false,
}: Props) {
  const [search, setSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState("all");
  const [empTypeFilter, setEmpTypeFilter] = useState("all");
  const [showZero, setShowZero] = useState(false);
  const [sortBy, setSortBy] = useState<WorkerSortMode>("entryDate");
  const [copyBusy, setCopyBusy] = useState(false);

  const { jy, jm } = parseMonthKey(viewMonthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u.name])), [units]);
  const supervisionUnitIds = useMemo(
    () => new Set(units.filter((u) => isSupervisionUnit(u)).map((u) => u.id)),
    [units]
  );
  const payrollXlsxUrl = `/api/export/official?format=mordad&monthKey=${encodeURIComponent(viewMonthKey)}&unitId=${encodeURIComponent(unitFilter)}&empType=${encodeURIComponent(empTypeFilter)}&sortBy=${encodeURIComponent(sortBy)}`;

  const recsByWorker = useMemo(() => {
    const m = new Map<string, AttendanceDTO[]>();
    for (const r of attendance) {
      if (r.monthKey !== viewMonthKey) continue;
      const arr = m.get(r.workerId) || [];
      arr.push(r);
      m.set(r.workerId, arr);
    }
    return m;
  }, [attendance, viewMonthKey]);

  const adjMap = useMemo(() => {
    const m = new Map<string, WorkerMonthlyPayrollDTO>();
    for (const p of workerMonthlyPayrolls || []) m.set(p.workerId, p);
    return m;
  }, [workerMonthlyPayrolls]);

  const computed = useMemo(() => {
    const q = search.trim().toLowerCase();
    let totPres = 0, totLeave = 0, totAbs = 0, totOt = 0, totHol = 0, totEq = 0, totGross = 0, totDed = 0, totNet = 0;

    const rows = sortWorkers(
      workers.filter((w) => {
        if (supervisionUnitIds.has(w.unitId)) return false;
        if (unitFilter !== "all" && w.unitId !== unitFilter) return false;
        if (empTypeFilter !== "all" && w.empType !== empTypeFilter) return false;
        if (q && !`${w.fullName} ${w.code} ${w.role} ${w.nationalId} ${w.iban}`.toLowerCase().includes(q)) return false;
        return true;
      }),
      sortBy
    )
      .map((w) => {
        const mr = computeMordadPayrollRow({
          worker: w,
          recordsForMonth: recsByWorker.get(w.id) || [],
          monthKey: viewMonthKey,
          daysInMonth: daysInM,
          settings,
          customHolidays,
          monthlyAdj: adjMap.get(w.id) || null,
          rateHistory: workerRateHistory,
        });
        const eq = (mr.regularHours + mr.overtimeHours + mr.holidayHours) / stdHours;
        const hasActivity = mr.presentDays > 0 || mr.workshopLeaveDays > 0 || mr.absentDays > 0 || mr.missionDays > 0;
        return {
          worker: w,
          unitName: unitMap.get(w.unitId) || "—",
          pres: mr.presentDays,
          leave: mr.workshopLeaveDays,
          abs: mr.absentDays,
          mis: mr.missionDays,
          reg: mr.regularHours,
          ot: mr.overtimeHours,
          hol: mr.holidayHours,
          baseSalary24Days: mr.baseSalary24Days,
          grossPay: mr.grossPay,
          insuranceDeduction: mr.insuranceDeduction,
          supplementaryInsurance: mr.supplementaryInsurance,
          advanceDeduction: mr.advanceDeduction,
          miscDeduction: mr.miscDeduction + mr.customDeductionsTotal,
          totalDeductions: mr.totalDeductions,
          netPay: mr.netPay,
          eq,
          hasActivity,
        };
      })
      .filter((r) => {
        if (!showZero) {
          if (!r.hasActivity) return false;
          if (r.worker.status === "inactive" && r.pres === 0) return false;
        }
        return true;
      });

    for (const r of rows) {
      totPres += r.pres;
      totLeave += r.leave;
      totAbs += r.abs;
      totOt += r.ot;
      totHol += r.hol;
      totEq += r.eq;
      totGross += r.grossPay;
      totDed += r.totalDeductions;
      totNet += r.netPay;
    }

    return { rows, totPres, totLeave, totAbs, totOt, totHol, totEq, totGross, totDed, totNet };
  }, [workers, unitFilter, empTypeFilter, showZero, search, sortBy, daysInM, recsByWorker, adjMap, workerRateHistory, viewMonthKey, settings, customHolidays, stdHours, unitMap, supervisionUnitIds]);

  async function copyFixedDeductions() {
    if (!onRefresh || !onToast) return;
    if (!window.confirm("بیمه و بیمه تکمیلی ماه قبل برای نیروهای فعال دارای مقدار خالی کپی شوند؟")) return;
    setCopyBusy(true);
    try {
      const res = await fetch("/api/payroll/copy-deductions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetMonthKey: viewMonthKey, copyInsurance: true, copySupplementary: true, overwrite: false }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) onToast(out.error || "خطا در کپی کسورات", "warn");
      else {
        onToast(`بیمه و بیمه تکمیلی برای ${toFa(out.copiedCount || 0)} نفر از ماه قبل (${out.sourceMonthKey}) کپی شد.`, "ok");
        await onRefresh();
      }
    } finally {
      setCopyBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      {onRefresh && onToast && attendanceComments.length > 0 && (
        <MonthlyCommentsReviewPanel
          comments={attendanceComments}
          workers={workers}
          monthKey={viewMonthKey}
          canApplyToAttendance={canApplyComments}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}
      <section className="card card-navy-top no-print" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <div className="row-flex">
          <div className="section-title">
            <Wallet size={16} /> خلاصه حقوق و اداری (پل به لیست حقوق) — {getMonthTitleFa(viewMonthKey)}
            {!monthLocked && <span className="draft-badge-screen">پیش‌نویس</span>}
          </div>
          <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
            {onRefresh && onToast && (
              <button type="button" className="btn-secondary" disabled={copyBusy} onClick={copyFixedDeductions}>
                <Copy size={13} /> {copyBusy ? "..." : "کپی بیمه از ماه قبل"}
              </button>
            )}
            <a className="btn-secondary" href={payrollXlsxUrl} style={{ textDecoration: "none" }}>
              <FileSpreadsheet size={14} /> خروجی اکسل حقوق (.xlsx)
            </a>
            {onOpenOfficialMordad && (
              <button type="button" className="btn-amber" onClick={() => onOpenOfficialMordad(unitFilter)}>
                <Printer size={14} /> لیست رسمی حقوق پرسنل (چاپ و اکسل)
              </button>
            )}
          </div>
        </div>

        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">تعداد پرسنل</div>
            <div className="kpi-val">{toFa(computed.rows.length)}</div>
          </div>
          <div className="kpi-card k-ok">
            <div className="kpi-label">مجموع روز حضور</div>
            <div className="kpi-val">{toFa(computed.totPres)}</div>
          </div>
          <div className="kpi-card k-warn">
            <div className="kpi-label">مرخصی کارگاهی (م)</div>
            <div className="kpi-val">{toFa(computed.totLeave)}</div>
          </div>
          <div className="kpi-card k-err">
            <div className="kpi-label">غیبت (غ)</div>
            <div className="kpi-val">{toFa(computed.totAbs)}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">اضافه‌کاری / تعطیل</div>
            <div className="kpi-val" style={{ fontSize: "13px" }}>
              {toFa(computed.totOt)} / {toFa(computed.totHol)} س
            </div>
          </div>
          <div className="kpi-card k-ok">
            <div className="kpi-label">معادل روز کل</div>
            <div className="kpi-val">{toFaFixed(computed.totEq, 1)}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">جمع ناخالص (ریال)</div>
            <div className="kpi-val" dir="ltr" style={{ fontSize: "13px" }}>
              {fmtRial(computed.totGross)}
            </div>
          </div>
          <div className="kpi-card k-err">
            <div className="kpi-label">جمع کل کسورات (ریال)</div>
            <div className="kpi-val" dir="ltr" style={{ fontSize: "13px", color: "var(--absent)" }}>
              {fmtRial(computed.totDed)}
            </div>
          </div>
          <div className="kpi-card k-ok">
            <div className="kpi-label">جمع خالص پرداختی (ریال)</div>
            <div className="kpi-val" dir="ltr" style={{ fontSize: "13px", color: "var(--present)" }}>
              {fmtRial(computed.totNet)}
            </div>
          </div>
        </div>

        <div className="row-flex">
          <div className="search-wrap">
            <span className="search-ico"><Search size={14} /></span>
            <input
              className="search-input"
              placeholder="جستجو نام، کد، کد ملی یا شماره شبا..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="field-select" style={{ width: "auto", minWidth: "150px" }} value={unitFilter} onChange={(e) => setUnitFilter(e.target.value)}>
            <option value="all">همه واحدها</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select className="field-select" style={{ width: "auto", minWidth: "110px" }} value={empTypeFilter} onChange={(e) => setEmpTypeFilter(e.target.value)}>
            <option value="all">همه انواع</option>
            <option value="پرسنل">پرسنل</option>
            <option value="نظارت">نظارت</option>
            <option value="مشاور">مشاور</option>
            <option value="کرمان">کرمان</option>
          </select>
          <select
            className="field-select"
            style={{ width: "auto", minWidth: "135px" }}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as WorkerSortMode)}
            title="مرتب‌سازی نفرات"
          >
            <option value="entryDate">مرتب‌سازی: تاریخ ورود</option>
            <option value="lastName">مرتب‌سازی: نام خانوادگی</option>
            <option value="firstName">مرتب‌سازی: نام</option>
            <option value="code">مرتب‌سازی: کد پرسنلی</option>
          </select>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "11.5px", cursor: "pointer" }}>
            <input type="checkbox" checked={showZero} onChange={(e) => setShowZero(e.target.checked)} />
            نمایش تسویه‌شده‌ها / کارکرد صفر
          </label>
        </div>
      </section>

      <div className={monthLocked ? "" : "draft-watermark"}>
        {!monthLocked && <div className="draft-watermark-text">پیش‌نویس — ماه باز ({getMonthTitleFa(viewMonthKey)})</div>}
        <div className="matrix-scroll">
          <table className="readiness-table" style={{ fontSize: "11px" }}>
            <thead>
              <tr>
                <th>ردیف</th>
                <th>کد</th>
                <th className="text-right">نام و نام خانوادگی</th>
                <th>واحد</th>
                <th>نوع</th>
                <th>سمت</th>
                <th>کد ملی</th>
                <th>بانک / شبا</th>
                <th>پایه ۲۴ روز (ریال)</th>
                <th>حضور</th>
                <th>م</th>
                <th>غ</th>
                <th>مأ</th>
                <th>عادی (س)</th>
                <th>اضافه (س)</th>
                <th>تعطیل (س)</th>
                <th>معادل روز</th>
                <th>ناخالص (ریال)</th>
                <th>بیمه / تکمیلی</th>
                <th>مساعده / متفرقه</th>
                <th>جمع کسورات</th>
                <th>خالص پرداختی (ریال)</th>
                <th className="no-print">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {computed.rows.map((r, i) => (
                <tr key={r.worker.id} className={r.worker.status === "inactive" ? "row-inactive" : ""}>
                  <td>{toFa(i + 1)}</td>
                  <td>{toFa(r.worker.code)}</td>
                  <td className="text-right"><strong>{r.worker.fullName}</strong></td>
                  <td>{r.unitName}</td>
                  <td>{r.worker.empType}</td>
                  <td>{r.worker.role}</td>
                  <td dir="ltr">{r.worker.nationalId || "—"}</td>
                  <td dir="ltr" style={{ fontSize: "10px" }}>
                    {r.worker.bankName ? `${r.worker.bankName} — ` : ""}{r.worker.iban || "—"}
                  </td>
                  <td>{r.baseSalary24Days > 0 ? fmtRial(r.baseSalary24Days) : "—"}</td>
                  <td><strong>{toFa(r.pres)}</strong></td>
                  <td style={{ color: "var(--warn)" }}>{toFa(r.leave)}</td>
                  <td style={{ color: "var(--absent)" }}>{toFa(r.abs)}</td>
                  <td>{toFa(r.mis)}</td>
                  <td>{toFa(r.reg)}</td>
                  <td><strong>{toFa(r.ot)}</strong></td>
                  <td style={{ color: "var(--holiday-text)" }}>{toFa(r.hol)}</td>
                  <td><strong>{toFaFixed(r.eq, 1)}</strong></td>
                  <td dir="ltr">{fmtRial(r.grossPay)}</td>
                  <td dir="ltr" style={{ fontSize: "10px", color: "var(--text-sec)" }}>
                    {r.insuranceDeduction > 0 || r.supplementaryInsurance > 0
                      ? `${fmtRial(r.insuranceDeduction)} / ${fmtRial(r.supplementaryInsurance)}`
                      : "—"}
                  </td>
                  <td dir="ltr" style={{ fontSize: "10px", color: "var(--text-sec)" }}>
                    {r.advanceDeduction > 0 || r.miscDeduction > 0
                      ? `${fmtRial(r.advanceDeduction)} / ${fmtRial(r.miscDeduction)}`
                      : "—"}
                  </td>
                  <td dir="ltr" style={{ color: r.totalDeductions > 0 ? "var(--absent)" : undefined, fontWeight: r.totalDeductions > 0 ? 700 : 400 }}>
                    {r.totalDeductions > 0 ? fmtRial(r.totalDeductions) : "۰"}
                  </td>
                  <td dir="ltr" style={{ fontWeight: 700, color: "var(--present)" }}>{fmtRial(r.netPay)}</td>
                  <td className="no-print" style={{ whiteSpace: "nowrap" }}>
                    {onOpenDeductions && (
                      <>
                        <button type="button" className="micro-btn" style={{ background: "#fef2f2", color: "#991b1b" }} onClick={() => onOpenDeductions(r.worker)}>
                          <Wallet size={11} /> کسورات
                        </button>{" "}
                      </>
                    )}
                    {onOpenPayslip && (
                      <>
                        <button type="button" className="micro-btn" style={{ background: "#eff6ff", color: "#1d4ed8" }} onClick={() => onOpenPayslip(r.worker)}>
                          <FileText size={11} /> فیش
                        </button>{" "}
                      </>
                    )}
                    <button type="button" className="micro-btn" onClick={() => onOpenWorkerLifetime(r.worker.id)}>
                      <Folder size={11} /> پرونده
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="sig-row-3">
        <div className="sig-box-3">{settings.sigPreparer || "تهیه کننده"}</div>
        <div className="sig-box-3">{settings.sigReviewer || "تایید کننده"}</div>
        <div className="sig-box-3">{settings.sigApprover || "تصویب کننده"}</div>
      </div>
    </div>
  );
}
