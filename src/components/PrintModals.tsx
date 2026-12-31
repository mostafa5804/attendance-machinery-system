"use client";

import React, { useEffect, useState } from "react";
import { Download, Folder, Printer, X, ArrowLeftRight } from "lucide-react";
import {
  WEEKDAY_SHORT,
  fmtRial,
  getDaysInJalaliMonth,
  getJalaliWeekday,
  getMachineShifts,
  getMonthTitleFa,
  isHolidayOrFriday,
  pad2,
  parseMonthKey,
  toFa,
  toFaFixed,
  type CustomHolidayLite,
} from "@/lib/jalali";
import { computeMachineryMonthBasis, computeMordadPayrollRow, resolveMachineMonthTerms } from "@/lib/domain";
import { ModalBackdrop } from "./ModalBackdrop";
import type { AttendanceDTO, MachineDTO, MachineLogDTO, MachineMonthlyMetaDTO, MachineRateHistoryDTO, SettingsDTO, UnitDTO, WorkerDTO, WorkerMonthlyPayrollDTO, WorkerRateHistoryDTO } from "@/lib/types";
import { DefaultLogoSvg } from "./LogoSvg";

export function printIsolated() {
  document.body.classList.add("printing-individual");
  setTimeout(() => {
    window.print();
    setTimeout(() => document.body.classList.remove("printing-individual"), 400);
  }, 50);
}

