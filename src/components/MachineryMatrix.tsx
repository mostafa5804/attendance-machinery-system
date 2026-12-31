"use client";

import React, { useMemo, useState } from "react";
import { Download, Edit2, FileSpreadsheet, Grid3X3, Plus, Printer, Search, Trash2, Truck, Wrench } from "lucide-react";
import {
  fmtRial,
  getJalaliMonthDays,
  getMachineryMonthBasisDays,
  getMonthTitleFa,
  isHolidayOrFriday,
  pad2,
  parseMonthKey,
  toFa,
  toFaFixed,
  type CustomHolidayLite,
} from "@/lib/jalali";
import {
  computeMachineryMonthBasis,
  getMachineGroupKey,
  getMachineGroupLabel,
  resolveMachineMonthTerms,
  sortMachinesByEntryDate,
} from "@/lib/domain";
import type { MachineDTO, MachineLogDTO, MachineMonthlyMetaDTO, MachineRateHistoryDTO, SettingsDTO, UnitDTO } from "@/lib/types";

interface Props {
  machines: MachineDTO[];
  units: UnitDTO[];
  machineLogs: MachineLogDTO[];
  machineMonthlyMeta?: MachineMonthlyMetaDTO[];
  machineRateHistory?: MachineRateHistoryDTO[];
  viewMonthKey: string;
  currentMonthDay: number;
  monthLocked?: boolean;
  allowLockedEdit?: boolean;
  isHr: boolean;
  hideFinancials?: boolean;
  customHolidays: CustomHolidayLite[];
  settings?: SettingsDTO;
  hideUnitFilter?: boolean;
  hideExports?: boolean;
  onAddMachine: (cat: "LIGHT" | "HEAVY") => void;
  onEditMachine: (m: MachineDTO) => void;
  onEditCell?: (machine: MachineDTO, jDay: number, existing?: MachineLogDTO) => void;
  onEditMonthlyMeta?: (machine: MachineDTO, existing?: MachineMonthlyMetaDTO) => void;
  onDeleteMachine?: (m: MachineDTO) => void;
  onOpenMachineReport: (machineId: string) => void;
  onOpenMachineLifetime: (machineId: string) => void;
}

