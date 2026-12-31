"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, FileSpreadsheet, Grid3X3, Printer, Search } from "lucide-react";
import { isSupervisionUnit, sortWorkers, type WorkerSortMode } from "@/lib/domain";
import {
  WEEKDAY_SHORT,
  getDaysInJalaliMonth,
  getJalaliWeekday,
  getMonthTitleFa,
  isHolidayOrFriday,
  parseMonthKey,
  toFa,
  toFaFixed,
  type CustomHolidayLite,
} from "@/lib/jalali";
import type { AttendanceCommentDTO, AttendanceDTO, SettingsDTO, UnitDTO, WorkerDTO } from "@/lib/types";

interface Props {
  workers: WorkerDTO[];
  units: UnitDTO[];
  attendance: AttendanceDTO[];
  attendanceComments?: AttendanceCommentDTO[];
  viewMonthKey: string;
  currentMonthDay: number;
  stdHours: number;
  monthLocked: boolean;
  allowLockedEdit?: boolean;
  isHr: boolean;
  customHolidays: CustomHolidayLite[];
  settings?: SettingsDTO;
  hideUnitFilter?: boolean;
  hideExports?: boolean;
  onEditCell?: (worker: WorkerDTO, jDay: number, existing?: AttendanceDTO) => void;
  onOpenCellComments?: (worker: WorkerDTO, jDay: number) => void;
  onOpenOfficialMehr?: (unitId: string) => void;
  onOpenWorkerReport: (workerId: string) => void;
  onOpenWorkerLifetime?: (workerId: string) => void;
}

