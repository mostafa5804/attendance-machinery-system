"use client";

import React, { useMemo, useState } from "react";
import { FileSpreadsheet, Printer, Save, X } from "lucide-react";
import {
  JALALI_MONTHS,
  WEEKDAY_FA,
  fmtRial,
  getDaysInJalaliMonth,
  getJalaliWeekday,
  getMonthTitleFa,
  parseMonthKey,
  toFa,
  type CustomHolidayLite,
} from "@/lib/jalali";
import { computeMordadPayrollRow, isSupervisionUnit, sortWorkers, type WorkerSortMode } from "@/lib/domain";
import type {
  AttendanceDTO,
  SettingsDTO,
  UnitDTO,
  WorkerDTO,
  WorkerMonthlyPayrollDTO,
  WorkerRateHistoryDTO,
} from "@/lib/types";
import { printIsolated } from "./PrintModals";
import { ModalBackdrop } from "./ModalBackdrop";
import { DefaultLogoSvg } from "./LogoSvg";

export function OfficialMehrReportModal({
  workers,
  units,
  unitIdFilter,
  attendance,
  viewMonthKey,
  settings,
  monthLocked,
  onClose,
}: {
  workers: WorkerDTO[];
  units: UnitDTO[];
  unitIdFilter: string;
  attendance: AttendanceDTO[];
  viewMonthKey: string;
  settings: SettingsDTO;
  monthLocked?: boolean;
  onClose: () => void;
}) {
  const { jy, jm } = parseMonthKey(viewMonthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const monthName = JALALI_MONTHS[jm];
  const unitName = unitIdFilter !== "all" ? units.find((u) => u.id === unitIdFilter)?.name || "" : "";
  const [includeZero, setIncludeZero] = useState(false);
  const [empTypeFilter, setEmpTypeFilter] = useState("all");
  const [sortBy, setSortBy] = useState<WorkerSortMode>("entryDate");

  const recMap = useMemo(() => {
    const m = new Map<string, AttendanceDTO>();
    for (const r of attendance) {
      if (r.monthKey === viewMonthKey) m.set(`${r.workerId}__${r.jDay}`, r);
    }
    return m;
  }, [attendance, viewMonthKey]);

  const list = useMemo(
    () =>
      sortWorkers(
        workers.filter((w) => {
          if (unitIdFilter !== "all" && w.unitId !== unitIdFilter) return false;
          if (empTypeFilter !== "all" && w.empType !== empTypeFilter) return false;
          if (!includeZero) {
            let active = false;
            for (let d = 1; d <= daysInM; d++) {
              const c = recMap.get(`${w.id}__${d}`);
              if (c && ((c.status === "present" || c.status === "mission") && c.totalHours > 0 || c.status === "leave" || c.status === "absent")) {
                active = true;
                break;
              }
            }
            if (!active) return false;
          }
          return true;
        }),
        sortBy
      ),
    [workers, unitIdFilter, empTypeFilter, includeZero, sortBy, daysInM, recMap]
  );

  const xlsxUrl = `/api/export/official?format=mehr&monthKey=${encodeURIComponent(viewMonthKey)}&unitId=${encodeURIComponent(unitIdFilter)}&empType=${encodeURIComponent(empTypeFilter)}&sortBy=${encodeURIComponent(sortBy)}&includeZero=${includeZero}`;

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box modal-wide" style={{ maxWidth: "1200px" }}>
        <div className="modal-head no-print">
          <span className="modal-title">
            گزارش رسمی حضور و غیاب — {getMonthTitleFa(viewMonthKey)}{unitName ? ` — ${unitName}` : ""}
          </span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className={`indiv-report ${monthLocked ? "" : "draft-watermark"}`}>
          {!monthLocked && <div className="draft-watermark-text">پیش‌نویس — ماه باز</div>}
          <div style={{ textAlign: "center", fontWeight: 700, fontSize: "13px", color: "#0F2942", marginBottom: "6px" }}>
            لیست حضور و غیاب پرسنل {settings.projectName} ({monthName} ماه {toFa(jy)}){unitName ? ` — ${unitName}` : ""}
          </div>

          <div className="table-wrap">
            <table className="official-sheet-table">
              <thead>
                <tr>
                  <th rowSpan={2} style={{ width: "30px" }}>ردیف</th>
                  <th rowSpan={2} style={{ minWidth: "135px" }}>نام و نام خانوادگی</th>
                  {Array.from({ length: daysInM }, (_, i) => {
                    const wd = WEEKDAY_FA[getJalaliWeekday(jy, jm, i + 1)];
                    return (
                      <th key={`wd-${i}`} className="wk-head">
                        {wd.replace("‌", " ").slice(0, 4)}
                      </th>
                    );
                  })}
                  <th rowSpan={2} style={{ width: "52px" }}>جمع کل</th>
                  <th rowSpan={2} style={{ minWidth: "90px" }}>عنوان شغلی</th>
                </tr>
                <tr>
                  {Array.from({ length: daysInM }, (_, i) => (
                    <th key={`d-${i}`}>{toFa(i + 1)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((w, idx) => {
                  let totalHrs = 0;
                  return (
                    <tr key={w.id}>
                      <td>{toFa(idx + 1)}</td>
                      <td style={{ textAlign: "right", fontWeight: 600, whiteSpace: "nowrap" }}>
                        {w.lastName} {w.firstName}
                      </td>
                      {Array.from({ length: daysInM }, (_, i) => {
                        const d = i + 1;
                        const c = recMap.get(`${w.id}__${d}`);
                        let txt = "";
                        let cls = "";
                        if (c) {
                          if (c.status === "leave") {
                            txt = "م";
                            cls = "off-leave";
                          } else if (c.status === "absent") {
                            txt = "غ";
                            cls = "off-abs";
                          } else if (c.status === "settled") {
                            txt = "تسویه";
                            cls = "off-settle";
                          } else if (c.totalHours > 0) {
                            txt = toFa(c.totalHours);
                            totalHrs += c.totalHours;
                          }
                        }
                        return <td key={d} className={cls}>{txt}</td>;
                      })}
                      <td style={{ fontWeight: 700, background: "#F1F5F9" }}>{toFa(totalHrs)}</td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{w.role}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="indiv-sigs" style={{ marginTop: "14px" }}>
            <div className="sig-box">{settings.sigPreparer || "تهیه کننده"}</div>
            <div className="sig-box">{settings.sigReviewer || "تایید کننده"}</div>
            <div className="sig-box">{settings.sigApprover || "تصویب کننده"}</div>
          </div>
        </div>

        <div className="modal-actions no-print" style={{ flexWrap: "wrap" }}>
          <select
            className="field-select"
            style={{ width: "auto", minWidth: "120px" }}
            aria-label="فیلتر نوع پرسنل"
            value={empTypeFilter}
            onChange={(e) => setEmpTypeFilter(e.target.value)}
          >
            <option value="all">همه انواع</option>
            <option value="پرسنل">پرسنل</option>
            <option value="نظارت">نظارت</option>
            <option value="مشاور">مشاور</option>
            <option value="کرمان">کرمان</option>
          </select>
          <select
            className="field-select"
            style={{ width: "auto", minWidth: "135px" }}
            aria-label="مرتب‌سازی پرسنل"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as WorkerSortMode)}
          >
            <option value="entryDate">مرتب‌سازی: تاریخ ورود</option>
            <option value="lastName">مرتب‌سازی: نام خانوادگی</option>
            <option value="firstName">مرتب‌سازی: نام</option>
            <option value="code">مرتب‌سازی: کد پرسنلی</option>
          </select>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "11.5px", cursor: "pointer", marginLeft: "auto" }}>
            <input type="checkbox" checked={includeZero} onChange={(e) => setIncludeZero(e.target.checked)} />
            نمایش تسویه‌شده‌ها / کارکرد صفر
          </label>
          <a className="btn-secondary" href={xlsxUrl} style={{ textDecoration: "none" }}>
            <FileSpreadsheet size={14} /> دانلود Excel فرمول‌دار (مهر ۱۴۰۵)
          </a>
          <button type="button" className="btn-primary" onClick={printIsolated}>
            <Printer size={14} /> چاپ / PDF (A4 افقی)
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function OfficialMordadPayrollModal({
  workers,
  units,
  unitIdFilter,
  attendance,
  workerMonthlyPayrolls,
  workerRateHistory,
  viewMonthKey,
  settings,
  customHolidays,
  monthLocked,
  allowLockedEdit,
  onSaved,
  onToast,
  onClose,
}: {
  workers: WorkerDTO[];
  units: UnitDTO[];
  unitIdFilter: string;
  attendance: AttendanceDTO[];
  workerMonthlyPayrolls: WorkerMonthlyPayrollDTO[];
  workerRateHistory?: WorkerRateHistoryDTO[];
  viewMonthKey: string;
  settings: SettingsDTO;
  customHolidays: CustomHolidayLite[];
  monthLocked?: boolean;
  allowLockedEdit?: boolean;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
  onClose: () => void;
}) {
  const canEditPayroll = !monthLocked || Boolean(allowLockedEdit);
  const { jy, jm } = parseMonthKey(viewMonthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const monthName = JALALI_MONTHS[jm];
  const [savingId, setSavingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Partial<WorkerMonthlyPayrollDTO>>>({});
  const [includeZero, setIncludeZero] = useState(false);
  const [empTypeFilter, setEmpTypeFilter] = useState("all");
  const [sortBy, setSortBy] = useState<WorkerSortMode>("entryDate");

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

  const supervisionUnitIds = useMemo(
    () => new Set(units.filter((u) => isSupervisionUnit(u)).map((u) => u.id)),
    [units]
  );

  const list = useMemo(
    () =>
      sortWorkers(
        workers.filter((w) => {
          if (supervisionUnitIds.has(w.unitId)) return false;
          if (unitIdFilter !== "all" && w.unitId !== unitIdFilter) return false;
          if (empTypeFilter !== "all" && w.empType !== empTypeFilter) return false;
          if (!includeZero) {
            const recs = recsByWorker.get(w.id) || [];
            const active = recs.some(
              (c) =>
                ((c.status === "present" || c.status === "mission") && c.totalHours > 0) ||
                c.status === "leave" ||
                c.status === "absent"
            );
            if (!active) return false;
          }
          return true;
        }),
        sortBy
      ),
    [workers, unitIdFilter, empTypeFilter, includeZero, sortBy, recsByWorker, supervisionUnitIds]
  );

  const adjMap = useMemo(() => {
    const m = new Map<string, WorkerMonthlyPayrollDTO>();
    for (const p of workerMonthlyPayrolls) m.set(p.workerId, p);
    return m;
  }, [workerMonthlyPayrolls]);

  const rows = list.map((w) => {
    const baseAdj = adjMap.get(w.id) || {
      workerId: w.id,
      monthKey: viewMonthKey,
      entitledLeave: 0,
      sickLeave: 0,
      advanceDeduction: 0,
      bonus: 0,
      note: "",
    };
    const mergedAdj = { ...baseAdj, ...(drafts[w.id] || {}) };
    return computeMordadPayrollRow({
      worker: w,
      recordsForMonth: recsByWorker.get(w.id) || [],
      monthKey: viewMonthKey,
      daysInMonth: daysInM,
      settings,
      customHolidays,
      monthlyAdj: mergedAdj,
      rateHistory: workerRateHistory,
    });
  });

  const totals = rows.reduce(
    (acc, r) => ({
      pres: acc.pres + r.presentDays,
      lv: acc.lv + r.workshopLeaveDays,
      tot: acc.tot + r.totalWorkedDays,
      ent: acc.ent + r.entitledLeave,
      sick: acc.sick + r.sickLeave,
      abs: acc.abs + r.absentDays,
      ot: acc.ot + r.overtimeHours,
      base: acc.base + r.baseSalary24Days,
      gross: acc.gross + r.grossPay,
      ins: acc.ins + r.insuranceDeduction,
      supIns: acc.supIns + r.supplementaryInsurance,
      adv: acc.adv + r.advanceDeduction,
      misc: acc.misc + r.miscDeduction + r.customDeductionsTotal,
      ded: acc.ded + r.totalDeductions,
      bon: acc.bon + r.bonus,
      net: acc.net + r.netPay,
    }),
    { pres: 0, lv: 0, tot: 0, ent: 0, sick: 0, abs: 0, ot: 0, base: 0, gross: 0, ins: 0, supIns: 0, adv: 0, misc: 0, ded: 0, bon: 0, net: 0 }
  );

  async function saveRow(workerId: string) {
    const dr = drafts[workerId];
    if (!dr) return;
    setSavingId(workerId);
    try {
      const res = await fetch("/api/payroll/monthly", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workerId, monthKey: viewMonthKey, ...dr }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا در ذخیره", "warn");
      else {
        setDrafts((prev) => {
          const n = { ...prev };
          delete n[workerId];
          return n;
        });
        onToast("تعدیلات حقوقی این ماه ذخیره شد.", "ok");
        await onSaved();
      }
    } finally {
      setSavingId(null);
    }
  }

  const setDraftField = (wid: string, field: keyof WorkerMonthlyPayrollDTO, val: string | number) => {
    setDrafts((prev) => ({
      ...prev,
      [wid]: { ...(prev[wid] || {}), [field]: val },
    }));
  };

  const unitLabel = unitIdFilter !== "all" ? units.find((u) => u.id === unitIdFilter)?.name : "";
  const xlsxUrl = `/api/export/official?format=mordad&monthKey=${encodeURIComponent(viewMonthKey)}&unitId=${encodeURIComponent(unitIdFilter)}&empType=${encodeURIComponent(empTypeFilter)}&sortBy=${encodeURIComponent(sortBy)}`;

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box modal-wide" style={{ maxWidth: "1360px" }}>
        <div className="modal-head no-print">
          <span className="modal-title">
            لیست حقوق پرسنل — {getMonthTitleFa(viewMonthKey)}{unitLabel ? ` — ${unitLabel}` : ""}
          </span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="no-print" style={{ fontSize: "11px", color: "var(--text-sec)", marginBottom: "6px" }}>
          فرمول فعال:{" "}
          <strong>
            {settings.payrollFormulaMode === "month_days"
              ? `مبنای کل ایام ماه (${toFa(daysInM)} روز)`
              : "مبنای ۲۴ روزه اقماری (حضور × مبلغ ۲۴ روز ÷ ۲۴)"}
            {settings.includeOvertimePay ? ` + اضافه‌کاری (ضریب ${toFa(settings.overtimeCoeff)})` : " (بدون اضافه‌کاری)"}
            {" + پاداش − مساعده/کسورات"}
          </strong>
        </div>

        <div className={`indiv-report ${monthLocked ? "" : "draft-watermark"}`}>
          {!monthLocked && <div className="draft-watermark-text">پیش‌نویس — ماه باز</div>}
          <div className="indiv-header" style={{ justifyContent: "center", flexDirection: "column", textAlign: "center", gap: "2px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", justifyContent: "center" }}>
              {settings.logoDataUrl ? (
                <img src={settings.logoDataUrl} alt="لوگو" style={{ width: 32, height: 32, objectFit: "contain" }} />
              ) : (
                <DefaultLogoSvg size={32} />
              )}
              <strong style={{ fontSize: "14px", color: "#0F2942" }}>{settings.companyName}</strong>
            </div>
            <div style={{ fontSize: "12.5px", fontWeight: 700 }}>لیست حقوق پرسنل</div>
            <div style={{ fontSize: "10.5px", color: "#334155" }}>
              ماه: {monthName} &nbsp;|&nbsp; گزارش کار پروژه: {settings.projectName} &nbsp;|&nbsp; سال: {toFa(jy)}
            </div>
          </div>

          <div className="table-wrap">
            <table className="official-sheet-table">
              <thead>
                <tr>
                  <th rowSpan={2}>ردیف</th>
                  <th rowSpan={2}>نام خانوادگی</th>
                  <th rowSpan={2}>نام</th>
                  <th rowSpan={2}>سمت</th>
                  <th rowSpan={2}>حضور در کارگاه</th>
                  <th rowSpan={2}>مرخصی کارگاهی</th>
                  <th rowSpan={2}>جمع ایام کارکرد</th>
                  <th colSpan={2}>مرخصی استفاده شده</th>
                  <th rowSpan={2}>غیبت</th>
                  <th rowSpan={2}>اضافه‌کاری (س)</th>
                  <th rowSpan={2}>مبلغ ۲۴ روز (ریال)</th>
                  <th rowSpan={2}>پاداش/مزایا</th>
                  <th rowSpan={2}>ناخالص دریافتی</th>
                  <th colSpan={4}>کسورات ماهانه (ریال)</th>
                  <th rowSpan={2}>جمع کسورات</th>
                  <th rowSpan={2}>خالص حقوق پرداختی (ریال)</th>
                  <th rowSpan={2}>توضیحات</th>
                  <th rowSpan={2} className="no-print">ذخیره</th>
                </tr>
                <tr>
                  <th>استحقاقی</th>
                  <th>استعلاجی</th>
                  <th>بیمه</th>
                  <th>بیمه تکمیلی</th>
                  <th>مساعده</th>
                  <th>متفرقه</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const hasDraft = Boolean(drafts[r.worker.id]);
                  return (
                    <tr key={r.worker.id}>
                      <td>{toFa(i + 1)}</td>
                      <td style={{ textAlign: "right", fontWeight: 600 }}>{r.worker.lastName}</td>
                      <td style={{ textAlign: "right" }}>{r.worker.firstName}</td>
                      <td style={{ textAlign: "right" }}>{r.worker.role}</td>
                      <td>{toFa(r.presentDays)}</td>
                      <td>{toFa(r.workshopLeaveDays)}</td>
                      <td style={{ fontWeight: 700 }}>{toFa(r.totalWorkedDays)}</td>
                      <td>
                        <input
                          type="number"
                          className="off-input no-print"
                          disabled={!canEditPayroll}
                          value={r.entitledLeave}
                          onChange={(e) => setDraftField(r.worker.id, "entitledLeave", Number(e.target.value) || 0)}
                        />
                        <span className="only-print-inline">{toFa(r.entitledLeave)}</span>
                      </td>
                      <td>
                        <input
                          type="number"
                          className="off-input no-print"
                          disabled={!canEditPayroll}
                          value={r.sickLeave}
                          onChange={(e) => setDraftField(r.worker.id, "sickLeave", Number(e.target.value) || 0)}
                        />
                        <span className="only-print-inline">{toFa(r.sickLeave)}</span>
                      </td>
                      <td style={{ color: r.absentDays > 0 ? "var(--absent)" : undefined }}>{toFa(r.absentDays)}</td>
                      <td>{toFa(r.overtimeHours)}</td>
                      <td dir="ltr">{fmtRial(r.baseSalary24Days)}</td>
                      <td>
                        <input
                          type="number"
                          className="off-input off-input-wide no-print"
                          disabled={!canEditPayroll}
                          value={r.bonus}
                          onChange={(e) => setDraftField(r.worker.id, "bonus", Number(e.target.value) || 0)}
                        />
                        <span className="only-print-inline">{fmtRial(r.bonus)}</span>
                      </td>
                      <td dir="ltr" style={{ fontWeight: 600 }}>{fmtRial(r.grossPay)}</td>
                      <td>
                        <input
                          type="number"
                          className="off-input off-input-wide no-print"
                          disabled={!canEditPayroll}
                          value={r.insuranceDeduction}
                          onChange={(e) => setDraftField(r.worker.id, "insuranceDeduction", Number(e.target.value) || 0)}
                        />
                        <span className="only-print-inline">{fmtRial(r.insuranceDeduction)}</span>
                      </td>
                      <td>
                        <input
                          type="number"
                          className="off-input off-input-wide no-print"
                          disabled={!canEditPayroll}
                          value={r.supplementaryInsurance}
                          onChange={(e) => setDraftField(r.worker.id, "supplementaryInsurance", Number(e.target.value) || 0)}
                        />
                        <span className="only-print-inline">{fmtRial(r.supplementaryInsurance)}</span>
                      </td>
                      <td>
                        <input
                          type="number"
                          className="off-input off-input-wide no-print"
                          disabled={!canEditPayroll}
                          value={r.advanceDeduction}
                          onChange={(e) => setDraftField(r.worker.id, "advanceDeduction", Number(e.target.value) || 0)}
                        />
                        <span className="only-print-inline">{fmtRial(r.advanceDeduction)}</span>
                      </td>
                      <td>
                        <input
                          type="number"
                          className="off-input off-input-wide no-print"
                          disabled={!canEditPayroll}
                          value={r.miscDeduction}
                          onChange={(e) => setDraftField(r.worker.id, "miscDeduction", Number(e.target.value) || 0)}
                        />
                        <span className="only-print-inline">{fmtRial(r.miscDeduction + r.customDeductionsTotal)}</span>
                      </td>
                      <td dir="ltr" style={{ color: "var(--absent)", fontWeight: 600 }}>{fmtRial(r.totalDeductions)}</td>
                      <td dir="ltr" style={{ fontWeight: 700, background: "var(--present-bg)", color: "var(--present)" }}>
                        {fmtRial(r.netPay)}
                      </td>
                      <td>
                        <input
                          type="text"
                          className="off-input off-input-note no-print"
                          disabled={!canEditPayroll}
                          value={r.note}
                          onChange={(e) => setDraftField(r.worker.id, "note", e.target.value)}
                        />
                        <span className="only-print-inline">{r.note}</span>
                      </td>
                      <td className="no-print">
                        {hasDraft ? (
                          <button
                            type="button"
                            className="micro-btn"
                            disabled={savingId === r.worker.id}
                            onClick={() => saveRow(r.worker.id)}
                          >
                            <Save size={11} /> {savingId === r.worker.id ? "..." : "ذخیره"}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ background: "var(--surface-muted)", fontWeight: 700 }}>
                  <td colSpan={4}>جمع کل ({toFa(rows.length)} نفر)</td>
                  <td>{toFa(totals.pres)}</td>
                  <td>{toFa(totals.lv)}</td>
                  <td>{toFa(totals.tot)}</td>
                  <td>{toFa(totals.ent)}</td>
                  <td>{toFa(totals.sick)}</td>
                  <td>{toFa(totals.abs)}</td>
                  <td>{toFa(totals.ot)}</td>
                  <td dir="ltr">{fmtRial(totals.base)}</td>
                  <td dir="ltr">{fmtRial(totals.bon)}</td>
                  <td dir="ltr">{fmtRial(totals.gross)}</td>
                  <td dir="ltr">{fmtRial(totals.ins)}</td>
                  <td dir="ltr">{fmtRial(totals.supIns)}</td>
                  <td dir="ltr">{fmtRial(totals.adv)}</td>
                  <td dir="ltr">{fmtRial(totals.misc)}</td>
                  <td dir="ltr" style={{ color: "var(--absent)" }}>{fmtRial(totals.ded)}</td>
                  <td dir="ltr" style={{ background: "var(--present-bg)", color: "var(--present)" }}>{fmtRial(totals.net)}</td>
                  <td colSpan={2}></td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="indiv-sigs" style={{ marginTop: "14px" }}>
            <div className="sig-box">{settings.sigPreparer || "تهیه کننده"}</div>
            <div className="sig-box">{settings.sigReviewer || "تایید کننده"}</div>
            <div className="sig-box">{settings.sigApprover || "تصویب کننده"}</div>
          </div>
        </div>

        <div className="modal-actions no-print" style={{ flexWrap: "wrap" }}>
          <select
            className="field-select"
            style={{ width: "auto", minWidth: "120px" }}
            aria-label="فیلتر نوع پرسنل"
            value={empTypeFilter}
            onChange={(e) => setEmpTypeFilter(e.target.value)}
          >
            <option value="all">همه انواع</option>
            <option value="پرسنل">پرسنل</option>
            <option value="نظارت">نظارت</option>
            <option value="مشاور">مشاور</option>
            <option value="کرمان">کرمان</option>
          </select>
          <select
            className="field-select"
            style={{ width: "auto", minWidth: "135px" }}
            aria-label="مرتب‌سازی پرسنل"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as WorkerSortMode)}
          >
            <option value="entryDate">مرتب‌سازی: تاریخ ورود</option>
            <option value="lastName">مرتب‌سازی: نام خانوادگی</option>
            <option value="firstName">مرتب‌سازی: نام</option>
            <option value="code">مرتب‌سازی: کد پرسنلی</option>
          </select>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "11.5px", cursor: "pointer", marginLeft: "auto" }}>
            <input type="checkbox" checked={includeZero} onChange={(e) => setIncludeZero(e.target.checked)} />
            نمایش تسویه‌شده‌ها / کارکرد صفر
          </label>
          <a className="btn-secondary" href={`${xlsxUrl}&includeZero=${includeZero}`} style={{ textDecoration: "none" }}>
            <FileSpreadsheet size={14} /> دانلود Excel فرمول‌دار (مرداد ۱۴۰۵)
          </a>
          <button type="button" className="btn-primary" onClick={printIsolated}>
            <Printer size={14} /> چاپ / PDF (A4 افقی)
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