export function MachineryMatrix({
  machines,
  units,
  machineLogs,
  machineMonthlyMeta,
  machineRateHistory,
  viewMonthKey,
  currentMonthDay,
  monthLocked,
  allowLockedEdit,
  isHr,
  hideFinancials,
  customHolidays,
  settings,
  hideUnitFilter,
  hideExports,
  onAddMachine,
  onEditMachine,
  onEditCell,
  onEditMonthlyMeta,
  onDeleteMachine,
  onOpenMachineReport,
  onOpenMachineLifetime,
}: Props) {
  const [cat, setCat] = useState<"LIGHT" | "HEAVY">("LIGHT");
  const [ownership, setOwnership] = useState<"all" | "RENTED" | "COMPANY">("all");
  const [unitFilter, setUnitFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showZero, setShowZero] = useState(false);

  const isLight = cat === "LIGHT";
  const basis = isLight ? 12 : 9;
  const { jy, jm } = parseMonthKey(viewMonthKey);
  const daysInM = getJalaliMonthDays(jy, jm);
  const monthBasisDays = getMachineryMonthBasisDays(jy, jm, settings?.machineryMonthBasis);
  const basisSummary = computeMachineryMonthBasis({
    monthKey: viewMonthKey,
    category: cat,
    unitRate: 0,
    machineryMonthBasis: settings?.machineryMonthBasis,
  });

  const logMap = useMemo(() => {
    const m = new Map<string, MachineLogDTO>();
    for (const l of machineLogs) {
      if (l.monthKey === viewMonthKey) m.set(`${l.machineId}__${l.jDay}`, l);
    }
    return m;
  }, [machineLogs, viewMonthKey]);

  const metaMap = useMemo(() => {
    const m = new Map<string, MachineMonthlyMetaDTO>();
    for (const mm of machineMonthlyMeta || []) {
      m.set(`${mm.machineId}__${mm.monthKey}`, mm);
    }
    return m;
  }, [machineMonthlyMeta]);

  const types = useMemo(() => {
    const set = new Set<string>();
    for (const m of machines) {
      if (m.category === cat) set.add(m.type);
    }
    return Array.from(set).sort();
  }, [machines, cat]);

  const data = useMemo(() => {
    const q = search.trim().toLowerCase();
    const dayTotals = new Array<number>(32).fill(0);
    let gH = 0, gA = 0, gEq = 0, gDed = 0, gPay = 0;

    const sortedMachines = sortMachinesByEntryDate(
      machines.filter((m) => {
        if (m.category !== cat) return false;
        if (ownership !== "all" && m.ownershipType !== ownership) return false;
        if (unitFilter !== "all" && m.unitId !== unitFilter) return false;
        if (typeFilter !== "all" && m.type !== typeFilter) return false;
        if (q && !`${m.code} ${m.type} ${m.ownerName} ${m.operatorName}`.toLowerCase().includes(q)) return false;
        return true;
      })
    );
    const groupCounters = new Map<string, number>();
    const rows = sortedMachines
      .map((m) => {
        const gk = getMachineGroupKey(m.category, m.ownershipType);
        const groupIdx = (groupCounters.get(gk) || 0) + 1;
        groupCounters.set(gk, groupIdx);
        const groupLabel = getMachineGroupLabel(m.category, m.ownershipType);
        const cells: { status: string; hours: number }[] = [];
        let sH = 0, aD = 0, hasLog = false;
        for (let d = 1; d <= 31; d++) {
          const rec = logMap.get(`${m.id}__${d}`);
          const status = rec?.status || "unlogged";
          const hrs = status === "active" ? Number(rec?.hours) || 0 : 0;
          cells.push({ status, hours: hrs });
          if (d <= daysInM && (status === "standby" || status === "breakdown" || (status === "active" && hrs > 0))) {
            hasLog = true;
          }
          if (d <= daysInM && status === "active" && hrs > 0) {
            sH += hrs;
            aD++;
          }
        }
        const eqDays = Math.round((sH / basis) * 100) / 100;
        const terms = resolveMachineMonthTerms(m, metaMap, viewMonthKey, machineRateHistory);
        const unitRate = terms.unitRate;
        const ded = terms.deduction;
        const payable = isLight ? Math.round(eqDays * unitRate - ded) : Math.round(sH * unitRate - ded);
        return { machine: m, groupIdx, groupLabel, cells, sH, aD, eqDays, unitRate, ded, note: terms.note, payable, hasLog };
      })
      .filter((r) => {
        if (!showZero) {
          if (!r.hasLog) return false;
          if (r.machine.status === "inactive" && r.sH === 0) return false;
        }
        return true;
      });

    for (const r of rows) {
      gH += r.sH; gA += r.aD; gEq += r.eqDays; gDed += r.ded; gPay += r.payable;
      for (let d = 1; d <= daysInM; d++) {
        dayTotals[d] += r.cells[d - 1]?.hours || 0;
      }
    }

    return { rows, dayTotals, gH, gA, gEq: Math.round(gEq * 100) / 100, gDed, gPay };
  }, [machines, cat, ownership, unitFilter, typeFilter, search, showZero, logMap, metaMap, machineRateHistory, viewMonthKey, daysInM, basis, isLight]);

  const exportUrl = (format: "csv" | "xlsx") =>
    `/api/export/machinery?monthKey=${encodeURIComponent(viewMonthKey)}&category=${cat}&ownership=${ownership}&unitId=${encodeURIComponent(unitFilter)}&type=${encodeURIComponent(typeFilter)}&search=${encodeURIComponent(search.trim())}&format=${format}&includeZero=${showZero}`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <section className="card card-navy-top no-print" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <div className="cat-toggle">
          <button
            type="button"
            className={`cat-btn ${isLight ? "active" : ""}`}
            onClick={() => {
              setCat("LIGHT");
              setTypeFilter("all");
            }}
          >
            <Truck size={15} /> روکش کل ماشین‌آلات سبک{" "}
            <span className="cat-sub">(مبنا ۱۲ ساعته / روزانه)</span>
          </button>
          <button
            type="button"
            className={`cat-btn ${!isLight ? "active" : ""}`}
            onClick={() => {
              setCat("HEAVY");
              setTypeFilter("all");
            }}
          >
            <Wrench size={15} /> روکش کل ماشین‌آلات سنگین{" "}
            <span className="cat-sub">(ساعتی / ۹ ساعت)</span>
          </button>
        </div>

        <div className="row-flex">
          <div className="section-title">
            <Grid3X3 size={16} />{" "}
            {isLight
              ? "روکش جامع کارکرد و صورت‌وضعیت ماشین‌آلات سبک"
              : "روکش جامع کارکرد و صورت‌وضعیت ماشین‌آلات سنگین"}{" "}
            — {getMonthTitleFa(viewMonthKey)}
            {isHr && <span className="badge info">فقط‌خواندنی</span>}
          </div>
          {!hideExports && (
            <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
              {!isHr && (
                <button type="button" className="btn-secondary" onClick={() => onAddMachine(cat)}>
                  <Plus size={14} /> افزودن دستگاه
                </button>
              )}
              <button type="button" className="btn-secondary" onClick={() => window.print()}>
                <Printer size={14} /> چاپ روکش
              </button>
              <a className="btn-secondary" href={exportUrl("xlsx")} style={{ textDecoration: "none" }}>
                <FileSpreadsheet size={14} /> Excel
              </a>
              <a className="btn-primary" href={exportUrl("csv")} style={{ textDecoration: "none" }}>
                <Download size={14} /> CSV روکش
              </a>
            </div>
          )}
        </div>

        <div style={{ fontSize: "10.5px", color: "var(--text-sec)" }}>
          بازه زمانی: {toFa(jy)}/{toFa(pad2(jm))}/۰۱ الی {toFa(jy)}/{toFa(pad2(jm))}/{toFa(daysInM)} | مبنای ماه:{" "}
          <strong>{basisSummary.basisLabel} ({toFa(monthBasisDays)} روز)</strong> | مبنای محاسبه:{" "}
          <strong>
            {isLight
              ? "مبلغ قابل پرداخت = (جمع کارکرد روز ۱۲ ساعته × مبلغ واحد روزانه) − کسورات"
              : "مبلغ قابل پرداخت = (جمع کل ساعت × مبلغ واحد ساعتی) − کسورات"}
          </strong>
        </div>

        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">تعداد دستگاه</div>
            <div className="kpi-val">{toFa(data.rows.length)}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">جمع کل ساعت</div>
            <div className="kpi-val">{toFa(data.gH)}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">{isLight ? "معادل روز (۱۲ ساعته)" : "معادل روز (۹ ساعته)"}</div>
            <div className="kpi-val">{toFaFixed(data.gEq, 2)}</div>
          </div>
          {!hideFinancials && (
            <div className="kpi-card k-ok">
              <div className="kpi-label">جمع قابل پرداخت (ریال)</div>
              <div className="kpi-val" style={{ color: "var(--present)", fontSize: "14px" }}>
                {fmtRial(data.gPay)}
              </div>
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
              placeholder="جستجو نام مالک، کد یا نوع دستگاه..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "11.5px", cursor: "pointer" }}>
            <input type="checkbox" checked={showZero} onChange={(e) => setShowZero(e.target.checked)} />
            نمایش کارکرد صفر
          </label>
          {!hideUnitFilter && (
            <select
              className="field-select"
              style={{ width: "auto", minWidth: "140px" }}
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
            >
              <option value="all">همه واحدها</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          )}
          <select
            className="field-select"
            style={{ width: "auto", minWidth: "135px" }}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="all">همه انواع</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </section>

      <div className="own-filter-bar no-print">
        <span style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--navy)" }}>نوع مالکیت:</span>
        {(
          [
            ["all", "همه"],
            ["RENTED", "استیجاری"],
            ["COMPANY", "شرکتی"],
          ] as const
        ).map(([val, lbl]) => (
          <button
            key={val}
            type="button"
            className={`filter-pill ${ownership === val ? "active" : ""}`}
            onClick={() => setOwnership(val)}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="mobile-monthly-list no-print">
        {!data.rows.length ? (
          <div className="empty-state">دستگاهی با کارکرد ثبت‌شده برای این ماه یافت نشد.</div>
        ) : (
          data.rows.map((r, ri) => (
            <div key={r.machine.id} className="mobile-monthly-card">
              <div className="mobile-monthly-head">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: "12.5px" }}>
                    {toFa(ri + 1)}. {r.machine.type} ({r.machine.code})
                  </div>
                  <div className="wcard-sub">
                    {r.machine.ownerName || r.machine.operatorName || "—"} ·{" "}
                    {r.machine.ownershipType === "RENTED" ? "استیجاری" : "شرکتی"}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "5px", flexShrink: 0 }}>
                  <span className="badge ok">{toFa(r.sH)} س</span>
                  <button
                    type="button"
                    className="micro-btn"
                    onClick={() => onOpenMachineReport(r.machine.id)}
                  >
                    فرم تکی
                  </button>
                </div>
              </div>
              <div className="mobile-monthly-stats">
                <span>روز فعال: <strong>{toFa(r.aD)}</strong></span>
                <span>معادل روز: <strong>{toFaFixed(r.eqDays, 2)}</strong></span>
                {!hideFinancials && (
                  <span>قابل پرداخت: <strong>{fmtRial(r.payable)}</strong></span>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <div className={`desktop-matrix-wrap ${monthLocked ? "" : "draft-watermark"}`}>
      {!monthLocked && <div className="draft-watermark-text">پیش‌نویس — ماه باز ({getMonthTitleFa(viewMonthKey)})</div>}
      <div className="matrix-scroll">
        <table className="matrix-table">
          <thead>
            <tr>
              <th className="col-sticky-idx">ردیف</th>
              <th className="col-sticky-mcode">نام و نام خانوادگی (مالک)</th>
              <th className="col-sticky-mtype">نوع دستگاه</th>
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
                    {toFa(pad2(d))}
                  </th>
                );
              })}
              <th className="col-stat">روز فعال</th>
              <th className="col-sum">جمع ساعت</th>
              <th className="col-equiv">{isLight ? "روز (۱۲س)" : "روز (۹س)"}</th>
              {!hideFinancials && (
                <>
                  <th className="mx-rate-col">{isLight ? "نرخ روزانه (ریال)" : "نرخ ساعتی (ریال)"}</th>
                  <th className="mx-rate-col">کسورات (ریال)</th>
                  <th className="mx-pay-col">قابل پرداخت (ریال)</th>
                </>
              )}
              <th className="col-note">توضیحات</th>
              <th className="no-print">فرم تکی</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r, ri) => (
              <tr key={r.machine.id}>
                <td className="col-sticky-idx" title={`${r.groupLabel} — ردیف ${toFa(r.groupIdx)} (ورود: ${r.machine.startDate || "—"})`}>
                  {toFa(ri + 1)}
                </td>
                <td className="col-sticky-mcode">{r.machine.ownerName || r.machine.operatorName || "-"}</td>
                <td className="col-sticky-mtype">
                  <div style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{r.machine.type}</div>
                  {r.machine.operatorName && r.machine.operatorName !== "—" && (
                    <div style={{ fontSize: "9.5px", color: "#475569", fontWeight: 400, overflow: "hidden", textOverflow: "ellipsis" }}>
                      {r.machine.operatorName}
                    </div>
                  )}
                </td>
                {r.cells.map((c, ci) => {
                  const dNum = ci + 1;
                  const unused = dNum > daysInM;
                  const hol = !unused && isHolidayOrFriday(jy, jm, dNum, customHolidays);
                  let ch: React.ReactNode = "-";
                  if (unused) ch = "";
                  else if (c.status === "standby") ch = <span className="mx-badge mx-leave">ا</span>;
                  else if (c.status === "breakdown") ch = <span className="mx-badge mx-abs">خ</span>;
                  else if (c.hours > 0) ch = toFa(c.hours);
                  const canEditCell = !isHr && (!monthLocked || Boolean(allowLockedEdit)) && !unused && Boolean(onEditCell);
                  return (
                    <td
                      key={dNum}
                      className={`col-day ${unused ? "col-day-unused" : hol ? "col-hol" : ""} ${canEditCell ? "clickable-cell" : ""}`}
                      title={canEditCell ? `کلیک برای اصلاح روز ${toFa(dNum)}` : undefined}
                      onClick={canEditCell ? () => onEditCell!(r.machine, dNum, logMap.get(`${r.machine.id}__${dNum}`)) : undefined}
                    >
                      {ch}
                    </td>
                  );
                })}
                <td className="col-stat">{toFa(r.aD)}</td>
                <td className="col-sum">{toFa(r.sH)}</td>
                <td className="col-equiv">{toFaFixed(r.eqDays, 2)}</td>
                {!hideFinancials && (
                  <>
                    <td
                      className={`mx-rate-col ${!isHr && (!monthLocked || Boolean(allowLockedEdit)) && onEditMonthlyMeta ? "clickable-cell" : ""}`}
                      title={!isHr && (!monthLocked || Boolean(allowLockedEdit)) && onEditMonthlyMeta ? "کلیک برای ویرایش نرخ/کسورات مستقل این ماه" : undefined}
                      onClick={!isHr && (!monthLocked || Boolean(allowLockedEdit)) && onEditMonthlyMeta ? () => onEditMonthlyMeta(r.machine, metaMap.get(`${r.machine.id}__${viewMonthKey}`)) : undefined}
                    >
                      {fmtRial(r.unitRate)}
                    </td>
                    <td
                      className={`mx-rate-col ${!isHr && (!monthLocked || Boolean(allowLockedEdit)) && onEditMonthlyMeta ? "clickable-cell" : ""}`}
                      title={!isHr && (!monthLocked || Boolean(allowLockedEdit)) && onEditMonthlyMeta ? "کلیک برای ویرایش کسورات مستقل این ماه" : undefined}
                      onClick={!isHr && (!monthLocked || Boolean(allowLockedEdit)) && onEditMonthlyMeta ? () => onEditMonthlyMeta(r.machine, metaMap.get(`${r.machine.id}__${viewMonthKey}`)) : undefined}
                    >
                      {fmtRial(r.ded)}
                    </td>
                    <td className="mx-pay-col">{fmtRial(r.payable)}</td>
                  </>
                )}
                <td className="col-note">{r.note || ""}</td>
                <td className="no-print" style={{ whiteSpace: "nowrap" }}>
                  <button
                    type="button"
                    className="micro-btn"
                    onClick={() => onOpenMachineReport(r.machine.id)}
                  >
                    فرم تکی
                  </button>{" "}
                  <button
                    type="button"
                    className="micro-btn"
                    onClick={() => onOpenMachineLifetime(r.machine.id)}
                  >
                    پرونده
                  </button>{" "}
                  {!isHr && (
                    <>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ display: "inline-flex", width: "24px", height: "24px" }}
                        title="ویرایش"
                        onClick={() => onEditMachine(r.machine)}
                      >
                        <Edit2 size={12} />
                      </button>
                      {onDeleteMachine && (
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ display: "inline-flex", width: "24px", height: "24px", marginRight: "3px" }}
                          title="حذف (فقط بدون سابقه کارکرد)"
                          onClick={() => onDeleteMachine(r.machine)}
                        >
                          <Trash2 size={12} color="#DC2626" />
                        </button>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="col-sticky-idx"></td>
              <td className="col-sticky-mcode">جمع کل دوره</td>
              <td className="col-sticky-mtype">{toFa(data.rows.length)} دستگاه</td>
              {Array.from({ length: 31 }, (_, i) => {
                const td = i + 1;
                return (
                  <td key={td} className={`col-day ${td > daysInM ? "col-day-unused" : ""}`}>
                    {td <= daysInM && data.dayTotals[td] > 0 ? toFa(data.dayTotals[td]) : ""}
                  </td>
                );
              })}
              <td className="col-stat">{toFa(data.gA)}</td>
              <td className="col-sum">{toFa(data.gH)}</td>
              <td className="col-equiv">{toFaFixed(data.gEq, 2)}</td>
              {!hideFinancials && (
                <>
                  <td className="mx-rate-col">-</td>
                  <td className="mx-rate-col">{fmtRial(data.gDed)}</td>
                  <td className="mx-pay-col">{fmtRial(data.gPay)}</td>
                </>
              )}
              <td className="col-note">{isLight ? "روکش سبک" : "روکش سنگین"}</td>
              <td className="no-print"></td>
            </tr>
          </tfoot>
        </table>
      </div>
      </div>

      <div className="sig-row-3">
        <div className="sig-box-3">{settings?.sigPreparer || "تهیه کننده"}</div>
        <div className="sig-box-3">{settings?.sigReviewer || "تایید کننده"}</div>
        <div className="sig-box-3">{settings?.sigApprover || "تصویب کننده"}</div>
      </div>
    </div>
  );
}