export function PersonnelMatrix({
  workers,
  units,
  attendance,
  attendanceComments = [],
  viewMonthKey,
  currentMonthDay,
  stdHours,
  monthLocked,
  allowLockedEdit,
  isHr,
  customHolidays,
  settings,
  hideUnitFilter,
  hideExports,
  onEditCell,
  onOpenCellComments,
  onOpenOfficialMehr,
  onOpenWorkerReport,
  onOpenWorkerLifetime,
}: Props) {
  const [search, setSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState("all");
  const [empTypeFilter, setEmpTypeFilter] = useState("all");
  const [showZero, setShowZero] = useState(false);
  const [sortBy, setSortBy] = useState<WorkerSortMode>("entryDate");
  const supervisionUnitIds = useMemo(
    () => new Set(units.filter((u) => isSupervisionUnit(u)).map((u) => u.id)),
    [units]
  );
  const xlsxUrl = `/api/export/personnel?monthKey=${encodeURIComponent(viewMonthKey)}&unitId=${encodeURIComponent(hideUnitFilter ? "all" : unitFilter)}&empType=${encodeURIComponent(empTypeFilter)}&search=${encodeURIComponent(search.trim())}&sortBy=${encodeURIComponent(sortBy)}&format=xlsx`;
  const [expandedMobId, setExpandedMobId] = useState<string | null>(null);

  const { jy, jm } = parseMonthKey(viewMonthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);

  const attMap = useMemo(() => {
    const m = new Map<string, AttendanceDTO>();
    for (const r of attendance) {
      if (r.monthKey === viewMonthKey) m.set(`${r.workerId}__${r.jDay}`, r);
    }
    return m;
  }, [attendance, viewMonthKey]);

  const commentCountMap = useMemo(() => {
    const m = new Map<string, { total: number; pending: number }>();
    for (const c of attendanceComments) {
      if (c.monthKey !== viewMonthKey) continue;
      const k = `${c.workerId}__${c.jDay}`;
      const cur = m.get(k) || { total: 0, pending: 0 };
      cur.total++;
      if (c.applyStatus === "pending") cur.pending++;
      m.set(k, cur);
    }
    return m;
  }, [attendanceComments, viewMonthKey]);

  const summary = useMemo(() => {
    const q = search.trim().toLowerCase();
    const dayTotals = new Array<number>(32).fill(0);
    let grandReg = 0;
    let grandOt = 0;
    let grandHol = 0;
    let grandSum = 0;
    let grandEq = 0;

    const rows = sortWorkers(
      workers.filter((w) => {
        if (unitFilter !== "all" && w.unitId !== unitFilter) return false;
        if (!hideUnitFilter && empTypeFilter !== "all" && w.empType !== empTypeFilter) return false;
        if (q && !`${w.lastName} ${w.firstName} ${w.code} ${w.role}`.toLowerCase().includes(q)) return false;
        return true;
      }),
      sortBy
    )
      .map((w) => {
        const cells: { status: string; hours: number }[] = [];
        let reg = 0;
        let ot = 0;
        let hol = 0;
        let worked = 0;
        let lv = 0;
        let ab = 0;
        let ms = 0;
        for (let d = 1; d <= 31; d++) {
          const rec = attMap.get(`${w.id}__${d}`);
          const status = rec?.status || "unlogged";
          const h = status === "present" || status === "mission" ? Number(rec?.totalHours) || 0 : 0;
          cells.push({ status, hours: h });
          if (d <= daysInM) {
            if (status === "leave") lv++;
            else if (status === "absent") ab++;
            else if (status === "mission") ms++;
            if (h > 0) {
              worked++;
              if (isHolidayOrFriday(jy, jm, d, customHolidays)) hol += h;
              else if (h > stdHours) {
                reg += stdHours;
                ot += h - stdHours;
              } else reg += h;
            }
          }
        }
        const sum = reg + ot + hol;
        const eq = sum / stdHours;
        const rate = currentMonthDay > 0 ? Math.min(100, Math.round((worked / currentMonthDay) * 100)) : 0;
        const hasActivity = sum > 0 || lv > 0 || ab > 0 || ms > 0;
        const note = w.status === "inactive" ? `تسویه (${w.exitDate || "-"})` : w.monthNote || "";
        return { worker: w, cells, reg, ot, hol, sum, eq, worked, lv, ab, ms, rate, note, hasActivity };
      })
      .filter((r) => {
        if (!showZero) {
          if (!r.hasActivity) return false;
          if (r.worker.status === "inactive" && r.sum === 0) return false;
        }
        return true;
      });

    for (const r of rows) {
      grandReg += r.reg;
      grandOt += r.ot;
      grandHol += r.hol;
      grandSum += r.sum;
      grandEq += r.eq;
      for (let d = 1; d <= daysInM; d++) {
        dayTotals[d] += r.cells[d - 1]?.hours || 0;
      }
    }

    return { rows, dayTotals, grandReg, grandOt, grandHol, grandSum, grandEq };
  }, [workers, attMap, viewMonthKey, unitFilter, hideUnitFilter, empTypeFilter, showZero, search, sortBy, daysInM, jy, jm, customHolidays, stdHours, currentMonthDay]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <section className="card card-navy-top no-print" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <div className="row-flex">
          <div className="section-title">
            <Grid3X3 size={16} /> کارکرد ماهانه نفرات — {getMonthTitleFa(viewMonthKey)}
            {monthLocked && <span className="badge ok">تأیید و قفل نهایی ماه</span>}
            {isHr && <span className="badge info">فقط‌خواندنی</span>}
          </div>
          {!hideExports && (
            <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
              <a className="btn-secondary" href={xlsxUrl} style={{ textDecoration: "none" }}>
                <FileSpreadsheet size={14} /> خروجی اکسل (.xlsx)
              </a>
              {onOpenOfficialMehr && (
                <button type="button" className="btn-amber" onClick={() => onOpenOfficialMehr(unitFilter)}>
                  <Printer size={14} /> گزارش رسمی حضور و غیاب (چاپ و اکسل)
                </button>
              )}
            </div>
          )}
        </div>

        <div className="row-flex">
          <div className="search-wrap">
            <span className="search-ico">
              <Search size={14} />
            </span>
            <input
              type="text"
              className="search-input"
              placeholder="جستجو نام، کد پرسنلی یا سمت..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {!hideUnitFilter && (
            <select
              className="field-select"
              style={{ width: "auto", minWidth: "160px" }}
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
            >
              <option value="all">همه واحدها ({toFa(units.length)})</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.supervisorName})
                </option>
              ))}
            </select>
          )}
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

        {!hideUnitFilter && (
          <div className="filter-pills">
            {["all", "پرسنل", "نظارت", "مشاور", "کرمان"].map((et) => (
              <button
                key={et}
                type="button"
                className={`filter-pill ${empTypeFilter === et ? "active" : ""}`}
                onClick={() => setEmpTypeFilter(et)}
              >
                {et === "all" ? "همه انواع انسانی" : et}
              </button>
            ))}
            <span style={{ fontSize: "11px", color: "var(--text-sec)", marginRight: "auto" }}>
              نمایش: <strong>{toFa(summary.rows.length)} نفر</strong>
            </span>
          </div>
        )}
      </section>

      {/* Mobile-friendly summary cards (replaces broken horizontal-scroll sticky table on phones) */}
      <div className="mobile-monthly-list no-print">
        {!summary.rows.length ? (
          <div className="empty-state">کارکرد ثبت‌شده‌ای برای این ماه یافت نشد.</div>
        ) : (
          summary.rows.map((r, i) => {
            const isExp = expandedMobId === r.worker.id;
            return (
              <div key={r.worker.id} className="mobile-monthly-card">
                <div
                  className="mobile-monthly-head"
                  onClick={() => setExpandedMobId(isExp ? null : r.worker.id)}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: "12.5px" }}>
                      {toFa(i + 1)}. {r.worker.fullName}
                    </div>
                    <div className="wcard-sub">{r.worker.role}</div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "5px", flexShrink: 0, flexWrap: "wrap" }}>
                    {onOpenWorkerLifetime && !supervisionUnitIds.has(r.worker.unitId) && (
                      <button
                        type="button"
                        className="micro-btn"
                        style={{ background: "#e0f2fe", color: "#0369a1", borderColor: "#7dd3fc" }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenWorkerLifetime(r.worker.id);
                        }}
                      >
                        تاریخچه کل ماه‌ها
                      </button>
                    )}
                    {!hideExports && (
                      <button
                        type="button"
                        className="micro-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenWorkerReport(r.worker.id);
                        }}
                      >
                        کارت تکی
                      </button>
                    )}
                    <span className="badge ok">{toFa(r.sum)} س</span>
                    <span className="badge navy">{toFaFixed(r.eq, 1)} روز</span>
                    {isExp ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </div>
                </div>
                <div className="mobile-monthly-stats">
                  <span>حضور: <strong>{toFa(r.worked)}</strong></span>
                  <span>مرخصی: <strong style={{ color: "var(--warn)" }}>{toFa(r.lv)}</strong></span>
                  <span>غیبت: <strong style={{ color: "var(--absent)" }}>{toFa(r.ab)}</strong></span>
                  <span>اضافه: <strong>{toFa(r.ot)} س</strong></span>
                </div>
                {isExp && (
                  <div className="mobile-monthly-days">
                    {Array.from({ length: daysInM }, (_, idx) => {
                      const d = idx + 1;
                      const c = r.cells[idx];
                      const val =
                        c.status === "leave"
                          ? "م"
                          : c.status === "absent"
                          ? "غ"
                          : c.status === "mission"
                          ? "مأ"
                          : c.status === "settled"
                          ? "تسویه"
                          : c.hours > 0
                          ? toFa(c.hours)
                          : "—";
                      const cls =
                        c.status === "leave"
                          ? "is-lv"
                          : c.status === "absent"
                          ? "is-ab"
                          : c.status === "mission"
                          ? "is-mis"
                          : c.hours > 0
                          ? "is-pr"
                          : "";
                      return (
                        <div key={d} className={`mob-day-chip ${cls}`}>
                          <span className="mob-day-num">{toFa(d)}</span>
                          <span className="mob-day-val">{val}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className={`desktop-matrix-wrap ${monthLocked ? "" : "draft-watermark"}`}>
      {!monthLocked && <div className="draft-watermark-text">پیش‌نویس — ماه باز ({getMonthTitleFa(viewMonthKey)})</div>}
      <div className="matrix-scroll">
        <table className="matrix-table">
          <thead>
            <tr>
              <th className="col-sticky-idx">ردیف</th>
              <th className="col-sticky-ln">نام خانوادگی</th>
              <th className="col-sticky-fn">نام</th>
              <th className="col-role">سمت</th>
              {Array.from({ length: 31 }, (_, i) => {
                const d = i + 1;
                const unused = d > daysInM;
                const hol = !unused && isHolidayOrFriday(jy, jm, d, customHolidays);
                return (
                  <th
                    key={d}
                    className={`col-day ${
                      unused
                        ? "col-day-unused"
                        : d === currentMonthDay
                        ? "is-today"
                        : hol
                        ? "col-hol-head"
                        : ""
                    }`}
                  >
                    {toFa(d)}
                    <div style={{ fontSize: "8px", fontWeight: 400 }}>
                      {unused ? "-" : WEEKDAY_SHORT[getJalaliWeekday(jy, jm, d)]}
                    </div>
                  </th>
                );
              })}
              <th className="col-stat">عادی</th>
              <th className="col-stat">اضافه‌کاری</th>
              <th className="col-stat">جمعه/تعطیل</th>
              <th className="col-sum">جمع کل</th>
              <th className="col-equiv">معادل {toFa(stdHours)}س</th>
              <th className="col-stat">حضور٪</th>
              <th className="col-note">توضیحات</th>
              <th className="no-print">کارت</th>
            </tr>
          </thead>
          <tbody>
            {summary.rows.map((r, ri) => (
              <tr key={r.worker.id} className={r.worker.status === "inactive" ? "row-inactive" : ""}>
                <td className="col-sticky-idx">{toFa(ri + 1)}</td>
                <td className="col-sticky-ln">{r.worker.lastName}</td>
                <td className="col-sticky-fn">{r.worker.firstName}</td>
                <td className="col-role">
                  {r.worker.role}
                  {r.worker.empType !== "پرسنل" && (
                    <span className="badge navy" style={{ marginRight: "4px", fontSize: "9px", padding: "1px 4px" }}>
                      {r.worker.empType}
                    </span>
                  )}
                </td>
                {r.cells.map((c, ci) => {
                  const dNum = ci + 1;
                  const unused = dNum > daysInM;
                  const hol = !unused && isHolidayOrFriday(jy, jm, dNum, customHolidays);
                  let content: React.ReactNode = <span className="mx-unlogged">-</span>;
                  if (unused) content = "";
                  else if (c.status === "absent") content = <span className="mx-badge mx-abs">غ</span>;
                  else if (c.status === "leave") content = <span className="mx-badge mx-leave">م</span>;
                  else if (c.status === "settled") content = <span className="mx-badge mx-settle">تسویه</span>;
                  else if (c.status === "mission") content = <span className="mx-badge mx-mis">مأ</span>;
                  else if (c.status === "unlogged") content = <span className="mx-unlogged">-</span>;
                  else if (c.hours > stdHours) content = <span className="mx-badge mx-ot">{toFa(c.hours)}</span>;
                  else content = c.hours > 0 ? toFa(c.hours) : "-";

                  const canEditCell = !isHr && (!monthLocked || Boolean(allowLockedEdit)) && !unused && Boolean(onEditCell);
                  const canCommentCell = !unused && Boolean(onOpenCellComments);
                  const cInfo = commentCountMap.get(`${r.worker.id}__${dNum}`);
                  return (
                    <td
                      key={dNum}
                      className={`col-day ${unused ? "col-day-unused" : hol ? "col-hol" : ""} ${canEditCell || canCommentCell ? "clickable-cell" : ""}`}
                      style={{ position: "relative" }}
                      title={
                        canEditCell
                          ? `کلیک: اصلاح روز ${toFa(dNum)} | کلیک راست: کامنت`
                          : canCommentCell
                          ? `کلیک برای مشاهده/ثبت کامنت روز ${toFa(dNum)}`
                          : undefined
                      }
                      onClick={
                        canEditCell
                          ? () => onEditCell!(r.worker, dNum, attMap.get(`${r.worker.id}__${dNum}`))
                          : canCommentCell
                          ? () => onOpenCellComments!(r.worker, dNum)
                          : undefined
                      }
                      onContextMenu={
                        canCommentCell
                          ? (e) => {
                              e.preventDefault();
                              onOpenCellComments!(r.worker, dNum);
                            }
                          : undefined
                      }
                    >
                      {content}
                      {cInfo && cInfo.total > 0 && (
                        <span
                          title={`${toFa(cInfo.total)} کامنت`}
                          onClick={(e) => {
                            if (canCommentCell) {
                              e.stopPropagation();
                              onOpenCellComments!(r.worker, dNum);
                            }
                          }}
                          style={{
                            position: "absolute",
                            top: 1,
                            left: 1,
                            width: 7,
                            height: 7,
                            borderRadius: "50%",
                            background: cInfo.pending > 0 ? "#f59e0b" : "#10b981",
                            cursor: "pointer",
                          }}
                        />
                      )}
                    </td>
                  );
                })}
                <td className="col-stat">{toFa(r.reg)}</td>
                <td className="col-stat">{toFa(r.ot)}</td>
                <td className="col-stat" style={{ color: "var(--holiday-text)" }}>
                  {toFa(r.hol)}
                </td>
                <td className="col-sum">{toFa(r.sum)}</td>
                <td className="col-equiv">{toFaFixed(r.eq, 1)}</td>
                <td className="col-stat">{toFa(r.rate)}٪</td>
                <td className="col-note">{r.note}</td>
                <td className="no-print" style={{ whiteSpace: "nowrap" }}>
                  {!hideExports && (
                    <button
                      type="button"
                      className="micro-btn"
                      onClick={() => onOpenWorkerReport(r.worker.id)}
                    >
                      تکی
                    </button>
                  )}
                  {onOpenWorkerLifetime && !supervisionUnitIds.has(r.worker.unitId) && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="micro-btn"
                        style={{ background: "#e0f2fe", color: "#0369a1", borderColor: "#7dd3fc" }}
                        onClick={() => onOpenWorkerLifetime(r.worker.id)}
                      >
                        {isHr ? "تاریخچه کل ماه‌ها" : "پرونده"}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="col-sticky-idx"></td>
              <td className="col-sticky-ln">جمع کل</td>
              <td className="col-sticky-fn">{toFa(summary.rows.length)} نفر</td>
              <td className="col-role">مجموع ساعات</td>
              {Array.from({ length: 31 }, (_, i) => {
                const td = i + 1;
                return (
                  <td key={td} className={`col-day ${td > daysInM ? "col-day-unused" : ""}`}>
                    {td <= daysInM && summary.dayTotals[td] > 0 ? toFa(summary.dayTotals[td]) : "-"}
                  </td>
                );
              })}
              <td className="col-stat">{toFa(summary.grandReg)}</td>
              <td className="col-stat">{toFa(summary.grandOt)}</td>
              <td className="col-stat">{toFa(summary.grandHol)}</td>
              <td className="col-sum">{toFa(summary.grandSum)}</td>
              <td className="col-equiv">{toFaFixed(summary.grandEq, 1)}</td>
              <td className="col-stat">-</td>
              <td className="col-note">مبنا {toFa(stdHours)}س</td>
              <td className="no-print"></td>
            </tr>
          </tfoot>
        </table>
      </div>
      </div>

      {/* Official 3-column signature block (print & screen) */}
      <div className="sig-row-3">
        <div className="sig-box-3">{settings?.sigPreparer || "تهیه کننده"}</div>
        <div className="sig-box-3">{settings?.sigReviewer || "تایید کننده"}</div>
        <div className="sig-box-3">{settings?.sigApprover || "تصویب کننده"}</div>
      </div>
    </div>
  );
}