function downloadCsvLocal(name: string, rows: (string | number)[][]) {
  const csvCell = (v: unknown) => {
    const s = String(v == null ? "" : v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = u;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}

function WorkerCardBody({
  worker,
  unitName,
  attendance,
  viewMonthKey,
  settings,
  customHolidays,
  monthLocked,
}: {
  worker: WorkerDTO;
  unitName: string;
  attendance: AttendanceDTO[];
  viewMonthKey: string;
  settings: SettingsDTO;
  customHolidays: CustomHolidayLite[];
  monthLocked?: boolean;
}) {
  const { jy, jm } = parseMonthKey(viewMonthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const sh = settings.standardShiftHours || 10;
  const map = new Map(attendance.filter((a) => a.workerId === worker.id && a.monthKey === viewMonthKey).map((a) => [a.jDay, a]));

  const sl: Record<string, string> = {
    present: "حاضر",
    absent: "غایب",
    leave: "مرخصی",
    mission: "مأموریت",
    settled: "تسویه",
    unlogged: "-",
  };
  let reg = 0, ot = 0, hol = 0, abs = 0, lv = 0, mis = 0;
  const dayRows = [];
  for (let d = 1; d <= daysInM; d++) {
    const c = map.get(d);
    const st = c?.status || "unlogged";
    const hrs = st === "present" || st === "mission" ? Number(c?.totalHours) || 0 : 0;
    const isH = isHolidayOrFriday(jy, jm, d, customHolidays);
    if (hrs > 0) {
      if (isH) hol += hrs;
      else if (hrs > sh) {
        reg += sh;
        ot += hrs - sh;
      } else reg += hrs;
    }
    if (st === "absent") abs++;
    if (st === "leave") lv++;
    if (st === "mission") mis++;
    dayRows.push({ d, isH, st, hrs, note: c?.note || "" });
  }
  const sum = reg + ot + hol;
  const eq = sum / sh;

  return (
    <div className={`indiv-report ${monthLocked ? "" : "draft-watermark"}`}>
      {!monthLocked && <div className="draft-watermark-text">پیش‌نویس — ماه باز</div>}
      <div className="indiv-header">
        <div style={{ display: "flex", alignItems: "center", gap: "9px" }}>
          {settings.logoDataUrl ? (
            <img src={settings.logoDataUrl} alt="لوگو" style={{ width: 46, height: 46, objectFit: "contain" }} />
          ) : (
            <DefaultLogoSvg size={46} />
          )}
          <div>
            <div style={{ fontSize: "13.5px", fontWeight: 700, color: "#0F2942" }}>{settings.projectName}</div>
            <div style={{ fontSize: "10.5px", color: "#334155" }}>{settings.companyName}</div>
          </div>
        </div>
        <div style={{ textAlign: "left", fontSize: "10.5px" }}>
          <div><strong>ماه:</strong> {getMonthTitleFa(viewMonthKey)}</div>
          <div><strong>شیفت:</strong> {toFa(sh)} ساعت</div>
        </div>
      </div>

      <div className="indiv-id-grid">
        <div><strong>نام:</strong> {worker.fullName}</div>
        <div><strong>کد:</strong> {toFa(worker.code)}</div>
        <div><strong>سمت:</strong> {worker.role}</div>
        <div><strong>نوع:</strong> {worker.empType}</div>
        <div><strong>واحد:</strong> {unitName}</div>
        <div><strong>وضعیت:</strong> {worker.status === "inactive" ? "کسرشده" : "فعال"}</div>
      </div>

      <div className="indiv-totals">
        <div className="indiv-tot-box">
          <div className="indiv-tot-label">عادی / اض. / تعطیل</div>
          <div className="indiv-tot-val" style={{ fontSize: "12px" }}>
            {toFa(reg)} / {toFa(ot)} / {toFa(hol)}
          </div>
        </div>
        <div className="indiv-tot-box">
          <div className="indiv-tot-label">جمع کل ساعتی</div>
          <div className="indiv-tot-val">{toFa(sum)} س</div>
        </div>
        <div className="indiv-tot-box">
          <div className="indiv-tot-label">معادل {toFa(sh)} ساعته</div>
          <div className="indiv-tot-val">{toFaFixed(eq, 1)} روز</div>
        </div>
        <div className="indiv-tot-box">
          <div className="indiv-tot-label">غ / م / مأ</div>
          <div className="indiv-tot-val">{toFa(abs)}/{toFa(lv)}/{toFa(mis)}</div>
        </div>
      </div>

      <div className="indiv-table-wrap">
        <table className="indiv-table">
          <thead>
            <tr><th>روز</th><th>وضعیت</th><th>ساعت</th><th>توضیحات</th></tr>
          </thead>
          <tbody>
            {dayRows.map((r) => (
              <tr key={r.d} className={r.isH ? "row-hol" : ""}>
                <td>{toFa(r.d)} ({WEEKDAY_SHORT[getJalaliWeekday(jy, jm, r.d)]})</td>
                <td>{sl[r.st] || "-"}</td>
                <td>{r.hrs > 0 ? toFa(r.hrs) : "-"}</td>
                <td style={{ textAlign: "right" }}>{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="indiv-sigs">
        <div className="sig-box">{settings.sigPreparer || "تهیه کننده"}</div>
        <div className="sig-box">{settings.sigReviewer || "تایید کننده"}</div>
        <div className="sig-box">{settings.sigApprover || "تصویب کننده"}</div>
      </div>
    </div>
  );
}

export function WorkerReportModal({
  worker,
  units,
  attendance,
  viewMonthKey,
  settings,
  customHolidays,
  monthLocked,
  onClose,
}: {
  worker: WorkerDTO;
  units: UnitDTO[];
  attendance: AttendanceDTO[];
  viewMonthKey: string;
  settings: SettingsDTO;
  customHolidays: CustomHolidayLite[];
  monthLocked?: boolean;
  onClose: () => void;
}) {
  const unitName = units.find((u) => u.id === worker.unitId)?.name || "—";
  const handleCsv = () => {
    const { jy, jm } = parseMonthKey(viewMonthKey);
    const daysInM = getDaysInJalaliMonth(jy, jm);
    const map = new Map(attendance.filter((a) => a.workerId === worker.id && a.monthKey === viewMonthKey).map((a) => [a.jDay, a]));
    const rows: (string | number)[][] = [
      ["نام", worker.fullName, "کد", worker.code, "ماه", getMonthTitleFa(viewMonthKey)],
      ["روز", "وضعیت", "ساعت", "توضیحات"],
    ];
    for (let d = 1; d <= daysInM; d++) {
      const c = map.get(d);
      rows.push([d, c?.status || "-", c?.totalHours || 0, c?.note || ""]);
    }
    downloadCsvLocal(`Worker_${worker.code}_${viewMonthKey}.csv`, rows);
  };

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={true}>
      <div className="modal-box modal-wide">
        <div className="modal-head">
          <span className="modal-title">کارت کارکرد تکی نیرو</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <WorkerCardBody
          worker={worker}
          unitName={unitName}
          attendance={attendance}
          viewMonthKey={viewMonthKey}
          settings={settings}
          customHolidays={customHolidays}
          monthLocked={monthLocked}
        />
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={printIsolated}>
            <Printer size={14} /> چاپ / PDF
          </button>
          <button type="button" className="btn-primary" onClick={handleCsv}>
            <Download size={14} /> دانلود CSV تکی
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function BatchPrintModal({
  workers,
  units,
  unitName,
  attendance,
  viewMonthKey,
  settings,
  customHolidays,
  monthLocked,
  onClose,
}: {
  workers: WorkerDTO[];
  units?: UnitDTO[];
  unitName: string;
  attendance: AttendanceDTO[];
  viewMonthKey: string;
  settings: SettingsDTO;
  customHolidays: CustomHolidayLite[];
  monthLocked?: boolean;
  onClose: () => void;
}) {
  const unitMap = new Map((units || []).map((u) => [u.id, u.name]));
  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={true}>
      <div className="modal-box modal-wide">
        <div className="modal-head">
          <span className="modal-title">چاپ دسته‌ای کارت کارکرد ({toFa(workers.length)} نفر)</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div>
          {workers.map((w) => (
            <div key={w.id} className="batch-page">
              <WorkerCardBody
                worker={w}
                unitName={unitMap.get(w.unitId) || unitName}
                attendance={attendance}
                viewMonthKey={viewMonthKey}
                settings={settings}
                customHolidays={customHolidays}
                monthLocked={monthLocked}
              />
            </div>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={printIsolated}>
            <Printer size={14} /> چاپ همه صفحات
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function MachineReportModal({
  machine,
  machineLogs,
  machineMonthlyMeta,
  machineRateHistory,
  viewMonthKey,
  settings,
  customHolidays,
  monthLocked,
  hideFinancials,
  onClose,
}: {
  machine: MachineDTO;
  machineLogs: MachineLogDTO[];
  machineMonthlyMeta?: MachineMonthlyMetaDTO[];
  machineRateHistory?: MachineRateHistoryDTO[];
  viewMonthKey: string;
  settings: SettingsDTO;
  customHolidays: CustomHolidayLite[];
  monthLocked?: boolean;
  hideFinancials?: boolean;
  onClose: () => void;
}) {
  const isLight = machine.category === "LIGHT";
  const basis = isLight ? 12 : 9;
  const { jy, jm } = parseMonthKey(viewMonthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const basisInfo = computeMachineryMonthBasis({
    monthKey: viewMonthKey,
    category: machine.category,
    unitRate: 0,
    machineryMonthBasis: settings.machineryMonthBasis,
  });
  const ymFa = `${toFa(jy)}/${toFa(pad2(jm))}`;
  const map = new Map(machineLogs.filter((l) => l.machineId === machine.id && l.monthKey === viewMonthKey).map((l) => [l.jDay, l]));

  let sH = 0;
  const dayRows: {
    d: number;
    hol: boolean;
    sh: ReturnType<typeof getMachineShifts>;
    hrs: number;
    noWork: boolean;
    unavailable: boolean;
    repair: boolean;
    weather: boolean;
    note: string;
  }[] = [];
  for (let d = 1; d <= daysInM; d++) {
    const c = map.get(d);
    const hrs = c?.status === "active" ? Number(c.hours) || 0 : 0;
    const sh = getMachineShifts(machine.category as "LIGHT" | "HEAVY", hrs);
    const hol = isHolidayOrFriday(jy, jm, d, customHolidays);
    sH += hrs;
    dayRows.push({
      d,
      hol,
      sh,
      hrs,
      noWork: Boolean(c?.stopNoWork),
      unavailable: Boolean(c?.stopUnavailable),
      repair: Boolean(c?.stopRepair),
      weather: Boolean(c?.stopWeather),
      note: c?.note || "",
    });
  }
  const eqDays = Math.round((sH / basis) * 100) / 100;
  const metaMap = new Map((machineMonthlyMeta || []).map((mm) => [`${mm.machineId}__${mm.monthKey}`, mm]));
  const terms = resolveMachineMonthTerms(machine, metaMap, viewMonthKey, machineRateHistory);
  const unitRate = terms.unitRate;
  const ded = terms.deduction;
  const payable = isLight ? Math.round(eqDays * unitRate - ded) : Math.round(sH * unitRate - ded);
  const monthlyRateInfo = computeMachineryMonthBasis({
    monthKey: viewMonthKey,
    category: machine.category,
    unitRate,
    machineryMonthBasis: settings.machineryMonthBasis,
  });
  const formTitle = isLight ? "گزارش کارکرد ماشین‌آلات سبک" : "گزارش کارکرد ماشین‌آلات سنگین";

  const handleCsv = () => {
    const rows: (string | number)[][] = [
      [formTitle, settings.projectName, "دوره", getMonthTitleFa(viewMonthKey)],
      ["نام مالک", machine.ownerName || machine.operatorName || "", "نوع دستگاه", machine.type, "کد", machine.code],
      ["ایام", "شروع شیفت ۱", "خاتمه شیفت ۱", "شروع شیفت ۲", "خاتمه شیفت ۲", "جمع", "نبود کار", "نبود دستگاه", "تعمیرات", "شرایط جوی", "توضیحات"],
    ];
    for (const r of dayRows) {
      rows.push([
        `${jy}/${pad2(jm)}/${pad2(r.d)}`,
        r.sh.s1Start, r.sh.s1End, r.sh.s2Start, r.sh.s2End, r.hrs,
        r.noWork ? "✓" : "", r.unavailable ? "✓" : "", r.repair ? "✓" : "", r.weather ? "✓" : "", r.note,
      ]);
    }
    rows.push([]);
    if (hideFinancials) {
      rows.push(["جمع کل ساعت", sH, isLight ? "معادل روز ۱۲ ساعته" : "معادل روز ۹ ساعته", eqDays]);
    } else {
      rows.push(["جمع کل ساعت", sH, isLight ? "معادل روز ۱۲ ساعته" : "معادل روز ۹ ساعته", eqDays, "مبلغ قابل پرداخت (ریال)", payable]);
    }
    downloadCsvLocal(`${machine.category}_${machine.code}_${viewMonthKey}.csv`, rows);
  };

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={true}>
      <div className="modal-box modal-wide">
        <div className="modal-head">
          <span className="modal-title">{formTitle}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className={`indiv-report ${monthLocked ? "" : "draft-watermark"}`}>
          {!monthLocked && <div className="draft-watermark-text">پیش‌نویس — ماه باز</div>}
          <div className="indiv-header">
            <div style={{ display: "flex", alignItems: "center", gap: "9px" }}>
              {settings.logoDataUrl ? (
                <img src={settings.logoDataUrl} alt="لوگو" style={{ width: 44, height: 44, objectFit: "contain" }} />
              ) : (
                <DefaultLogoSvg size={44} />
              )}
              <div>
                <div style={{ fontSize: "13.5px", fontWeight: 700, color: "#0F2942" }}>{formTitle}</div>
                <div style={{ fontSize: "11px", color: "#334155" }}>{settings.companyName} • {settings.projectName}</div>
              </div>
            </div>
            <div style={{ textAlign: "left", fontSize: "10.5px" }}>
              <strong>دوره:</strong> {getMonthTitleFa(viewMonthKey)}
            </div>
          </div>

          <div className="indiv-id-grid">
            <div><strong>نام مالک:</strong> {machine.ownerName || machine.operatorName || "-"}</div>
            <div><strong>تاریخ کارکرد:</strong> {ymFa}/۰۱ الی {ymFa}/{toFa(daysInM)}</div>
            <div><strong>نوع دستگاه:</strong> {machine.type} ({machine.code})</div>
            <div><strong>مالکیت:</strong> {machine.ownershipType === "RENTED" ? "استیجاری" : "شرکتی"}</div>
            <div><strong>مبنای ماه:</strong> {basisInfo.basisLabel}</div>
            {!hideFinancials && (
              <>
                <div><strong>{isLight ? "نرخ روزانه:" : "نرخ ساعتی:"}</strong> {fmtRial(unitRate)} ریال</div>
                <div><strong>نرخ ماهانه ({toFa(monthlyRateInfo.monthBasisDays)} روز):</strong> {fmtRial(monthlyRateInfo.monthlyFullRate)} ریال</div>
              </>
            )}
          </div>

          <div className="indiv-table-wrap">
            <table className="indiv-table indiv-table-official">
              <thead>
                <tr>
                  <th rowSpan={2}>ایام</th>
                  <th colSpan={2}>شیفت یکم</th>
                  <th colSpan={2}>شیفت دوم</th>
                  <th rowSpan={2}>جمع</th>
                  <th colSpan={4}>ساعات توقف</th>
                  <th rowSpan={2}>توضیحات</th>
                </tr>
                <tr>
                  <th>شروع</th><th>خاتمه</th><th>شروع</th><th>خاتمه</th>
                  <th>نبود کار</th><th>نبود دستگاه</th><th>تعمیرات</th><th>شرایط جوی</th>
                </tr>
              </thead>
              <tbody>
                {dayRows.map((r) => (
                  <tr key={r.d} className={r.hol ? "row-hol" : ""}>
                    <td>{ymFa}/{toFa(pad2(r.d))}</td>
                    <td>{r.sh.s1Start || "-"}</td>
                    <td>{r.sh.s1End || "-"}</td>
                    <td>{r.sh.s2Start || "-"}</td>
                    <td>{r.sh.s2End || "-"}</td>
                    <td><strong>{r.sh.totalText}</strong></td>
                    <td className="chk">{r.noWork ? "✓" : ""}</td>
                    <td className="chk">{r.unavailable ? "✓" : ""}</td>
                    <td className="chk">{r.repair ? "✓" : ""}</td>
                    <td className="chk">{r.weather ? "✓" : ""}</td>
                    <td style={{ textAlign: "right" }}>{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="indiv-form-note">
            {isLight ? (
              <>کارکرد این دوره خودرو <strong>{toFaFixed(eqDays, 2)} روز</strong> (مبنای ۱۲ ساعته — معادل {toFa(sH)} ساعت) می‌باشد.</>
            ) : (
              <>کارکرد این دوره خودرو <strong>{toFa(sH)} ساعت</strong> (معادل {toFaFixed(eqDays, 2)} روز ۹ ساعته) می‌باشد.</>
            )}
            {!hideFinancials && (
              <>
                &nbsp;|&nbsp; مبلغ قابل پرداخت: <strong>{fmtRial(payable)} ریال</strong>
                {ded > 0 ? ` (پس از کسر ${fmtRial(ded)} ریال)` : ""}
              </>
            )}
          </div>

          <div className="indiv-sigs-4">
            <div className="sig-box">امضاء موجر</div>
            <div className="sig-box">{isLight ? "امضاء مسئول ماشین‌آلات" : "امضاء سرپرست اجرا"}</div>
            <div className="sig-box">{isLight ? "امضاء سرپرست مربوطه" : "امضاء مسئول ماشین‌آلات"}</div>
            <div className="sig-box">تأییدکننده: رئیس کارگاه</div>
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={printIsolated}>
            <Printer size={14} /> چاپ / ذخیره PDF
          </button>
          <button type="button" className="btn-primary" onClick={handleCsv}>
            <Download size={14} /> دانلود CSV فرم تکی
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function WorkerLifetimeModal({ workerId, onClose }: { workerId: string; onClose: () => void }) {
  const [data, setData] = useState<{
    worker: WorkerDTO & { unit?: { name: string } };
    hideFinancials?: boolean;
    rows: { mk: string; title: string; reg: number; ot: number; hol: number; sum: number; eq: number; pres: number; abs: number; leave: number; mis: number; grossPay?: number; totalDeductions?: number; netPay?: number }[];
    grand: { reg: number; ot: number; hol: number; sum: number; eq: number; pres: number; abs: number; leave: number; mis: number; grossPay?: number; totalDeductions?: number; netPay?: number };
    timeline: { from: string; to: string; unitName: string; note: string; kind: string }[];
  } | null>(null);
  const [errMsg, setErrMsg] = useState<string>("");

  useEffect(() => {
    setErrMsg("");
    fetch(`/api/workers/${encodeURIComponent(workerId)}/lifetime`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          setErrMsg(d.error || "دسترسی به تاریخچه این نیرو مجاز نیست.");
          return;
        }
        if (d.worker) setData(d);
      })
      .catch(() => setErrMsg("خطا در دریافت اطلاعات."));
  }, [workerId]);

  const showGross = !data?.hideFinancials && data?.grand.grossPay !== undefined;

  const handleCsv = () => {
    if (!data) return;
    const header: (string | number)[] = ["ماه/سال", "عادی", "اضافه‌کاری", "تعطیل‌کاری", "جمع کل", "معادل ۱۰س", "حضور", "غیبت", "مرخصی", "مأموریت"];
    if (showGross) header.push("ناخالص دریافتی (ریال)", "جمع کسورات (ریال)", "خالص دریافتی (ریال)");
    const rows: (string | number)[][] = [header];
    data.rows.forEach((r) => {
      const line: (string | number)[] = [r.title, r.reg, r.ot, r.hol, r.sum, Number(r.eq.toFixed(1)), r.pres, r.abs, r.leave, r.mis];
      if (showGross) line.push(r.grossPay || 0, r.totalDeductions || 0, r.netPay || 0);
      rows.push(line);
    });
    const foot: (string | number)[] = ["جمع کل", data.grand.reg, data.grand.ot, data.grand.hol, data.grand.sum, Number(data.grand.eq.toFixed(1)), data.grand.pres, data.grand.abs, data.grand.leave, data.grand.mis];
    if (showGross) foot.push(data.grand.grossPay || 0, data.grand.totalDeductions || 0, data.grand.netPay || 0);
    rows.push(foot);
    downloadCsvLocal(`worker_lifetime_${data.worker.code}.csv`, rows);
  };

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={true}>
      <div className="modal-box modal-wide">
        <div className="modal-head">
          <span className="modal-title">
            <Folder size={16} />{" "}
            {data?.hideFinancials ? "تاریخچه کارکرد تمام ماه‌ها (بدون ارقام مالی)" : "پرونده کامل نیرو"}
            {data ? ` — ${data.worker.fullName}` : ""}
          </span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        {errMsg ? (
          <div style={{ padding: "22px", textAlign: "center", color: "var(--absent)", fontWeight: 700, fontSize: "13px" }}>
            {errMsg}
          </div>
        ) : !data ? (
          <div style={{ padding: "18px", textAlign: "center" }}>در حال بارگذاری...</div>
        ) : (
          <div>
            <div className="indiv-meta-grid">
              <div><strong>نام و نام خانوادگی:</strong> {data.worker.fullName}</div>
              <div><strong>کد پرسنلی:</strong> {toFa(data.worker.code)}</div>
              <div><strong>نوع:</strong> {data.worker.empType}</div>
              <div><strong>سمت:</strong> {data.worker.role}</div>
              <div><strong>واحد فعلی:</strong> {data.worker.unit?.name || "—"}</div>
              <div><strong>وضعیت:</strong> {data.worker.status === "inactive" ? "کسرشده" : "فعال"}</div>
            </div>

            <div className="section-title" style={{ margin: "12px 0 6px" }}>کارنامه ماه‌به‌ماه (از استخدام تا امروز)</div>
            <div className="table-wrap">
              <table className="indiv-table">
                <thead>
                  <tr>
                    <th>ماه / سال</th><th>عادی (س)</th><th>اضافه‌کاری</th><th>تعطیل‌کاری</th>
                    <th>جمع کل ساعتی</th><th>معادل ۱۰س</th><th>حضور/غیبت/مرخصی/مأموریت</th>
                    {showGross && (
                      <>
                        <th>ناخالص (ریال)</th>
                        <th>کسورات (ریال)</th>
                        <th>خالص دریافتی (ریال)</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.mk}>
                      <td><strong>{r.title}</strong></td>
                      <td>{toFa(r.reg)}</td><td>{toFa(r.ot)}</td>
                      <td style={{ color: "var(--holiday-text)" }}>{toFa(r.hol)}</td>
                      <td><strong>{toFa(r.sum)}</strong></td><td>{toFaFixed(r.eq, 1)}</td>
                      <td>{toFa(r.pres)} / {toFa(r.abs)} / {toFa(r.leave)} / {toFa(r.mis)}</td>
                      {showGross && (
                        <>
                          <td dir="ltr">{r.grossPay != null ? fmtRial(r.grossPay) : "—"}</td>
                          <td dir="ltr" style={{ color: "var(--absent)" }}>{r.totalDeductions != null ? fmtRial(r.totalDeductions) : "—"}</td>
                          <td dir="ltr" style={{ fontWeight: 700, color: "var(--present)" }}>
                            {r.netPay != null ? fmtRial(r.netPay) : "—"}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background: "var(--navy-soft)", fontWeight: 700 }}>
                    <td>جمع کل دوره</td>
                    <td>{toFa(data.grand.reg)}</td><td>{toFa(data.grand.ot)}</td><td>{toFa(data.grand.hol)}</td>
                    <td>{toFa(data.grand.sum)}</td><td>{toFaFixed(data.grand.eq, 1)}</td>
                    <td>{toFa(data.grand.pres)} / {toFa(data.grand.abs)} / {toFa(data.grand.leave)} / {toFa(data.grand.mis)}</td>
                    {showGross && (
                      <>
                        <td dir="ltr">{fmtRial(data.grand.grossPay || 0)}</td>
                        <td dir="ltr" style={{ color: "var(--absent)" }}>{fmtRial(data.grand.totalDeductions || 0)}</td>
                        <td dir="ltr" style={{ fontWeight: 700, color: "var(--present)" }}>
                          {fmtRial(data.grand.netPay || 0)}
                        </td>
                      </>
                    )}
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="section-title" style={{ margin: "14px 0 6px" }}>
              <ArrowLeftRight size={14} /> تاریخچه حضور در واحدها (تایم‌لاین چندواحد‌ای)
            </div>
            <div className="timeline-list">
              {data.timeline.length ? (
                data.timeline.map((t, i) => (
                  <div key={i} className={`timeline-item ${t.kind === "guest" ? "is-guest" : t.kind === "current" ? "is-current" : ""}`}>
                    <div><strong>{t.unitName}</strong></div>
                    <div className="wcard-sub">از {t.from} تا {t.to}{t.note ? ` — ${t.note}` : ""}</div>
                  </div>
                ))
              ) : (
                <div className="wcard-sub">سابقه‌ای ثبت نشده است.</div>
              )}
            </div>
          </div>
        )}
        <div className="modal-foot no-print">
          <button type="button" className="btn-secondary" onClick={handleCsv}><Download size={14} /> خروجی CSV</button>
          <button type="button" className="btn-amber" onClick={printIsolated}><Printer size={14} /> چاپ / PDF</button>
          <button type="button" className="btn-primary" onClick={onClose}>بستن</button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function MachineLifetimeModal({ machineId, onClose }: { machineId: string; onClose: () => void }) {
  const [data, setData] = useState<{
    machine: MachineDTO;
    basis: number;
    isLight: boolean;
    rows: { mk: string; title: string; hrs: number; eq: number; active: number; stops: number; ded: number; pay: number }[];
    grand: { hrs: number; eq: number; active: number; stops: number; ded: number; pay: number };
  } | null>(null);

  useEffect(() => {
    fetch(`/api/machines/${encodeURIComponent(machineId)}/lifetime`)
      .then((r) => r.json())
      .then((d) => { if (d.machine) setData(d); });
  }, [machineId]);

  const handleCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [["ماه/سال", "جمع ساعات", "معادل روز", "روز فعال", "روز توقف", "کسورات (ریال)", "مبلغ کل (ریال)"]];
    data.rows.forEach((r) => rows.push([r.title, r.hrs, Number(r.eq.toFixed(2)), r.active, r.stops, r.ded, r.pay]));
    rows.push(["جمع کل", data.grand.hrs, Number(data.grand.eq.toFixed(2)), data.grand.active, data.grand.stops, data.grand.ded, data.grand.pay]);
    downloadCsvLocal(`machine_lifetime_${data.machine.code}.csv`, rows);
  };

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={true}>
      <div className="modal-box modal-wide">
        <div className="modal-head">
          <span className="modal-title"><Folder size={16} /> پرونده کامل دستگاه {data ? `— ${data.machine.type} (${data.machine.code})` : ""}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        {!data ? (
          <div style={{ padding: "18px", textAlign: "center" }}>در حال بارگذاری پرونده...</div>
        ) : (
          <div>
            <div className="indiv-meta-grid">
              <div><strong>کد دستگاه:</strong> {data.machine.code}</div>
              <div><strong>نوع ماشین‌آلات:</strong> {data.machine.type}</div>
              <div><strong>مالکیت:</strong> {data.machine.ownershipType === "RENTED" ? "استیجاری" : "شرکتی"}</div>
              <div><strong>دسته:</strong> {data.isLight ? "سبک (مبنا ۱۲ ساعته / روزانه)" : "سنگین (مبنا ۹ ساعته / ساعتی)"}</div>
              <div><strong>مالک / موجر:</strong> {data.machine.ownerName || "—"}</div>
              <div><strong>نرخ واحد:</strong> {fmtRial(data.machine.unitRate)} ریال {data.isLight ? "در روز" : "در ساعت"}</div>
            </div>

            <div className="table-wrap" style={{ marginTop: "10px" }}>
              <table className="indiv-table">
                <thead>
                  <tr>
                    <th>ماه / سال</th><th>جمع ساعات</th><th>معادل روز ({toFa(data.basis)}س)</th>
                    <th>روز فعال</th><th>روز توقف</th><th>کسورات (ریال)</th><th>مبلغ کل (ریال)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.mk}>
                      <td><strong>{r.title}</strong></td>
                      <td>{toFa(r.hrs)}</td><td>{toFaFixed(r.eq, 2)}</td>
                      <td>{toFa(r.active)}</td><td>{toFa(r.stops)}</td>
                      <td>{fmtRial(r.ded)}</td><td><strong>{fmtRial(r.pay)}</strong></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background: "var(--navy-soft)", fontWeight: 700 }}>
                    <td>جمع کل قرارداد</td>
                    <td>{toFa(data.grand.hrs)}</td><td>{toFaFixed(data.grand.eq, 2)}</td>
                    <td>{toFa(data.grand.active)}</td><td>{toFa(data.grand.stops)}</td>
                    <td>{fmtRial(data.grand.ded)}</td><td>{fmtRial(data.grand.pay)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
        <div className="modal-foot no-print">
          <button type="button" className="btn-secondary" onClick={handleCsv}><Download size={14} /> خروجی CSV</button>
          <button type="button" className="btn-amber" onClick={printIsolated}><Printer size={14} /> چاپ / PDF</button>
          <button type="button" className="btn-primary" onClick={onClose}>بستن</button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function WorkerPayslipModal({
  worker,
  unitName,
  attendance,
  monthlyAdj,
  rateHistory,
  viewMonthKey,
  settings,
  customHolidays,
  monthLocked,
  onClose,
}: {
  worker: WorkerDTO;
  unitName: string;
  attendance: AttendanceDTO[];
  monthlyAdj: WorkerMonthlyPayrollDTO | null;
  rateHistory?: WorkerRateHistoryDTO[];
  viewMonthKey: string;
  settings: SettingsDTO;
  customHolidays: CustomHolidayLite[];
  monthLocked?: boolean;
  onClose: () => void;
}) {
  const { jy, jm } = parseMonthKey(viewMonthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const recs = attendance.filter((a) => a.workerId === worker.id && a.monthKey === viewMonthKey);
  const row = computeMordadPayrollRow({
    worker,
    recordsForMonth: recs,
    monthKey: viewMonthKey,
    daysInMonth: daysInM,
    settings,
    customHolidays,
    monthlyAdj,
    rateHistory,
  });

  const deductionLines: { label: string; amount: number }[] = [
    { label: "بیمه (تأمین اجتماعی)", amount: row.insuranceDeduction },
    { label: "بیمه تکمیلی", amount: row.supplementaryInsurance },
    { label: "مساعده", amount: row.advanceDeduction },
    { label: "کسورات متفرقه", amount: row.miscDeduction },
    ...row.customDeductionItems.map((it) => ({ label: it.title || "سایر کسورات", amount: it.amount })),
  ].filter((l) => l.amount > 0);

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={true}>
      <div className="modal-box" style={{ maxWidth: "720px" }}>
        <div className="modal-head no-print">
          <span className="modal-title">فیش حقوقی — {worker.fullName} ({getMonthTitleFa(viewMonthKey)})</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className={`indiv-report ${monthLocked ? "" : "draft-watermark"}`}>
          {!monthLocked && <div className="draft-watermark-text">پیش‌نویس — ماه باز</div>}
          <div className="indiv-header">
            <div style={{ display: "flex", alignItems: "center", gap: "9px" }}>
              {settings.logoDataUrl ? (
                <img src={settings.logoDataUrl} alt="لوگو" style={{ width: 42, height: 42, objectFit: "contain" }} />
              ) : (
                <DefaultLogoSvg size={42} />
              )}
              <div>
                <div style={{ fontSize: "13px", fontWeight: 700, color: "#0F2942" }}>فیش حقوقی پرسنل — {settings.companyName}</div>
                <div style={{ fontSize: "10.5px", color: "#334155" }}>{settings.projectName}</div>
              </div>
            </div>
            <div style={{ textAlign: "left", fontSize: "10.5px" }}>
              <div><strong>دوره:</strong> {getMonthTitleFa(viewMonthKey)}</div>
            </div>
          </div>

          <div className="indiv-id-grid">
            <div><strong>نام و نام خانوادگی:</strong> {worker.fullName}</div>
            <div><strong>کد پرسنلی:</strong> {toFa(worker.code)}</div>
            <div><strong>سمت:</strong> {worker.role}</div>
            <div><strong>واحد:</strong> {unitName}</div>
            <div><strong>کد ملی:</strong> <span dir="ltr">{worker.nationalId || "—"}</span></div>
            <div><strong>بانک / شبا:</strong> <span dir="ltr">{worker.bankName ? `${worker.bankName} ` : ""}{worker.iban || "—"}</span></div>
          </div>

          <div className="indiv-totals" style={{ marginTop: "8px" }}>
            <div className="indiv-tot-box">
              <div className="indiv-tot-label">حضور / مرخصی / غیبت</div>
              <div className="indiv-tot-val" style={{ fontSize: "12px" }}>{toFa(row.presentDays)} / {toFa(row.workshopLeaveDays)} / {toFa(row.absentDays)}</div>
            </div>
            <div className="indiv-tot-box">
              <div className="indiv-tot-label">اضافه‌کاری</div>
              <div className="indiv-tot-val" style={{ fontSize: "12px" }}>{toFa(row.overtimeHours)} ساعت</div>
            </div>
            <div className="indiv-tot-box">
              <div className="indiv-tot-label">مبلغ پایه ۲۴ روز</div>
              <div className="indiv-tot-val" dir="ltr" style={{ fontSize: "11.5px" }}>{fmtRial(row.baseSalary24Days)}</div>
            </div>
            <div className="indiv-tot-box">
              <div className="indiv-tot-label">وضعیت</div>
              <div className="indiv-tot-val" style={{ fontSize: "12px" }}>{worker.status === "inactive" ? "تسویه" : "فعال"}</div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginTop: "10px" }}>
            <div className="indiv-table-wrap">
              <table className="indiv-table">
                <thead>
                  <tr><th colSpan={2} style={{ background: "#ecfdf5", color: "#065f46" }}>مزایا و پرداختی‌ها (ریال)</th></tr>
                </thead>
                <tbody>
                  <tr><td style={{ textAlign: "right" }}>حقوق کارکرد</td><td dir="ltr">{fmtRial(row.basePay)}</td></tr>
                  <tr><td style={{ textAlign: "right" }}>اضافه‌کاری</td><td dir="ltr">{fmtRial(row.otPay)}</td></tr>
                  <tr><td style={{ textAlign: "right" }}>پاداش / سایر مزایا</td><td dir="ltr">{fmtRial(row.bonus)}</td></tr>
                  <tr style={{ fontWeight: 700, background: "#f0fdf4" }}>
                    <td style={{ textAlign: "right" }}>جمع ناخالص دریافتی</td>
                    <td dir="ltr">{fmtRial(row.grossPay)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="indiv-table-wrap">
              <table className="indiv-table">
                <thead>
                  <tr><th colSpan={2} style={{ background: "#fef2f2", color: "#991b1b" }}>کسورات ماهانه (ریال)</th></tr>
                </thead>
                <tbody>
                  {deductionLines.length === 0 ? (
                    <tr><td colSpan={2} style={{ color: "var(--text-sec)" }}>بدون کسورات ثبت‌شده</td></tr>
                  ) : (
                    deductionLines.map((dl, idx) => (
                      <tr key={idx}>
                        <td style={{ textAlign: "right" }}>{dl.label}</td>
                        <td dir="ltr" style={{ color: "#991b1b" }}>{fmtRial(dl.amount)}</td>
                      </tr>
                    ))
                  )}
                  <tr style={{ fontWeight: 700, background: "#fef2f2" }}>
                    <td style={{ textAlign: "right" }}>جمع کل کسورات</td>
                    <td dir="ltr" style={{ color: "#991b1b" }}>{fmtRial(row.totalDeductions)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ marginTop: "10px", padding: "10px 14px", borderRadius: "10px", background: "#0a1628", color: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: 800 }}>
            <span>خالص قابل پرداخت (ریال):</span>
            <span dir="ltr" style={{ fontSize: "16px", color: "#fcd34d" }}>{fmtRial(row.netPay)} ریال</span>
          </div>

          {row.note && (
            <div style={{ marginTop: "8px", fontSize: "11px", color: "#334155" }}>
              <strong>توضیحات:</strong> {row.note}
            </div>
          )}

          <div className="indiv-sigs" style={{ marginTop: "12px" }}>
            <div className="sig-box">{settings.sigPreparer || "تهیه کننده"}</div>
            <div className="sig-box">{settings.sigReviewer || "تایید کننده"}</div>
            <div className="sig-box">امضاء پرسنل</div>
          </div>
        </div>

        <div className="modal-actions no-print">
          <button type="button" className="btn-secondary" onClick={onClose}>بستن</button>
          <button type="button" className="btn-primary" onClick={printIsolated}>
            <Printer size={14} /> چاپ / PDF فیش حقوقی
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
