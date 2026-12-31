"use client";

import React, { useState } from "react";
import { AlertTriangle, ClipboardCheck, Copy, KeyRound, Lock, Plus, Search, Trash2, Truck, UserPlus, Users, Wallet, X } from "lucide-react";
import { computeMordadPayrollRow, computePreCloseChecks, parseCustomDeductionItems, parseWorkerCategories } from "@/lib/domain";
import { fmtRial, getDaysInJalaliMonth, getMonthTitleFa, parseMonthKey, toFa, todayJalaliStr, type CustomHolidayLite } from "@/lib/jalali";
import { ModalBackdrop } from "./ModalBackdrop";
import { JalaliDatePicker } from "./JalaliDatePicker";
import { MonthlyCommentsReviewPanel } from "./AttendanceCommentsModal";
import type { AttendanceDTO, BootstrapResponse, CrewBundleDTO, DeductionCustomItem, MachineDTO, MachineLogDTO, MachineMonthlyMetaDTO, SettingsDTO, UnitDTO, UserLiteDTO, WorkerDTO, WorkerMonthlyPayrollDTO, WorkerRateHistoryDTO } from "@/lib/types";

export function PreCloseChecklistModal({
  data,
  onClose,
  onLocked,
  onJump,
  onToast,
}: {
  data: BootstrapResponse;
  onClose: () => void;
  onLocked: () => Promise<void>;
  onJump?: (tab: string) => void;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
}) {
  const mk = data.viewMonthKey;
  const openAlertsCount = data.alerts.filter((a) => a.alertStatus !== "done").length;
  const pendingTransfersCount = data.transfers.filter((t) => t.status === "pending_counterpart" || t.status === "pending_manager").length;
  const checks = computePreCloseChecks({
    monthKey: mk,
    activeMonthKey: data.settings.activeMonthKey,
    currentMonthDay: data.currentMonthDay,
    units: data.units,
    workers: data.workers,
    machines: data.machines,
    attendance: data.attendance,
    machineLogs: data.machineLogs,
    openAlertsCount,
    pendingTransfersCount,
  });
  const allOk = checks.every((c) => c.ok);
  const locked = Boolean(data.monthStates.find((m) => m.monthKey === mk)?.isLocked);
  const [busy, setBusy] = useState(false);

  async function confirmLock() {
    setBusy(true);
    try {
      const res = await fetch(`/api/months/${encodeURIComponent(mk)}/lock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locked: true,
          reason: allOk ? "تکمیل چک‌لیست ۵گانه و قفل نهایی" : "قفل نهایی با تأیید مدیر علی‌رغم هشدارهای باز",
        }),
      });
      if (res.ok) {
        onToast(`ماه ${getMonthTitleFa(mk)} قفل نهایی شد.`, "ok");
        await onLocked();
        onClose();
      } else {
        onToast("خطا در قفل نهایی ماه", "warn");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box modal-wide">
        <div className="modal-head">
          <span className="modal-title"><ClipboardCheck size={16} /> چک‌لیست بستن ماه — {getMonthTitleFa(mk)}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div>
          <p className="wcard-sub" style={{ marginBottom: "10px" }}>پیش از قفل نهایی، وضعیت ۵ کنترل کلیدی زیر را بررسی کنید.</p>
          {checks.map((c, i) => (
            <div key={i} className={`checklist-row ${c.ok ? "ok" : "warn"}`}>
              <div>
                <strong>{c.ok ? "✓ " : "⚠ "}{c.title}</strong>
                <div className="wcard-sub">{c.detail}</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span className={`badge ${c.ok ? "ok" : "warn"}`}>{c.ok ? "تأیید" : "نیازمند بررسی"}</span>
                {!c.ok && onJump && (
                  <button
                    type="button"
                    className="micro-btn"
                    onClick={() => {
                      onJump(c.jump);
                      onClose();
                    }}
                  >
                    بررسی ←
                  </button>
                )}
              </div>
            </div>
          ))}
          {locked && <div className="badge err" style={{ marginTop: "6px" }}>این ماه در حال حاضر قفل است.</div>}
          {(data.attendanceComments || []).length > 0 && (
            <div style={{ marginTop: "8px" }}>
              <MonthlyCommentsReviewPanel
                comments={data.attendanceComments || []}
                workers={data.allWorkersLite}
                monthKey={mk}
                canApplyToAttendance={data.user.role === "MANAGER" || data.user.role === "SITE_SUPERVISOR"}
                onRefresh={onLocked}
                onToast={onToast}
              />
            </div>
          )}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn-secondary" onClick={onClose}>بستن</button>
          {!locked && (
            <button type="button" className={allOk ? "btn-primary" : "btn-amber"} disabled={busy} onClick={confirmLock}>
              <Lock size={14} /> {allOk ? "تأیید و قفل نهایی ماه" : "قفل نهایی با وجود هشدار"}
            </button>
          )}
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function WorkerFormModal({
  worker,
  units,
  users,
  workerCategoriesJson,
  onClose,
  onSaved,
  onToast,
}: {
  worker: WorkerDTO | null;
  units: UnitDTO[];
  users?: UserLiteDTO[];
  workerCategoriesJson?: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const dynamicCategories = React.useMemo(() => parseWorkerCategories(workerCategoriesJson), [workerCategoriesJson]);
  const linkedUser = worker
    ? (users || []).find((u) => u.workerId === worker.id) || null
    : null;
  const [firstName, setFirstName] = useState(worker?.firstName || "");
  const [lastName, setLastName] = useState(worker?.lastName || "");
  const [code, setCode] = useState(worker?.code || "");
  const [role, setRole] = useState(worker?.role || "");
  const [empType, setEmpType] = useState(worker?.empType || "پرسنل");
  const [phone, setPhone] = useState(worker?.phone || "");
  const [unitId, setUnitId] = useState(worker?.unitId || units[0]?.id || "u_exec");
  const [nationalId, setNationalId] = useState(worker?.nationalId || "");
  const [birthDate, setBirthDate] = useState(worker?.birthDate || "");
  const [bankName, setBankName] = useState(worker?.bankName || "");
  const [iban, setIban] = useState(worker?.iban || "");
  const [baseSalary24Days, setBaseSalary24Days] = useState(worker?.baseSalary24Days != null ? String(worker.baseSalary24Days) : "");
  const [startDate, setStartDate] = useState(worker?.startDate || "");
  const [sysRole, setSysRole] = useState<"" | "SUPERVISOR" | "SITE_SUPERVISOR" | "ADMIN_HR" | "PANTRY" | "MANAGER">(
    (linkedUser?.role as "" | "SUPERVISOR" | "SITE_SUPERVISOR" | "ADMIN_HR" | "PANTRY" | "MANAGER") || ""
  );
  const [sysUsername, setSysUsername] = useState(linkedUser?.username || (worker ? `u_${worker.code}` : ""));
  const [sysPassword, setSysPassword] = useState("");
  const [sysHasHr, setSysHasHr] = useState(Boolean(linkedUser?.hasHrAccess));
  const [sysHasPantry, setSysHasPantry] = useState(Boolean(linkedUser?.hasPantryAccess));
  const [busy, setBusy] = useState(false);
  const [rateRows, setRateRows] = useState<{ id: string; effectiveFromDate: string; baseSalary24Days: number; reason: string }[]>([]);
  const [newEffDate, setNewEffDate] = useState("1406/01/01");
  const [newEffAmount, setNewEffAmount] = useState("");
  const [newEffReason, setNewEffReason] = useState("افزایش حقوق سال جدید");
  const [rateBusy, setRateBusy] = useState(false);

  React.useEffect(() => {
    if (worker) return;
    let active = true;
    fetch(`/api/codes/next?kind=worker&empType=${encodeURIComponent(empType)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.nextCode) setCode(d.nextCode);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [worker, empType]);

  React.useEffect(() => {
    if (!worker) return;
    fetch(`/api/rates?kind=worker&itemId=${encodeURIComponent(worker.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.rows) setRateRows(d.rows);
      })
      .catch(() => null);
  }, [worker]);

  async function addEffectiveRate() {
    if (!worker) return;
    const amt = Number(newEffAmount);
    if (!newEffDate.trim() || !Number.isFinite(amt) || amt <= 0) {
      onToast("تاریخ شمسی معتبر (مثل 1406/01/01) و مبلغ جدید الزامی است.", "warn");
      return;
    }
    setRateBusy(true);
    try {
      const res = await fetch("/api/rates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "single",
          kind: "worker",
          itemId: worker.id,
          effectiveFromDate: newEffDate.trim(),
          amount: amt,
          reason: newEffReason.trim(),
        }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا در ثبت نرخ", "warn");
      else {
        onToast("نرخ حقوق تاریخ‌دار با موفقیت ثبت شد.", "ok");
        setRateRows((prev) => [out.row, ...prev]);
        setNewEffAmount("");
        await onSaved();
      }
    } finally {
      setRateBusy(false);
    }
  }

  async function save() {
    if (!firstName.trim() || !lastName.trim() || !code.trim() || !role.trim()) {
      onToast("نام، نام خانوادگی، کد و سمت الزامی است.", "warn");
      return;
    }
    setBusy(true);
    try {
      const url = worker ? `/api/workers/${encodeURIComponent(worker.id)}` : "/api/workers";
      const salaryNum = baseSalary24Days.trim() === "" ? null : Number(baseSalary24Days);
      const res = await fetch(url, {
        method: worker ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName,
          lastName,
          code,
          role,
          empType,
          phone,
          unitId,
          nationalId,
          birthDate,
          bankName,
          iban,
          baseSalary24Days: salaryNum != null && Number.isFinite(salaryNum) ? salaryNum : null,
          startDate,
        }),
      });
      const out = await res.json();
      if (!res.ok) {
        onToast(out.error || "خطا", "warn");
        return;
      }
      const savedWorkerId = out.worker?.id || worker?.id;
      const savedFullName = `${firstName.trim()} ${lastName.trim()}`;
      // Optional: create, update, or revoke linked system User account right from Worker modal!
      if (!sysRole && linkedUser && savedWorkerId) {
        const uRes = await fetch(`/api/users/${encodeURIComponent(linkedUser.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: false }),
        });
        if (!uRes.ok) {
          onToast("اطلاعات نیرو ذخیره شد ولی خطا در غیرفعال‌سازی دسترسی رخ داد.", "warn");
          await onSaved();
          return;
        }
      } else if (sysRole && savedWorkerId) {
        if (linkedUser) {
          const uRes = await fetch(`/api/users/${encodeURIComponent(linkedUser.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fullName: savedFullName,
              role: sysRole,
              unitId: sysRole === "SUPERVISOR" ? unitId : null,
              workerId: savedWorkerId,
              hasHrAccess: sysRole === "SUPERVISOR" || sysRole === "SITE_SUPERVISOR" ? sysHasHr : false,
              hasPantryAccess: sysRole === "PANTRY" ? true : sysHasPantry,
              isActive: true,
              ...(sysPassword.trim() ? { password: sysPassword.trim() } : {}),
            }),
          });
          const uOut = await uRes.json();
          if (!uRes.ok) {
            onToast(uOut.error || "اطلاعات نیرو ذخیره شد ولی خطا در بروزرسانی حساب کاربری رخ داد.", "warn");
            await onSaved();
            return;
          }
        } else {
          const uname = (sysUsername.trim() || `u_${code.trim()}`).toLowerCase();
          const pwd = sysPassword.trim() || "123456";
          const uRes = await fetch("/api/users", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              username: uname,
              password: pwd,
              fullName: savedFullName,
              role: sysRole,
              unitId: sysRole === "SUPERVISOR" ? unitId : null,
              workerId: savedWorkerId,
              hasHrAccess: sysRole === "SUPERVISOR" || sysRole === "SITE_SUPERVISOR" ? sysHasHr : false,
              hasPantryAccess: sysRole === "PANTRY" ? true : sysHasPantry,
            }),
          });
          const uOut = await uRes.json();
          if (!uRes.ok) {
            onToast(uOut.error || "اطلاعات نیرو ذخیره شد ولی نام کاربری تکراری است.", "warn");
            await onSaved();
            return;
          }
        }
      }
      onToast(sysRole ? "اطلاعات نیرو و دسترسی سیستمی ذخیره شد." : "اطلاعات نیرو ذخیره شد.", "ok");
      await onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box modal-wide">
        <div className="modal-head">
          <span className="modal-title">{worker ? "ویرایش نیرو و اطلاعات اداری" : "افزودن نیروی انسانی"}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="form-grid cols-2">
          <div><label className="field-label">نام *</label><input className="field-input" value={firstName} onChange={(e) => setFirstName(e.target.value)} /></div>
          <div><label className="field-label">نام خانوادگی *</label><input className="field-input" value={lastName} onChange={(e) => setLastName(e.target.value)} /></div>
          <div><label className="field-label">کد پرسنلی *</label><input className="field-input" value={code} onChange={(e) => setCode(e.target.value)} /></div>
          <div><label className="field-label">نوع انسانی / دسته‌بندی *</label>
            <select className="field-select" value={empType} onChange={(e) => setEmpType(e.target.value)}>
              {dynamicCategories.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.prefix})
                </option>
              ))}
              {!dynamicCategories.some((c) => c.name === empType) && (
                <option value={empType}>{empType}</option>
              )}
            </select>
          </div>
          <div><label className="field-label">سمت *</label><input className="field-input" value={role} onChange={(e) => setRole(e.target.value)} /></div>
          <div><label className="field-label">تماس</label><input className="field-input" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div style={{ gridColumn: "1 / -1" }}><label className="field-label">واحد سازمانی</label>
            <select className="field-select" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name} — {u.supervisorName}</option>)}
            </select>
          </div>
          <div style={{ gridColumn: "1 / -1", borderTop: "1px dashed var(--border)", paddingTop: "8px", fontSize: "11.5px", fontWeight: 700, color: "var(--text)" }}>
            مشخصات اداری و بانکی (پل حقوق و دستمزد)
          </div>
          <div><label className="field-label">کد ملی</label><input className="field-input" dir="ltr" value={nationalId} onChange={(e) => setNationalId(e.target.value)} /></div>
          <div><label className="field-label">تاریخ تولد</label><input className="field-input" dir="ltr" placeholder="1370/01/01" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} /></div>
          <div><label className="field-label">تاریخ شروع به کار</label><input className="field-input" dir="ltr" placeholder="1405/01/01" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
          <div><label className="field-label">مبلغ پایه ۲۴ روز (ریال)</label><input type="number" className="field-input" dir="ltr" value={baseSalary24Days} onChange={(e) => setBaseSalary24Days(e.target.value)} /></div>
          <div><label className="field-label">نام بانک</label><input className="field-input" value={bankName} onChange={(e) => setBankName(e.target.value)} /></div>
          <div><label className="field-label">شماره شبا</label><input className="field-input" dir="ltr" placeholder="IR..." value={iban} onChange={(e) => setIban(e.target.value)} /></div>

          {/* System Role / Account Assignment directly inside Worker Edit */}
          <div style={{ gridColumn: "1 / -1", borderTop: "1px dashed var(--border)", paddingTop: "8px", display: "flex", flexDirection: "column", gap: "7px" }}>
            <div style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--text)" }}>
              معرفی سمت سیستمی و دسترسی در سامانه (اختیاری)
            </div>
            <div className="form-grid cols-2">
              <div style={{ gridColumn: "1 / -1" }}>
                <label className="field-label">نقش این نفر در سامانه</label>
                <select
                  className="field-select"
                  value={sysRole}
                  onChange={(e) => {
                    const v = e.target.value as "" | "SUPERVISOR" | "SITE_SUPERVISOR" | "ADMIN_HR" | "PANTRY" | "MANAGER";
                    setSysRole(v);
                    if (v && !sysUsername.trim()) {
                      const pref = v === "ADMIN_HR" ? "hr" : v === "PANTRY" ? "pantry" : v === "SITE_SUPERVISOR" ? "site" : "sup";
                      setSysUsername(`${pref}_${code.trim() || "user"}`);
                    }
                  }}
                >
                  <option value="">بدون دسترسی سیستمی (فقط حضور و غیاب)</option>
                  <option value="SITE_SUPERVISOR">سرپرست کارگاه (دسترسی کل نفرات و ماشین‌آلات تمام واحدها)</option>
                  <option value="SUPERVISOR">سرپرست واحد (فقط واحد خودش)</option>
                  <option value="ADMIN_HR">مسئول اداری (پنل نفرات و حقوق — بدون ماشین‌آلات)</option>
                  <option value="PANTRY">مسئول آبدارخانه (پنل تغذیه، کارفرما/نظارت و مهمانان)</option>
                  <option value="MANAGER">مدیر سایت (دسترسی کامل به تمام بخش‌ها)</option>
                </select>
              </div>
              {sysRole && (
                <>
                  <div>
                    <label className="field-label">نام کاربری ورود</label>
                    <input
                      className="field-input"
                      dir="ltr"
                      disabled={Boolean(linkedUser)}
                      value={sysUsername}
                      onChange={(e) => setSysUsername(e.target.value)}
                      placeholder="مثلاً pantry_1"
                    />
                  </div>
                  <div>
                    <label className="field-label">{linkedUser ? "تغییر رمز عبور (اختیاری)" : "رمز عبور اولیه (پیش‌فرض 123456)"}</label>
                    <input
                      type="password"
                      className="field-input"
                      dir="ltr"
                      value={sysPassword}
                      onChange={(e) => setSysPassword(e.target.value)}
                      placeholder={linkedUser ? "در صورت عدم تغییر خالی بگذارید" : "123456"}
                    />
                  </div>
                  {(sysRole === "SUPERVISOR" || sysRole === "SITE_SUPERVISOR") && (
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "11.5px", cursor: "pointer" }}>
                      <input type="checkbox" checked={sysHasHr} onChange={(e) => setSysHasHr(e.target.checked)} />
                      دسترسی هم‌زمان به بخش اداری
                    </label>
                  )}
                  {sysRole !== "PANTRY" && sysRole !== "MANAGER" && (
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "11.5px", cursor: "pointer" }}>
                      <input type="checkbox" checked={sysHasPantry} onChange={(e) => setSysHasPantry(e.target.checked)} />
                      دسترسی هم‌زمان به پنل آبدارخانه
                    </label>
                  )}
                </>
              )}
            </div>
          </div>

          {worker && (
            <div style={{ gridColumn: "1 / -1", borderTop: "1px dashed var(--border)", paddingTop: "8px", display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--text)" }}>
                تغییر حقوق از یک تاریخ خاص (حفظ تاریخچه ماه‌های قبل)
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                <input className="field-input" dir="ltr" style={{ width: "115px", padding: "5px 7px", fontSize: "11.5px" }} placeholder="1406/01/01" value={newEffDate} onChange={(e) => setNewEffDate(e.target.value)} />
                <input type="number" className="field-input" dir="ltr" style={{ width: "150px", padding: "5px 7px", fontSize: "11.5px" }} placeholder="مبلغ پایه جدید (ریال)" value={newEffAmount} onChange={(e) => setNewEffAmount(e.target.value)} />
                <input className="field-input" style={{ flex: 1, minWidth: "130px", padding: "5px 7px", fontSize: "11.5px" }} placeholder="توضیح (مثلاً سال ۱۴۰۶)" value={newEffReason} onChange={(e) => setNewEffReason(e.target.value)} />
                <button type="button" className="btn-amber" style={{ padding: "5px 10px", fontSize: "11px" }} disabled={rateBusy} onClick={addEffectiveRate}>
                  ثبت نرخ جدید
                </button>
              </div>
              {rateRows.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                  {rateRows.map((rr) => (
                    <span key={rr.id} className="badge info" style={{ fontSize: "10.5px", gap: "4px" }}>
                      از {rr.effectiveFromDate}: {rr.baseSalary24Days.toLocaleString("en-US")} ریال {rr.reason ? `(${rr.reason})` : ""}
                      <button
                        type="button"
                        title="حذف این نرخ"
                        style={{ color: "var(--absent)", fontWeight: 700, padding: "0 2px" }}
                        onClick={async () => {
                          const dr = await fetch(`/api/rates?kind=worker&id=${encodeURIComponent(rr.id)}`, { method: "DELETE" });
                          if (dr.ok) {
                            setRateRows((prev) => prev.filter((x) => x.id !== rr.id));
                            await onSaved();
                          } else {
                            onToast("خطا در حذف نرخ.", "warn");
                          }
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={save}>{busy ? "در حال ذخیره..." : "ذخیره"}</button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function ExitWorkerModal({
  worker,
  defaultDate,
  onClose,
  onSaved,
  onToast,
}: {
  worker: WorkerDTO;
  defaultDate: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [exitDate, setExitDate] = useState(defaultDate);
  const [exitReason, setExitReason] = useState("تسویه حساب");

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box">
        <div className="modal-head">
          <span className="modal-title">کسر نیرو: {worker.fullName}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="form-grid">
          <div><label className="field-label">تاریخ خروج</label><input className="field-input" value={exitDate} onChange={(e) => setExitDate(e.target.value)} /></div>
          <div><label className="field-label">علت</label>
            <select className="field-select" value={exitReason} onChange={(e) => setExitReason(e.target.value)}>
              <option>تسویه حساب</option><option>انتقال</option><option>پایان قرارداد</option><option>غیبت طولانی</option>
            </select>
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button
            type="button"
            className="btn-danger"
            onClick={async () => {
              const res = await fetch(`/api/workers/${encodeURIComponent(worker.id)}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "inactive", exitDate, exitReason }),
              });
              if (res.ok) { onToast("نیرو کسر شد (سوابق حفظ شد).", "ok"); await onSaved(); onClose(); }
              else { const out = await res.json().catch(() => ({})); onToast(out.error || "خطا در کسر نیرو.", "warn"); }
            }}
          >
            تأیید کسر نیرو
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function MachineFormModal({
  machine,
  defaultCat,
  defaultUnitId,
  units,
  hideFinancials,
  onClose,
  onSaved,
  onToast,
}: {
  machine: MachineDTO | null;
  defaultCat: "LIGHT" | "HEAVY";
  defaultUnitId: string;
  units: UnitDTO[];
  hideFinancials?: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [category, setCategory] = useState<"LIGHT" | "HEAVY">((machine?.category as "LIGHT" | "HEAVY") || defaultCat);
  const [ownershipType, setOwnershipType] = useState<"RENTED" | "COMPANY">((machine?.ownershipType as "RENTED" | "COMPANY") || "RENTED");
  const [isKeyHandover, setIsKeyHandover] = useState<boolean>(Boolean(machine?.isKeyHandover));
  const [ownerName, setOwnerName] = useState(machine?.ownerName || "");
  const [operatorName, setOperatorName] = useState(machine?.operatorName || "");
  const [type, setType] = useState(machine?.type || "");
  const [code, setCode] = useState(machine?.code || "");
  const [unitRate, setUnitRate] = useState(machine?.unitRate || 0);
  const [deduction, setDeduction] = useState(machine?.deduction || 0);
  const [unitId, setUnitId] = useState(machine?.unitId || defaultUnitId);
  const [monthNote, setMonthNote] = useState(machine?.monthNote || "");
  const [status, setStatus] = useState<"active" | "inactive">((machine?.status as "active" | "inactive") || "active");
  const [startDate, setStartDate] = useState(machine?.startDate || "");
  const [exitDate, setExitDate] = useState(machine?.exitDate || "");
  const [exitReason, setExitReason] = useState(machine?.exitReason || "");
  const [bankName, setBankName] = useState(machine?.bankName || "");
  const [iban, setIban] = useState(machine?.iban || "");
  const [busy, setBusy] = useState(false);
  const [rateRows, setRateRows] = useState<{ id: string; effectiveFromDate: string; unitRate: number; reason: string }[]>([]);
  const [newEffDate, setNewEffDate] = useState("1406/01/01");
  const [newEffAmount, setNewEffAmount] = useState("");
  const [newEffReason, setNewEffReason] = useState("تعدیل نرخ سال جدید");
  const [rateBusy, setRateBusy] = useState(false);

  React.useEffect(() => {
    if (machine) return;
    let active = true;
    fetch(
      `/api/codes/next?kind=machine&category=${encodeURIComponent(category)}&ownershipType=${encodeURIComponent(ownershipType)}`,
      { cache: "no-store" }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.nextCode) setCode(d.nextCode);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [machine, category, ownershipType]);

  React.useEffect(() => {
    if (!machine || hideFinancials) return;
    fetch(`/api/rates?kind=machine&itemId=${encodeURIComponent(machine.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.rows) setRateRows(d.rows);
      })
      .catch(() => null);
  }, [machine, hideFinancials]);

  async function addEffectiveRate() {
    if (!machine) return;
    const amt = Number(newEffAmount);
    if (!newEffDate.trim() || !Number.isFinite(amt) || amt <= 0) {
      onToast("تاریخ شمسی معتبر (مثل 1406/01/01) و نرخ جدید الزامی است.", "warn");
      return;
    }
    setRateBusy(true);
    try {
      const res = await fetch("/api/rates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "single",
          kind: "machine",
          itemId: machine.id,
          effectiveFromDate: newEffDate.trim(),
          amount: amt,
          reason: newEffReason.trim(),
        }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا در ثبت نرخ", "warn");
      else {
        onToast("نرخ جدید تاریخ‌دار برای دستگاه ثبت شد.", "ok");
        setRateRows((prev) => [out.row, ...prev]);
        setNewEffAmount("");
        await onSaved();
      }
    } finally {
      setRateBusy(false);
    }
  }

  async function save() {
    if (!type.trim() || !code.trim()) { onToast("نوع و کد دستگاه الزامی است.", "warn"); return; }
    setBusy(true);
    try {
      const url = machine ? `/api/machines/${encodeURIComponent(machine.id)}` : "/api/machines";
      const res = await fetch(url, {
        method: machine ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          ownershipType,
          isKeyHandover: ownershipType === "RENTED" ? isKeyHandover : false,
          ownerName,
          operatorName,
          type,
          code,
          unitRate: Number(unitRate) || 0,
          deduction: Number(deduction) || 0,
          unitId,
          monthNote,
          ...(!hideFinancials ? { status, bankName, iban, startDate, exitDate, exitReason } : {}),
        }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا", "warn");
      else { onToast("اطلاعات دستگاه ذخیره شد.", "ok"); await onSaved(); onClose(); }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box">
        <div className="modal-head">
          <span className="modal-title">{machine ? "ویرایش دستگاه" : "افزودن دستگاه جدید"}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="form-grid cols-2">
          <div><label className="field-label">رده کاری *</label>
            <select className="field-select" value={category} onChange={(e) => setCategory(e.target.value as "LIGHT" | "HEAVY")}>
              <option value="LIGHT">سبک (مبنا ۱۲ ساعته / روزانه)</option>
              <option value="HEAVY">سنگین (مبنا ۹ ساعته / ساعتی)</option>
            </select>
          </div>
          <div><label className="field-label">مالکیت *</label>
            <select className="field-select" value={ownershipType} onChange={(e) => setOwnershipType(e.target.value as "RENTED" | "COMPANY")}>
              <option value="RENTED">استیجاری</option>
              <option value="COMPANY">شرکتی</option>
            </select>
          </div>
          {ownershipType === "RENTED" && (
            <div style={{ gridColumn: "1 / -1" }}>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "8px 10px",
                  borderRadius: "10px",
                  background: isKeyHandover ? "rgba(245, 158, 11, 0.12)" : "var(--bg-soft, #f8fafc)",
                  border: isKeyHandover ? "1px solid #f59e0b" : "1px solid var(--border)",
                  cursor: "pointer",
                  fontSize: "12px",
                  fontWeight: 700,
                }}
              >
                <input
                  type="checkbox"
                  checked={isKeyHandover}
                  onChange={(e) => setIsKeyHandover(e.target.checked)}
                />
                <span>سوئیچ تحویل (بدون راننده — راننده از شرکت است؛ در آمار ناهار استیجاری حساب نشود)</span>
              </label>
            </div>
          )}
          <div><label className="field-label">نوع دستگاه *</label><input className="field-input" value={type} onChange={(e) => setType(e.target.value)} /></div>
          <div><label className="field-label">کد داخلی *</label><input className="field-input" value={code} onChange={(e) => setCode(e.target.value)} /></div>
          <div><label className="field-label">مالک / موجر</label><input className="field-input" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} /></div>
          <div><label className="field-label">اپراتور / راننده</label><input className="field-input" value={operatorName} onChange={(e) => setOperatorName(e.target.value)} /></div>
          {!hideFinancials && (
            <>
              <div><label className="field-label">{category === "HEAVY" ? "نرخ ساعتی (ریال)" : "نرخ روزانه (ریال)"}</label><input type="number" className="field-input" value={unitRate} onChange={(e) => setUnitRate(Number(e.target.value))} /></div>
              <div><label className="field-label">کسورات ماهانه (ریال)</label><input type="number" className="field-input" value={deduction} onChange={(e) => setDeduction(Number(e.target.value))} /></div>
              <div><label className="field-label">وضعیت دستگاه</label>
                <select className="field-select" value={status} onChange={(e) => setStatus(e.target.value as "active" | "inactive")}>
                  <option value="active">فعال</option>
                  <option value="inactive">تسویه‌شده / خارج‌شده</option>
                </select>
              </div>
              <div><label className="field-label">نام بانک مالک</label><input className="field-input" value={bankName} onChange={(e) => setBankName(e.target.value)} /></div>
              <div><label className="field-label">تاریخ ورود (شمسی)</label>
                <div className="field-input" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "4px 8px" }}>
                  <JalaliDatePicker value={startDate} onChange={setStartDate} mode="jalali" title="تاریخ ورود دستگاه" />
                  {startDate && <button type="button" style={{ fontSize: "11px", color: "var(--absent)" }} onClick={() => setStartDate("")}>پاک</button>}
                </div>
              </div>
              <div><label className="field-label">تاریخ تسویه / خروج (شمسی)</label>
                <div className="field-input" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "4px 8px" }}>
                  <JalaliDatePicker value={exitDate} onChange={setExitDate} mode="jalali" title="تاریخ تسویه دستگاه" />
                  {exitDate && <button type="button" style={{ fontSize: "11px", color: "var(--absent)" }} onClick={() => setExitDate("")}>پاک</button>}
                </div>
              </div>
              {status === "inactive" && (
                <div><label className="field-label">علت تسویه / خروج</label><input className="field-input" placeholder="مثال: پایان قرارداد" value={exitReason} onChange={(e) => setExitReason(e.target.value)} /></div>
              )}
              <div style={{ gridColumn: "1 / -1" }}><label className="field-label">شماره شبا مالک</label><input className="field-input" dir="ltr" placeholder="IR..." value={iban} onChange={(e) => setIban(e.target.value)} /></div>
            </>
          )}
          {!hideFinancials && (
            <div><label className="field-label">واحد سازمانی</label>
              <select className="field-select" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
          )}
          <div><label className="field-label">توضیحات</label><input className="field-input" value={monthNote} onChange={(e) => setMonthNote(e.target.value)} /></div>

          {machine && !hideFinancials && (
            <div style={{ gridColumn: "1 / -1", borderTop: "1px dashed var(--border)", paddingTop: "8px", display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--text)" }}>
                تغییر نرخ دستگاه از یک تاریخ خاص (حفظ صورت‌وضعیت ماه‌های قبل)
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                <input className="field-input" dir="ltr" style={{ width: "110px", padding: "5px 7px", fontSize: "11.5px" }} placeholder="1406/01/01" value={newEffDate} onChange={(e) => setNewEffDate(e.target.value)} />
                <input type="number" className="field-input" dir="ltr" style={{ width: "140px", padding: "5px 7px", fontSize: "11.5px" }} placeholder="نرخ جدید (ریال)" value={newEffAmount} onChange={(e) => setNewEffAmount(e.target.value)} />
                <input className="field-input" style={{ flex: 1, minWidth: "110px", padding: "5px 7px", fontSize: "11.5px" }} placeholder="توضیح" value={newEffReason} onChange={(e) => setNewEffReason(e.target.value)} />
                <button type="button" className="btn-amber" style={{ padding: "5px 10px", fontSize: "11px" }} disabled={rateBusy} onClick={addEffectiveRate}>
                  ثبت نرخ جدید
                </button>
              </div>
              {rateRows.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                  {rateRows.map((rr) => (
                    <span key={rr.id} className="badge info" style={{ fontSize: "10.5px", gap: "4px" }}>
                      از {rr.effectiveFromDate}: {rr.unitRate.toLocaleString("en-US")} ریال {rr.reason ? `(${rr.reason})` : ""}
                      <button
                        type="button"
                        title="حذف این نرخ"
                        style={{ color: "var(--absent)", fontWeight: 700, padding: "0 2px" }}
                        onClick={async () => {
                          const dr = await fetch(`/api/rates?kind=machine&id=${encodeURIComponent(rr.id)}`, { method: "DELETE" });
                          if (dr.ok) {
                            setRateRows((prev) => prev.filter((x) => x.id !== rr.id));
                            await onSaved();
                          } else {
                            onToast("خطا در حذف نرخ.", "warn");
                          }
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={save}>{busy ? "در حال ذخیره..." : "ذخیره"}</button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function UnitFormModal({
  unit,
  workers = [],
  onClose,
  onSaved,
  onToast,
}: {
  unit: UnitDTO | null;
  workers?: WorkerDTO[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [name, setName] = useState(unit?.name || "");
  const [supervisorName, setSupervisorName] = useState(unit?.supervisorName || "");
  const [supervisorWorkerId, setSupervisorWorkerId] = useState(unit?.supervisorWorkerId || "");
  const [supSearch, setSupSearch] = useState("");
  const [code, setCode] = useState(unit?.code || "");
  const [phone, setPhone] = useState(unit?.phone || "");
  const [location, setLocation] = useState(unit?.location || "");
  const [busy, setBusy] = useState(false);

  const activeWorkers = workers.filter((w) => w.status !== "inactive");
  const q = supSearch.trim().toLowerCase();
  const filteredSupWorkers = activeWorkers.filter(
    (w) => !q || `${w.fullName} ${w.code} ${w.role}`.toLowerCase().includes(q)
  );
  const selectedWorker = activeWorkers.find((w) => w.id === supervisorWorkerId);

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box">
        <div className="modal-head">
          <span className="modal-title">{unit ? "ویرایش واحد" : "افزودن واحد جدید"}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="form-grid cols-2">
          <div><label className="field-label">نام واحد *</label><input className="field-input" value={name} onChange={(e) => setName(e.target.value)} /></div>
          {!unit && <div><label className="field-label">کد واحد (انگلیسی) *</label><input className="field-input" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} /></div>}
          <div style={{ gridColumn: "1 / -1" }}>
            <label className="field-label">سرپرست واحد (انتخاب از لیست پرسنل فعال) *</label>
            <input
              className="field-input"
              style={{ marginBottom: "5px", fontSize: "11.5px" }}
              placeholder="جستجو نام، کد پرسنلی یا سمت سرپرست..."
              value={supSearch}
              onChange={(e) => setSupSearch(e.target.value)}
            />
            <select
              className="field-select"
              value={supervisorWorkerId}
              onChange={(e) => {
                const wid = e.target.value;
                setSupervisorWorkerId(wid);
                const found = activeWorkers.find((w) => w.id === wid);
                if (found) {
                  setSupervisorName(found.fullName);
                  if (!phone && found.phone) setPhone(found.phone);
                }
              }}
            >
              <option value="">
                {supervisorName ? `فعلی: ${supervisorName} (برای اتصال به پرسنل انتخاب کنید)` : "— انتخاب سرپرست از لیست پرسنل —"}
              </option>
              {filteredSupWorkers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.fullName} — کد {toFa(w.code)} ({w.role})
                </option>
              ))}
            </select>
            {selectedWorker && (
              <div style={{ fontSize: "10.5px", color: "var(--present)", marginTop: "3px" }}>
                ✓ متصل به پرونده پرسنلی: {selectedWorker.fullName} ({selectedWorker.role})
              </div>
            )}
          </div>
          <div><label className="field-label">تلفن</label><input className="field-input" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div><label className="field-label">موقعیت / محل استقرار</label><input className="field-input" value={location} onChange={(e) => setLocation(e.target.value)} /></div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={async () => {
              if (!name.trim() || (!supervisorWorkerId && !supervisorName.trim())) {
                onToast("نام واحد و انتخاب سرپرست از لیست پرسنل الزامی است.", "warn");
                return;
              }
              setBusy(true);
              try {
                const res = await fetch(unit ? `/api/units/${encodeURIComponent(unit.id)}` : "/api/units", {
                  method: unit ? "PATCH" : "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    name,
                    supervisorName,
                    supervisorWorkerId: supervisorWorkerId || undefined,
                    code,
                    phone,
                    location,
                  }),
                });
                const out = await res.json();
                if (!res.ok) onToast(out.error || "خطا", "warn");
                else { onToast("واحد ذخیره شد.", "ok"); await onSaved(); onClose(); }
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "در حال ذخیره..." : "ذخیره"}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function UserFormModal({
  userObj,
  units,
  defaultRole,
  defaultUnitId,
  defaultFullName,
  onClose,
  onSaved,
  onToast,
}: {
  userObj: UserLiteDTO | null;
  units: UnitDTO[];
  defaultRole?: "SUPERVISOR" | "SITE_SUPERVISOR" | "MANAGER" | "ADMIN_HR" | "PANTRY";
  defaultUnitId?: string;
  defaultFullName?: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [username, setUsername] = useState(userObj?.username || (defaultUnitId ? `sup_${defaultUnitId.replace(/^u_/, "")}` : ""));
  const [fullName, setFullName] = useState(userObj?.fullName || defaultFullName || "");
  const [role, setRole] = useState<"SUPERVISOR" | "SITE_SUPERVISOR" | "MANAGER" | "ADMIN_HR" | "PANTRY">(userObj?.role || defaultRole || "SUPERVISOR");
  const [unitId, setUnitId] = useState(userObj?.unitId || defaultUnitId || units[0]?.id || "");
  const [hasHrAccess, setHasHrAccess] = useState(Boolean(userObj?.hasHrAccess));
  const [hasPantryAccess, setHasPantryAccess] = useState(Boolean(userObj?.hasPantryAccess));
  const [password, setPassword] = useState("");
  const [isActive, setIsActive] = useState(userObj ? userObj.isActive : true);
  const [busy, setBusy] = useState(false);

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box">
        <div className="modal-head">
          <span className="modal-title">{userObj ? `ویرایش کاربر: ${userObj.username}` : "افزودن حساب کاربری"}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="form-grid cols-2">
          {!userObj && <div><label className="field-label">نام کاربری *</label><input className="field-input" dir="ltr" value={username} onChange={(e) => setUsername(e.target.value)} /></div>}
          <div><label className="field-label">نام کامل *</label><input className="field-input" value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
          <div><label className="field-label">نقش *</label>
            <select className="field-select" value={role} onChange={(e) => setRole(e.target.value as "SUPERVISOR" | "SITE_SUPERVISOR" | "MANAGER" | "ADMIN_HR" | "PANTRY")}>
              <option value="SUPERVISOR">سرپرست واحد</option>
              <option value="SITE_SUPERVISOR">سرپرست کارگاه (کل واحدها و ماشین‌آلات)</option>
              <option value="MANAGER">مدیر سایت (دسترسی کامل)</option>
              <option value="ADMIN_HR">مسئول اداری (نفرات و حقوق)</option>
              <option value="PANTRY">مسئول آبدارخانه (آمار تغذیه)</option>
            </select>
          </div>
          {role === "SUPERVISOR" && (
            <div><label className="field-label">واحد مربوطه</label>
              <select className="field-select" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
          )}
          {(role === "SUPERVISOR" || role === "SITE_SUPERVISOR") && (
            <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: "7px", padding: "6px 8px", borderRadius: "8px", background: "var(--surface-soft)", border: "1px solid var(--border)" }}>
              <input id="chk-dual-hr" type="checkbox" checked={hasHrAccess} onChange={(e) => setHasHrAccess(e.target.checked)} />
              <label htmlFor="chk-dual-hr" style={{ fontSize: "12px", cursor: "pointer" }}>
                <strong>دسترسی دوگانه مسئول اداری:</strong> این کاربر علاوه‌بر ثبت کارکرد، به پنل اداری سایت (نفرات و حقوق — بدون ماشین‌آلات) نیز دسترسی داشته باشد
              </label>
            </div>
          )}
          {role !== "PANTRY" && role !== "MANAGER" && (
            <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: "7px", padding: "6px 8px", borderRadius: "8px", background: "var(--surface-soft)", border: "1px solid var(--border)" }}>
              <input id="chk-dual-pantry" type="checkbox" checked={hasPantryAccess} onChange={(e) => setHasPantryAccess(e.target.checked)} />
              <label htmlFor="chk-dual-pantry" style={{ fontSize: "12px", cursor: "pointer" }}>
                <strong>دسترسی دوگانه آبدارخانه:</strong> دسترسی هم‌زمان به پنل آمار تغذیه و آبدارخانه
              </label>
            </div>
          )}
          <div><label className="field-label">{userObj ? "رمز عبور جدید (اختیاری)" : "رمز عبور *"}</label>
            <input className="field-input" type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={userObj ? "در صورت عدم تغییر خالی بگذارید" : "حداقل ۴ کاراکتر"} />
          </div>
          {userObj && (
            <div style={{ display: "flex", alignItems: "center", gap: "6px", paddingTop: "18px" }}>
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              <span style={{ fontSize: "12px" }}>حساب فعال باشد</span>
            </div>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={async () => {
              if (!fullName.trim() || (!userObj && (!username.trim() || password.length < 4))) {
                onToast("نام کامل، نام کاربری و رمز عبور (حداقل ۴ کاراکتر) الزامی است.", "warn");
                return;
              }
              setBusy(true);
              try {
                const body: Record<string, unknown> = {
                  fullName,
                  role,
                  unitId: role === "SUPERVISOR" ? unitId : null,
                  hasHrAccess: role === "SUPERVISOR" || role === "SITE_SUPERVISOR" ? hasHrAccess : false,
                  hasPantryAccess: role === "PANTRY" ? true : hasPantryAccess,
                  isActive,
                };
                if (!userObj) body.username = username;
                if (password) body.password = password;
                const res = await fetch(userObj ? `/api/users/${encodeURIComponent(userObj.id)}` : "/api/users", {
                  method: userObj ? "PATCH" : "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(body),
                });
                const out = await res.json();
                if (!res.ok) onToast(out.error || "خطا", "warn");
                else { onToast("حساب کاربری ذخیره شد.", "ok"); await onSaved(); onClose(); }
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "در حال ذخیره..." : "ذخیره"}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function UnlockSlotModal({
  unitId,
  dateKey,
  label,
  defaultMinutes,
  onClose,
  onSaved,
  onToast,
}: {
  unitId: string;
  dateKey: string;
  label: string;
  defaultMinutes?: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [reason, setReason] = useState("");
  const [durationMinutes, setDurationMinutes] = useState<string>(String(defaultMinutes || 240));
  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box">
        <div className="modal-head">
          <span className="modal-title">بازگشایی قفل: {label}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="form-grid">
          <div>
            <label className="field-label">مدت فرجه بازگشایی:</label>
            <select className="field-select" value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)}>
              <option value="30">۳۰ دقیقه</option>
              <option value="60">۱ ساعت (۶۰ دقیقه)</option>
              <option value="120">۲ ساعت (۱۲۰ دقیقه)</option>
              <option value="240">۴ ساعت (۲۴۰ دقیقه)</option>
              <option value="480">۸ ساعت (۴۸۰ دقیقه)</option>
              <option value="1440">۲۴ ساعت</option>
              <option value="unlimited">نامحدود (تا قفل مجدد دستی)</option>
            </select>
          </div>
          <div>
            <label className="field-label">دلیل بازگشایی (الزامی):</label>
            <textarea className="field-textarea" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button
            type="button"
            className="btn-primary"
            onClick={async () => {
              if (!reason.trim()) { onToast("دلیل بازگشایی الزامی است.", "warn"); return; }
              const res = await fetch("/api/locks", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  unitId,
                  dateKey,
                  reason,
                  durationMinutes: durationMinutes === "unlimited" ? null : Number(durationMinutes),
                }),
              });
              if (res.ok) { onToast("قفل با موفقیت بازگشایی شد.", "ok"); await onSaved(); onClose(); }
              else { const out = await res.json().catch(() => ({})); onToast(out.error || "خطا در بازگشایی قفل.", "warn"); }
            }}
          >
            بازگشایی
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function GuestPickModal({
  kind,
  unitId,
  dateKey,
  data,
  onClose,
  onSaved,
  onToast,
}: {
  kind: "worker" | "machine";
  unitId: string;
  dateKey: string;
  data: BootstrapResponse;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const candidates =
    kind === "worker"
      ? data.allWorkersLite.filter((w) => w.unitId !== unitId && w.status !== "inactive")
      : data.allMachinesLite.filter((m) => m.unitId !== unitId);

  async function pick(itemId: string) {
    const res = await fetch("/api/guests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dateKey, kind, itemId, toUnitId: unitId }),
    });
    const out = await res.json();
    if (!res.ok) onToast(out.error || "خطا", "warn");
    else {
      onToast(kind === "worker" ? "نیروی مهمان اضافه شد و در واحد مبدا قفل گردید." : "دستگاه کمکی اضافه شد.", "ok");
      await onSaved();
      onClose();
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box">
        <div className="modal-head">
          <span className="modal-title">
            {kind === "worker" ? <UserPlus size={15} /> : <Truck size={15} />}
            {kind === "worker" ? " افزودن نیروی مهمان (ضد‌تکرار)" : " افزودن دستگاه کمکی (ضد‌تکرار)"}
          </span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <p className="wcard-sub">مورد انتخاب‌شده در واحد مبدا برای تاریخ {dateKey} قفل می‌شود تا از ثبت مضاعف جلوگیری شود.</p>
        <div style={{ maxHeight: "360px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "5px" }}>
          {candidates.map((item) => {
            const g = data.guests.find((x) => x.dateKey === dateKey && x.kind === kind && x.itemId === item.id);
            const already = g && g.toUnitId === unitId;
            const lockedOther = g && g.toUnitId !== unitId;
            const homeName = data.units.find((u) => u.id === item.unitId)?.name || item.unitId;
            const otherName = lockedOther ? data.units.find((u) => u.id === g!.toUnitId)?.name || g!.toUnitId : "";
            const label = "fullName" in item ? `${item.fullName} (${toFa(item.code)})` : `${item.type} (${item.code})`;
            return (
              <div key={item.id} className="checklist-row" style={{ marginBottom: 0 }}>
                <div>
                  <strong>{label}</strong> <span className="wcard-sub">· {homeName}</span>
                </div>
                {already ? (
                  <span className="badge ok">افزوده‌شده</span>
                ) : lockedOther ? (
                  <span className="badge warn">ثبت‌شده در {otherName}</span>
                ) : (
                  <button type="button" className="btn-primary" style={{ padding: "3px 8px", fontSize: "11px" }} onClick={() => pick(item.id)}>
                    افزودن
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn-secondary" onClick={onClose}>بستن</button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function NewTransferModal({
  bundle,
  data,
  onClose,
  onSaved,
  onToast,
}: {
  bundle?: CrewBundleDTO;
  data: BootstrapResponse;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const initFrom = bundle?.unitId || data.user.unitId || data.units[0]?.id || "u_exec";
  const [kind, setKind] = useState<"worker" | "machine" | "bundle">(bundle ? "bundle" : "worker");
  const [fromUnitId, setFromUnitId] = useState(initFrom);
  const [toUnitId, setToUnitId] = useState(data.units.find((u) => u.id !== initFrom)?.id || data.units[1]?.id || "u_support");
  const [mode, setMode] = useState<"temp" | "perm">("temp");
  const [startDate, setStartDate] = useState(todayJalaliStr());
  const [endDate, setEndDate] = useState(todayJalaliStr());
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>(bundle ? [bundle.id] : []);
  const [reason, setReason] = useState(bundle ? `جابه‌جایی اکیپ ${bundle.name}` : "");

  const q = search.trim().toLowerCase();
  const unitWorkers = data.allWorkersLite.filter(
    (w) => w.unitId === fromUnitId && w.status !== "inactive" && (!q || `${w.fullName} ${w.code} ${w.role}`.toLowerCase().includes(q))
  );
  const unitMachines = data.allMachinesLite.filter(
    (m) => m.unitId === fromUnitId && (!q || `${m.type} ${m.code} ${m.ownerName}`.toLowerCase().includes(q))
  );

  const toggleId = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box modal-wide">
        <div className="modal-head">
          <span className="modal-title">{bundle ? `جابه‌جایی اکیپ: ${bundle.name}` : "ثبت درخواست جابه‌جایی"}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="form-grid cols-2">
          {!bundle && (
            <div><label className="field-label">نوع جابه‌جایی</label>
              <select className="field-select" value={kind} onChange={(e) => {
                setKind(e.target.value as "worker" | "machine");
                setSelectedIds([]);
              }}>
                <option value="worker">نیروی انسانی</option>
                <option value="machine">ماشین‌آلات</option>
              </select>
            </div>
          )}
          <div><label className="field-label">نحوه</label>
            <select className="field-select" value={mode} onChange={(e) => setMode(e.target.value as "temp" | "perm")}>
              <option value="temp">موقت (مهمان / کمکی)</option>
              <option value="perm">دائم (تغییر واحد)</option>
            </select>
          </div>
          <div><label className="field-label">واحد مبدا</label>
            <select className="field-select" value={fromUnitId} onChange={(e) => { setFromUnitId(e.target.value); setSelectedIds([]); }}>
              {data.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div><label className="field-label">واحد مقصد</label>
            <select className="field-select" value={toUnitId} onChange={(e) => setToUnitId(e.target.value)}>
              {data.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div><label className="field-label">از تاریخ (شمسی)</label><input className="field-input" dir="ltr" placeholder="1405/10/03" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
          {mode === "temp" && (
            <div><label className="field-label">تا تاریخ (شمسی)</label><input className="field-input" dir="ltr" placeholder="1405/10/05" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></div>
          )}
          {!bundle && (
            <div style={{ gridColumn: "1 / -1" }}>
              <label className="field-label">
                انتخاب {kind === "worker" ? "نفرات" : "دستگاه‌های"} واحد مبدا ({toFa(selectedIds.length)} مورد انتخاب‌شده)
              </label>
              <input className="field-input" style={{ marginBottom: "6px" }} placeholder="جستجو در نفرات/دستگاه‌های این واحد..." value={search} onChange={(e) => setSearch(e.target.value)} />
              <div style={{ maxHeight: "170px", overflowY: "auto", border: "1px solid var(--border)", borderRadius: "8px", padding: "6px", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: "4px" }}>
                {kind === "worker" ? (
                  unitWorkers.length ? unitWorkers.map((w) => (
                    <label key={w.id} style={{ display: "flex", gap: "6px", fontSize: "11.5px", cursor: "pointer", padding: "3px" }}>
                      <input type="checkbox" checked={selectedIds.includes(w.id)} onChange={() => toggleId(w.id)} />
                      <span>{w.fullName} ({toFa(w.code)})</span>
                    </label>
                  )) : <div className="wcard-sub">نیروی فعالی در این واحد یافت نشد.</div>
                ) : (
                  unitMachines.length ? unitMachines.map((m) => (
                    <label key={m.id} style={{ display: "flex", gap: "6px", fontSize: "11.5px", cursor: "pointer", padding: "3px" }}>
                      <input type="checkbox" checked={selectedIds.includes(m.id)} onChange={() => toggleId(m.id)} />
                      <span>{m.type} ({m.code})</span>
                    </label>
                  )) : <div className="wcard-sub">دستگاهی در این واحد یافت نشد.</div>
                )}
              </div>
            </div>
          )}
          <div style={{ gridColumn: "1 / -1" }}><label className="field-label">دلیل جابه‌جایی</label>
            <input className="field-input" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button
            type="button"
            className="btn-amber"
            onClick={async () => {
              const itemIds = bundle ? [bundle.id] : selectedIds;
              if (!itemIds.length) { onToast("حداقل یک مورد را انتخاب کنید.", "warn"); return; }
              if (fromUnitId === toUnitId) { onToast("واحد مبدا و مقصد نباید یکسان باشند.", "warn"); return; }
              const res = await fetch("/api/transfers", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ kind, itemIds, fromUnitId, toUnitId, mode, startDate, endDate: mode === "temp" ? endDate : "", reason }),
              });
              const out = await res.json();
              if (!res.ok) onToast(out.error || "خطا", "warn");
              else { onToast("درخواست جابه‌جایی ثبت شد.", "ok"); await onSaved(); onClose(); }
            }}
          >
            ثبت درخواست
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function NewBundleModal({
  data,
  onClose,
  onSaved,
  onToast,
}: {
  data: BootstrapResponse;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [name, setName] = useState("");
  const [unitId, setUnitId] = useState(data.user.unitId || data.units[0]?.id || "u_exec");
  const [wIds, setWIds] = useState<string[]>([]);
  const [mIds, setMIds] = useState<string[]>([]);

  const toggle = (list: string[], id: string, set: (v: string[]) => void) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box modal-wide">
        <div className="modal-head">
          <span className="modal-title">تعریف اکیپ‌بندی جدید</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="form-grid cols-2">
          <div><label className="field-label">نام اکیپ *</label><input className="field-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: اکیپ جوشکاری ۲" /></div>
          <div><label className="field-label">واحد مالک</label>
            <select className="field-select" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              {data.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
        </div>
        <div className="form-grid cols-2">
          <div>
            <div className="field-label">نفرات ({toFa(wIds.length)})</div>
            <div style={{ maxHeight: "180px", overflowY: "auto", border: "1px solid var(--border)", borderRadius: "8px", padding: "6px" }}>
              {data.allWorkersLite.filter((w) => w.status !== "inactive").map((w) => (
                <label key={w.id} style={{ display: "flex", gap: "6px", fontSize: "11.5px", padding: "2px 0", cursor: "pointer" }}>
                  <input type="checkbox" checked={wIds.includes(w.id)} onChange={() => toggle(wIds, w.id, setWIds)} />
                  {w.fullName} ({toFa(w.code)})
                </label>
              ))}
            </div>
          </div>
          <div>
            <div className="field-label">ماشین‌آلات ({toFa(mIds.length)})</div>
            <div style={{ maxHeight: "180px", overflowY: "auto", border: "1px solid var(--border)", borderRadius: "8px", padding: "6px" }}>
              {data.allMachinesLite.map((m) => (
                <label key={m.id} style={{ display: "flex", gap: "6px", fontSize: "11.5px", padding: "2px 0", cursor: "pointer" }}>
                  <input type="checkbox" checked={mIds.includes(m.id)} onChange={() => toggle(mIds, m.id, setMIds)} />
                  {m.type} ({m.code})
                </label>
              ))}
            </div>
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button
            type="button"
            className="btn-primary"
            onClick={async () => {
              if (!name.trim()) { onToast("نام اکیپ الزامی است.", "warn"); return; }
              const res = await fetch("/api/bundles", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name, unitId, workerIds: wIds, machineIds: mIds }),
              });
              if (res.ok) { onToast("اکیپ جدید ثبت شد.", "ok"); await onSaved(); onClose(); }
            }}
          >
            ذخیره اکیپ
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}


export function ChangePasswordModal({
  onClose,
  onChanged,
  onToast,
}: {
  onClose: () => void;
  onChanged: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!currentPassword || newPassword.length < 6) {
      onToast("رمز فعلی و رمز جدید (حداقل ۶ کاراکتر) الزامی است.", "warn");
      return;
    }
    if (newPassword !== confirmPassword) {
      onToast("تکرار رمز عبور جدید مطابقت ندارد.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا در تغییر رمز عبور", "warn");
      else {
        onToast("رمز عبور با موفقیت تغییر یافت.", "ok");
        await onChanged();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box">
        <div className="modal-head">
          <span className="modal-title"><KeyRound size={16} /> تغییر رمز عبور من</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="form-grid">
          <div><label className="field-label">رمز عبور فعلی *</label><input type="password" dir="ltr" className="field-input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></div>
          <div><label className="field-label">رمز عبور جدید (حداقل ۶ کاراکتر) *</label><input type="password" dir="ltr" className="field-input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></div>
          <div><label className="field-label">تکرار رمز عبور جدید *</label><input type="password" dir="ltr" className="field-input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} /></div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={submit}>
            {busy ? "در حال ذخیره..." : "ثبت رمز جدید"}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function UnitAllocationModal({
  unit,
  units,
  workers,
  machines,
  onClose,
  onSaved,
  onToast,
}: {
  unit: UnitDTO;
  units: UnitDTO[];
  workers: WorkerDTO[];
  machines: MachineDTO[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [allocTab, setAllocTab] = useState<"workers" | "machines">("workers");
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"all" | "in" | "out">("all");
  const [empTypeFilter, setEmpTypeFilter] = useState("all");
  const [machOwnFilter, setMachOwnFilter] = useState("all");
  const [machCatFilter, setMachCatFilter] = useState("all");
  const [showExited, setShowExited] = useState(false);
  const [removeTargetUnitId, setRemoveTargetUnitId] = useState("");
  const [busy, setBusy] = useState(false);

  const initialWorkerIds = new Set(workers.filter((w) => w.unitId === unit.id).map((w) => w.id));
  const initialMachineIds = new Set(machines.filter((m) => m.unitId === unit.id).map((m) => m.id));

  const [selectedWorkers, setSelectedWorkers] = useState<Set<string>>(() => new Set(initialWorkerIds));
  const [selectedMachines, setSelectedMachines] = useState<Set<string>>(() => new Set(initialMachineIds));

  const unitMap = new Map(units.map((u) => [u.id, u.name]));
  const otherUnits = units.filter((u) => u.id !== unit.id && u.status !== "inactive");
  const q = search.trim().toLowerCase();

  const filteredWorkers = workers.filter((w) => {
    if (!showExited && w.status === "inactive") return false;
    if (scope === "in" && !selectedWorkers.has(w.id)) return false;
    if (scope === "out" && selectedWorkers.has(w.id)) return false;
    if (empTypeFilter !== "all" && w.empType !== empTypeFilter) return false;
    if (q && !`${w.fullName} ${w.code} ${w.role} ${w.empType}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const filteredMachines = machines.filter((m) => {
    if (!showExited && m.status === "inactive") return false;
    if (scope === "in" && !selectedMachines.has(m.id)) return false;
    if (scope === "out" && selectedMachines.has(m.id)) return false;
    if (machOwnFilter !== "all" && m.ownershipType !== machOwnFilter) return false;
    if (machCatFilter !== "all" && m.category !== machCatFilter) return false;
    if (q && !`${m.type} ${m.code} ${m.ownerName} ${m.operatorName}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const addWorkerIds = Array.from(selectedWorkers).filter((id) => !initialWorkerIds.has(id));
  const removeWorkerIds = Array.from(initialWorkerIds).filter((id) => !selectedWorkers.has(id));
  const addMachineIds = Array.from(selectedMachines).filter((id) => !initialMachineIds.has(id));
  const removeMachineIds = Array.from(initialMachineIds).filter((id) => !selectedMachines.has(id));
  const hasRemovals = removeWorkerIds.length > 0 || removeMachineIds.length > 0;
  const hasChanges = addWorkerIds.length > 0 || removeWorkerIds.length > 0 || addMachineIds.length > 0 || removeMachineIds.length > 0;

  const toggleWorker = (id: string) => {
    setSelectedWorkers((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const toggleMachine = (id: string) => {
    setSelectedMachines((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  async function save() {
    if (!hasChanges) {
      onClose();
      return;
    }
    if (hasRemovals && !removeTargetUnitId) {
      onToast("برای مواردی که تیک آن‌ها برداشته شده، انتخاب واحد مقصد الزامی است.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/units/${encodeURIComponent(unit.id)}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          addWorkerIds,
          removeWorkerIds,
          addMachineIds,
          removeMachineIds,
          removeTargetUnitId: hasRemovals ? removeTargetUnitId : undefined,
        }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا در تخصیص گروهی", "warn");
      else {
        onToast(`تخصیص واحد «${unit.name}» با موفقیت ذخیره شد.`, "ok");
        await onSaved();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box modal-wide" style={{ maxWidth: "920px" }}>
        <div className="modal-head">
          <span className="modal-title">
            <Users size={16} /> تخصیص سریع نفرات و ماشین‌آلات — {unit.name} ({unit.supervisorName})
          </span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="cat-toggle" style={{ marginBottom: "8px" }}>
          <button type="button" className={`cat-btn ${allocTab === "workers" ? "active" : ""}`} onClick={() => setAllocTab("workers")}>
            <Users size={14} /> نفرات ({toFa(selectedWorkers.size)} / {toFa(workers.length)})
          </button>
          <button type="button" className={`cat-btn ${allocTab === "machines" ? "active" : ""}`} onClick={() => setAllocTab("machines")}>
            <Truck size={14} /> ماشین‌آلات ({toFa(selectedMachines.size)} / {toFa(machines.length)})
          </button>
        </div>

        <div className="alloc-toolbar">
          <div className="search-wrap" style={{ flex: 1, minWidth: "180px" }}>
            <span className="search-ico"><Search size={14} /></span>
            <input className="search-input" placeholder="جستجو نام، کد، سمت، مالک..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="field-select" style={{ width: "auto" }} value={scope} onChange={(e) => setScope(e.target.value as "all" | "in" | "out")}>
            <option value="all">همه موارد</option>
            <option value="in">انتخاب‌شده برای این واحد</option>
            <option value="out">سایر واحدها</option>
          </select>
          {allocTab === "workers" ? (
            <select className="field-select" style={{ width: "auto" }} value={empTypeFilter} onChange={(e) => setEmpTypeFilter(e.target.value)}>
              <option value="all">همه انواع</option>
              <option value="پرسنل">پرسنل</option>
              <option value="نظارت">نظارت</option>
              <option value="مشاور">مشاور</option>
              <option value="کرمان">کرمان</option>
            </select>
          ) : (
            <>
              <select className="field-select" style={{ width: "auto" }} value={machOwnFilter} onChange={(e) => setMachOwnFilter(e.target.value)}>
                <option value="all">همه مالکیت‌ها</option>
                <option value="RENTED">استیجاری</option>
                <option value="COMPANY">شرکتی</option>
              </select>
              <select className="field-select" style={{ width: "auto" }} value={machCatFilter} onChange={(e) => setMachCatFilter(e.target.value)}>
                <option value="all">سبک و سنگین</option>
                <option value="LIGHT">سبک</option>
                <option value="HEAVY">سنگین</option>
              </select>
            </>
          )}
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "5px 9px", fontSize: "11px" }}
            onClick={() => {
              if (allocTab === "workers") {
                setSelectedWorkers((prev) => {
                  const n = new Set(prev);
                  // Auto-skip settled/inactive workers so they are never accidentally assigned
                  filteredWorkers.filter((w) => w.status !== "inactive").forEach((w) => n.add(w.id));
                  return n;
                });
              } else {
                setSelectedMachines((prev) => {
                  const n = new Set(prev);
                  // Auto-skip settled/inactive machines so they are never accidentally assigned
                  filteredMachines.filter((m) => m.status !== "inactive").forEach((m) => n.add(m.id));
                  return n;
                });
              }
            }}
          >
            انتخاب همه فیلترشده
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "5px 9px", fontSize: "11px" }}
            onClick={() => {
              if (allocTab === "workers") {
                setSelectedWorkers((prev) => {
                  const n = new Set(prev);
                  filteredWorkers.forEach((w) => n.delete(w.id));
                  return n;
                });
              } else {
                setSelectedMachines((prev) => {
                  const n = new Set(prev);
                  filteredMachines.forEach((m) => n.delete(m.id));
                  return n;
                });
              }
            }}
          >
            برداشتن تیک فیلترشده
          </button>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "11px", cursor: "pointer" }}>
            <input type="checkbox" checked={showExited} onChange={(e) => setShowExited(e.target.checked)} />
            نمایش تسویه‌شده‌ها (قرمز)
          </label>
        </div>

        <div className="alloc-row-list">
          {allocTab === "workers"
            ? filteredWorkers.map((w) => {
                const checked = selectedWorkers.has(w.id);
                const wasIn = initialWorkerIds.has(w.id);
                const isAdded = checked && !wasIn;
                const isRemoved = !checked && wasIn;
                const isSettled = w.status === "inactive";
                return (
                  <label key={w.id} className={`alloc-row-item ${checked ? "is-selected" : ""} ${isAdded ? "is-added" : ""} ${isRemoved ? "is-removed" : ""} ${isSettled ? "alloc-row-settled" : ""}`}>
                    <input type="checkbox" checked={checked} onChange={() => toggleWorker(w.id)} />
                    <span className="alloc-row-main">
                      <strong>{w.fullName}</strong>
                      <span className="alloc-row-sep">—</span>
                      <span>{w.role}</span>
                      <span className="alloc-row-sep">—</span>
                      <span className="alloc-row-unit">{unitMap.get(w.unitId) || w.unitId}</span>
                      {isSettled && (
                        <span className="badge err" style={{ fontSize: "9.5px", padding: "0 5px", background: "#dc2626", color: "#fff" }}>
                          تسویه‌شده{w.exitDate ? ` (${w.exitDate})` : ""}
                        </span>
                      )}
                    </span>
                    <span className="alloc-row-flags">
                      {isAdded && <span className="badge ok" style={{ fontSize: "9.5px", padding: "1px 5px" }}>+ اضافه</span>}
                      {isRemoved && <span className="badge err" style={{ fontSize: "9.5px", padding: "1px 5px" }}>− خروج</span>}
                    </span>
                  </label>
                );
              })
            : filteredMachines.map((m) => {
                const checked = selectedMachines.has(m.id);
                const wasIn = initialMachineIds.has(m.id);
                const isAdded = checked && !wasIn;
                const isRemoved = !checked && wasIn;
                const isSettled = m.status === "inactive";
                return (
                  <label key={m.id} className={`alloc-row-item ${checked ? "is-selected" : ""} ${isAdded ? "is-added" : ""} ${isRemoved ? "is-removed" : ""} ${isSettled ? "alloc-row-settled" : ""}`}>
                    <input type="checkbox" checked={checked} onChange={() => toggleMachine(m.id)} />
                    <span className="alloc-row-main">
                      <strong>{m.type}</strong>
                      <span className="alloc-row-code">({m.code})</span>
                      <span className="alloc-row-sep">—</span>
                      <span>{m.ownerName || m.operatorName || (m.ownershipType === "COMPANY" ? "شرکتی" : "—")}</span>
                      <span className="alloc-row-sep">—</span>
                      <span className="alloc-row-unit">{unitMap.get(m.unitId) || m.unitId}</span>
                      {isSettled && (
                        <span className="badge err" style={{ fontSize: "9.5px", padding: "0 5px", background: "#dc2626", color: "#fff" }}>
                          تسویه‌شده{m.exitDate ? ` (${m.exitDate})` : ""}
                        </span>
                      )}
                    </span>
                    <span className="alloc-row-flags">
                      {isAdded && <span className="badge ok" style={{ fontSize: "9.5px", padding: "1px 5px" }}>+ اضافه</span>}
                      {isRemoved && <span className="badge err" style={{ fontSize: "9.5px", padding: "1px 5px" }}>− خروج</span>}
                    </span>
                  </label>
                );
              })}
        </div>

        <div style={{ marginTop: "10px", display: "flex", gap: "8px", flexWrap: "wrap", fontSize: "11.5px" }}>
          <span className="badge ok">+ {toFa(addWorkerIds.length)} نیرو اضافه</span>
          <span className="badge err">− {toFa(removeWorkerIds.length)} نیرو خروج</span>
          <span className="badge ok">+ {toFa(addMachineIds.length)} دستگاه اضافه</span>
          <span className="badge err">− {toFa(removeMachineIds.length)} دستگاه خروج</span>
        </div>

        {hasRemovals && (
          <div className="alloc-dest-box">
            <AlertTriangle size={16} color="#DC2626" />
            <div style={{ flex: 1, minWidth: "220px", fontSize: "12px", color: "#991B1B" }}>
              <strong>واحد مقصد برای موارد خارج‌شده (الزامی):</strong>{" "}
              مواردی که تیک آن‌ها برداشته شد به کدام واحد منتقل شوند؟
            </div>
            <select
              className="field-select"
              style={{ width: "auto", minWidth: "210px", borderColor: "#EF4444" }}
              value={removeTargetUnitId}
              onChange={(e) => setRemoveTargetUnitId(e.target.value)}
            >
              <option value="">-- انتخاب واحد مقصد --</option>
              {otherUnits.map((u) => (
                <option key={u.id} value={u.id}>{u.name} ({u.supervisorName})</option>
              ))}
            </select>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !hasChanges || (hasRemovals && !removeTargetUnitId)}
            onClick={save}
          >
            {busy ? "در حال اعمال..." : hasChanges ? "اعمال تغییرات تخصیص" : "تغییری ثبت نشده"}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function EditAttendanceCellModal({
  worker,
  monthKey,
  jDay,
  dateKey,
  existing,
  stdHours,
  onClose,
  onSaved,
  onToast,
}: {
  userRole?: string;
  worker: WorkerDTO;
  monthKey: string;
  jDay: number;
  dateKey: string;
  existing?: AttendanceDTO;
  stdHours: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [status, setStatus] = useState<"present" | "absent" | "leave" | "mission" | "settled">(
    (existing?.status && existing.status !== "unlogged" ? existing.status : "present") as "present" | "absent" | "leave" | "mission" | "settled"
  );
  const [overtime, setOvertime] = useState(existing?.overtime || 0);
  const [note, setNote] = useState(existing?.note || "");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unitId: worker.unitId,
          dateKey,
          records: [{ workerId: worker.id, status, baseHours: stdHours, overtime: Number(overtime) || 0, note }],
        }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا در ویرایش", "warn");
      else {
        onToast(`کارکرد روز ${toFa(jDay)} برای ${worker.fullName} اصلاح شد.`, "ok");
        await onSaved();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box">
        <div className="modal-head">
          <span className="modal-title">اصلاح مستقیم سلول — {worker.fullName}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="wcard-sub" style={{ marginBottom: "8px" }}>
          ماه {getMonthTitleFa(monthKey)} • روز {toFa(jDay)} ({dateKey})
        </div>
        <div className="form-grid cols-2">
          <div><label className="field-label">وضعیت</label>
            <select className="field-select" value={status} onChange={(e) => setStatus(e.target.value as "present" | "absent" | "leave" | "mission" | "settled")}>
              <option value="present">حاضر ({toFa(stdHours)} س)</option>
              <option value="mission">مأموریت</option>
              <option value="leave">مرخصی کارگاهی (م)</option>
              <option value="absent">غایب (غ)</option>
              <option value="settled">تسویه</option>
            </select>
          </div>
          <div><label className="field-label">اضافه‌کاری (ساعت)</label>
            <input type="number" min={0} max={14} className="field-input" disabled={status === "absent" || status === "leave" || status === "settled"} value={overtime} onChange={(e) => setOvertime(Number(e.target.value))} />
          </div>
          <div style={{ gridColumn: "1 / -1" }}><label className="field-label">توضیح / علت اصلاح</label>
            <input className="field-input" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={save}>ذخیره اصلاح</button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function EditMachineCellModal({
  machine,
  monthKey,
  jDay,
  dateKey,
  existing,
  onClose,
  onSaved,
  onToast,
}: {
  machine: MachineDTO;
  monthKey: string;
  jDay: number;
  dateKey: string;
  existing?: MachineLogDTO;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const defH = machine.category === "LIGHT" ? 12 : 9;
  const [status, setStatus] = useState<"active" | "standby" | "breakdown" | "leave">(
    (existing?.status && existing.status !== "unlogged" ? existing.status : "active") as "active" | "standby" | "breakdown" | "leave"
  );
  const [hours, setHours] = useState(existing ? existing.hours : defH);
  const [stopNoWork, setStopNoWork] = useState(Boolean(existing?.stopNoWork));
  const [stopUnavailable, setStopUnavailable] = useState(Boolean(existing?.stopUnavailable));
  const [stopRepair, setStopRepair] = useState(Boolean(existing?.stopRepair));
  const [stopWeather, setStopWeather] = useState(Boolean(existing?.stopWeather));
  const [note, setNote] = useState(existing?.note || "");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/machinery/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unitId: machine.unitId,
          machineId: machine.id,
          dateKey,
          status,
          hours: status === "active" ? Number(hours) || 0 : 0,
          stopNoWork,
          stopUnavailable,
          stopRepair,
          stopWeather,
          note,
        }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا", "warn");
      else {
        onToast(`کارکرد روز ${toFa(jDay)} برای ${machine.type} اصلاح شد.`, "ok");
        await onSaved();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box">
        <div className="modal-head">
          <span className="modal-title">اصلاح کارکرد دستگاه — {machine.type} ({machine.code})</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="wcard-sub" style={{ marginBottom: "8px" }}>
          ماه {getMonthTitleFa(monthKey)} • روز {toFa(jDay)} ({dateKey})
        </div>
        <div className="form-grid cols-2">
          <div><label className="field-label">وضعیت</label>
            <select className="field-select" value={status} onChange={(e) => setStatus(e.target.value as "active" | "standby" | "breakdown" | "leave")}>
              <option value="active">فعال</option>
              <option value="standby">استندبای (ا)</option>
              <option value="leave">مرخصی / توقف مرخصی (مر)</option>
              <option value="breakdown">خراب (خ)</option>
            </select>
          </div>
          <div><label className="field-label">ساعت کارکرد</label>
            <input type="number" min={0} max={24} step={0.5} disabled={status !== "active"} className="field-input" value={hours} onChange={(e) => setHours(Number(e.target.value))} />
          </div>
          <div style={{ gridColumn: "1 / -1", display: "flex", gap: "10px", flexWrap: "wrap", fontSize: "11.5px" }}>
            <label><input type="checkbox" checked={stopNoWork} onChange={(e) => setStopNoWork(e.target.checked)} /> نبود کار</label>
            <label><input type="checkbox" checked={stopUnavailable} onChange={(e) => setStopUnavailable(e.target.checked)} /> نبود دستگاه</label>
            <label><input type="checkbox" checked={stopRepair} onChange={(e) => setStopRepair(e.target.checked)} /> تعمیرات</label>
            <label><input type="checkbox" checked={stopWeather} onChange={(e) => setStopWeather(e.target.checked)} /> شرایط جوی</label>
          </div>
          <div style={{ gridColumn: "1 / -1" }}><label className="field-label">توضیحات</label>
            <input className="field-input" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={save}>ذخیره</button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function EditMachineMonthlyMetaModal({
  machine,
  monthKey,
  existing,
  onClose,
  onSaved,
  onToast,
}: {
  machine: MachineDTO;
  monthKey: string;
  existing?: MachineMonthlyMetaDTO;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [unitRate, setUnitRate] = useState(
    existing?.unitRate != null ? String(existing.unitRate) : String(machine.unitRate || 0)
  );
  const [deduction, setDeduction] = useState(
    existing ? String(existing.deduction) : monthKey === "1405-08" ? String(machine.deduction || 0) : "0"
  );
  const [note, setNote] = useState(
    existing ? existing.note : monthKey === "1405-08" ? machine.monthNote || "" : ""
  );
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const res = await fetch(`/api/machines/${encodeURIComponent(machine.id)}/monthly-meta`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          monthKey,
          unitRate: Number(unitRate) || 0,
          deduction: Number(deduction) || 0,
          note,
        }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا", "warn");
      else {
        onToast(`نرخ و کسورات ${getMonthTitleFa(monthKey)} مستقل ذخیره شد.`, "ok");
        await onSaved();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box">
        <div className="modal-head">
          <span className="modal-title">نرخ و کسورات مستقل ماه {getMonthTitleFa(monthKey)}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="wcard-sub" style={{ marginBottom: "8px" }}>
          {machine.type} ({machine.code}) — تغییرات این فرم روی ماه‌های دیگر تأثیری نمی‌گذارد.
        </div>
        <div className="form-grid cols-2">
          <div><label className="field-label">{machine.category === "LIGHT" ? "نرخ روزانه (ریال)" : "نرخ ساعتی (ریال)"}</label>
            <input type="number" className="field-input" dir="ltr" value={unitRate} onChange={(e) => setUnitRate(e.target.value)} />
          </div>
          <div><label className="field-label">کسورات این ماه (ریال)</label>
            <input type="number" className="field-input" dir="ltr" value={deduction} onChange={(e) => setDeduction(e.target.value)} />
          </div>
          <div style={{ gridColumn: "1 / -1" }}><label className="field-label">توضیحات صورت‌وضعیت این ماه</label>
            <input className="field-input" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={save}>ذخیره مستقل ماه</button>
        </div>
      </div>
    </ModalBackdrop>
  );
}


export function UnlockRequestModal({
  unitId,
  dateKey,
  label,
  defaultScope,
  workers,
  defaultMinutes,
  onClose,
  onSubmitted,
  onToast,
}: {
  unitId: string;
  dateKey: string;
  label: string;
  defaultScope: "attendance" | "machinery";
  workers: WorkerDTO[];
  defaultMinutes?: number;
  onClose: () => void;
  onSubmitted: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [scope, setScope] = useState<"attendance" | "machinery">(defaultScope);
  const [requestMode, setRequestMode] = useState<"timed_unlock" | "direct_apply">("timed_unlock");
  const [targetAudience, setTargetAudience] = useState<"manager" | "hr_notify">("hr_notify");
  const [requestedMinutes, setRequestedMinutes] = useState<number>(defaultMinutes || 240);
  const [reason, setReason] = useState("");
  const [edits, setEdits] = useState<Record<string, { selected: boolean; status: string; overtime: number; note: string }>>({});
  const [busy, setBusy] = useState(false);

  const unitWorkers = workers.filter((w) => w.unitId === unitId && w.status !== "inactive");

  async function submit() {
    if (reason.trim().length < 3) {
      onToast("ذکر دلیل درخواست الزامی است.", "warn");
      return;
    }
    const proposedRecords = Object.entries(edits)
      .filter(([, v]) => v.selected)
      .map(([workerId, v]) => ({
        workerId,
        status: v.status,
        overtime: v.status === "absent" || v.status === "leave" ? 0 : Number(v.overtime) || 0,
        note: v.note || "",
      }));
    if (!proposedRecords.length) {
      onToast("حداقل یک نفر را برای ثبت کارکرد انتخاب کنید.", "warn");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/unlock-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unitId,
          dateKey,
          scope: "attendance",
          targetAudience: "hr_notify",
          requestMode: "direct_apply",
          requestedMinutes: 0,
          reason,
          proposedRecords,
        }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا در ارسال درخواست", "warn");
      else {
        onToast("لیست کارکرد برای بررسی و تأیید سرپرست کارگاه ارسال شد.", "ok");
        await onSubmitted();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box modal-wide">
        <div className="modal-head">
          <span className="modal-title">ثبت کارکرد روز قفل‌شده و ارسال برای سرپرست کارگاه — {label}</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="form-grid">
          <div>
            <label className="field-label">دلیل تأخیر یا اصلاح (الزامی) *</label>
            <textarea
              className="field-textarea"
              style={{ minHeight: "56px" }}
              placeholder="مثال: قطع آنتن در مسیر خط لوله / اصلاح مرخصی یا اضافه‌کاری جاافتاده..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>

        <div style={{ marginTop: "8px" }}>
          <div className="row-flex" style={{ marginBottom: "6px" }}>
            <span className="field-label" style={{ marginBottom: 0 }}>
              ثبت وضعیت نفرات ({toFa(unitWorkers.length)} نفر فعال واحد):
            </span>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: "3px 8px", fontSize: "11px" }}
              onClick={() => {
                const next: Record<string, { selected: boolean; status: string; overtime: number; note: string }> = {};
                unitWorkers.forEach((w) => {
                  const prev = edits[w.id];
                  next[w.id] = prev ? { ...prev, selected: true } : { selected: true, status: "present", overtime: 0, note: "" };
                });
                setEdits(next);
              }}
            >
              انتخاب همه نفرات
            </button>
          </div>
          <div style={{ maxHeight: "260px", overflowY: "auto", border: "1px solid var(--border)", borderRadius: "8px", padding: "6px", display: "flex", flexDirection: "column", gap: "5px" }}>
            {unitWorkers.map((w) => {
              const cur = edits[w.id] || { selected: false, status: "present", overtime: 0, note: "" };
              const otDisabled = cur.status === "absent" || cur.status === "leave";
              return (
                <div
                  key={w.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    flexWrap: "wrap",
                    fontSize: "11.5px",
                    padding: "4px 6px",
                    background: cur.selected ? "var(--mission-bg)" : undefined,
                    borderRadius: "6px",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={cur.selected}
                    onChange={(e) => setEdits({ ...edits, [w.id]: { ...cur, selected: e.target.checked } })}
                  />
                  <span style={{ minWidth: "145px", fontWeight: 600 }}>{w.fullName}</span>
                  {cur.selected && (
                    <>
                      <select
                        className="field-select"
                        style={{ width: "auto", padding: "2px 6px", fontSize: "11px" }}
                        value={cur.status}
                        onChange={(e) => setEdits({ ...edits, [w.id]: { ...cur, status: e.target.value } })}
                      >
                        <option value="present">حاضر</option>
                        <option value="leave">مرخصی</option>
                        <option value="absent">غایب</option>
                        <option value="mission">مأموریت</option>
                      </select>
                      <input
                        type="number"
                        min={0}
                        max={12}
                        disabled={otDisabled}
                        className="field-input"
                        style={{ width: "60px", padding: "2px 4px", fontSize: "11px" }}
                        placeholder="اض."
                        value={otDisabled ? 0 : cur.overtime}
                        onChange={(e) => setEdits({ ...edits, [w.id]: { ...cur, overtime: Number(e.target.value) || 0 } })}
                      />
                      <input
                        className="field-input"
                        style={{ flex: 1, minWidth: "110px", padding: "2px 6px", fontSize: "11px" }}
                        placeholder="توضیح"
                        value={cur.note}
                        onChange={(e) => setEdits({ ...edits, [w.id]: { ...cur, note: e.target.value } })}
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button type="button" className="btn-amber" disabled={busy} onClick={submit}>
            {busy ? "در حال ارسال..." : "ارسال برای تأیید سرپرست کارگاه"}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}


export function ExitMachineModal({
  machine,
  onClose,
  onSaved,
  onToast,
}: {
  machine: MachineDTO;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [exitDate, setExitDate] = useState(machine.exitDate || todayJalaliStr());
  const [exitReason, setExitReason] = useState(machine.exitReason || "تسویه حساب");
  const [busy, setBusy] = useState(false);

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box">
        <div className="modal-head">
          <span className="modal-title">کسر / تسویه دستگاه: {machine.type} ({machine.code})</span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="form-grid">
          <div>
            <label className="field-label">تاریخ تسویه / خروج (شمسی)</label>
            <div className="field-input" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "5px 8px" }}>
              <JalaliDatePicker value={exitDate} onChange={setExitDate} mode="jalali" title="تاریخ تسویه دستگاه" />
              <span style={{ fontSize: "11px", color: "var(--text-sec)" }}>{exitDate}</span>
            </div>
          </div>
          <div>
            <label className="field-label">علت تسویه / خروج</label>
            <select className="field-select" value={exitReason} onChange={(e) => setExitReason(e.target.value)}>
              <option>تسویه حساب</option>
              <option>پایان قرارداد</option>
              <option>خرابی / تعمیرات اساسی</option>
              <option>انتقال به پروژه دیگر</option>
              <option>لغو همکاری با موجر</option>
            </select>
          </div>
        </div>
        <div style={{ fontSize: "11px", color: "var(--text-sec)", marginTop: "8px" }}>
          با ثبت تسویه، این دستگاه از ثبت کارکرد روزانه مخفی می‌شود و در بخش تخصیص واحدها با رنگ قرمز نمایش داده خواهد شد. تمام سوابق قبلی محفوظ می‌مانند.
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button
            type="button"
            className="btn-danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await fetch(`/api/machines/${encodeURIComponent(machine.id)}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ status: "inactive", exitDate, exitReason }),
                });
                if (res.ok) {
                  onToast("دستگاه با موفقیت تسویه شد (سوابق حفظ شد).", "ok");
                  await onSaved();
                  onClose();
                } else {
                  const out = await res.json().catch(() => ({}));
                  onToast(out.error || "خطا در تسویه دستگاه.", "warn");
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "در حال ثبت..." : "تأیید تسویه دستگاه"}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function WorkerDeductionsModal({
  userRole,
  worker,
  monthKey,
  attendance,
  monthlyAdj,
  rateHistory,
  settings,
  customHolidays,
  onClose,
  onSaved,
  onToast,
}: {
  userRole?: string;
  worker: WorkerDTO;
  monthKey: string;
  attendance: AttendanceDTO[];
  monthlyAdj: WorkerMonthlyPayrollDTO | null;
  rateHistory?: WorkerRateHistoryDTO[];
  settings: SettingsDTO;
  customHolidays: CustomHolidayLite[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const [insurance, setInsurance] = useState<number>(Math.round(Number(monthlyAdj?.insuranceDeduction) || 0));
  const [suppIns, setSuppIns] = useState<number>(Math.round(Number(monthlyAdj?.supplementaryInsurance) || 0));
  const [advance, setAdvance] = useState<number>(Math.round(Number(monthlyAdj?.advanceDeduction) || 0));
  const [misc, setMisc] = useState<number>(Math.round(Number(monthlyAdj?.miscDeduction) || 0));
  const [bonus, setBonus] = useState<number>(Math.round(Number(monthlyAdj?.bonus) || 0));
  const [note, setNote] = useState<string>(monthlyAdj?.note || "");
  const [items, setItems] = useState<DeductionCustomItem[]>(() =>
    parseCustomDeductionItems(monthlyAdj?.deductionItemsJson)
  );
  const [busy, setBusy] = useState(false);

  const { jy, jm } = parseMonthKey(monthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const recs = attendance.filter((a) => a.workerId === worker.id && a.monthKey === monthKey);

  const preview = computeMordadPayrollRow({
    worker,
    recordsForMonth: recs,
    monthKey,
    daysInMonth: daysInM,
    settings,
    customHolidays,
    monthlyAdj: {
      workerId: worker.id,
      monthKey,
      entitledLeave: monthlyAdj?.entitledLeave || 0,
      sickLeave: monthlyAdj?.sickLeave || 0,
      insuranceDeduction: insurance,
      supplementaryInsurance: suppIns,
      advanceDeduction: advance,
      miscDeduction: misc,
      deductionItemsJson: JSON.stringify(items),
      bonus,
      note,
    },
    rateHistory,
  });

  async function save() {
    setBusy(true);
    try {
      const cleanedItems = items
        .map((it) => ({
          title: it.title.trim(),
          amount: Math.max(0, Math.round(Number(it.amount) || 0)),
          ...(it.locked ? { locked: true } : {}),
          ...(it.externalRef ? { externalRef: it.externalRef } : {}),
          ...(it.source ? { source: it.source } : {}),
          ...(it.manualOverride ? { manualOverride: true } : {}),
        }))
        .filter((it) => it.title.length > 0 || it.amount > 0);
      const res = await fetch("/api/payroll/monthly", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: worker.id,
          monthKey,
          insuranceDeduction: Math.max(0, Math.round(insurance || 0)),
          supplementaryInsurance: Math.max(0, Math.round(suppIns || 0)),
          advanceDeduction: Math.max(0, Math.round(advance || 0)),
          miscDeduction: Math.max(0, Math.round(misc || 0)),
          deductionItemsJson: JSON.stringify(cleanedItems),
          bonus: Math.max(0, Math.round(bonus || 0)),
          note: note.trim(),
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(out.error || "خطا در ذخیره کسورات", "warn");
      } else {
        onToast(`کسورات و خالص حقوق ${worker.fullName} با موفقیت ذخیره شد.`, "ok");
        await onSaved();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  const isManagerRole = userRole === "MANAGER" || userRole === "SITE_SUPERVISOR";
  const [moveTargets, setMoveTargets] = useState<Record<string, string>>({});
  const adjacentMonths = (() => {
    const [yStr, mStr] = monthKey.split("-");
    const y = Number(yStr) || 1405;
    const m = Number(mStr) || 10;
    const opts: string[] = [];
    for (let delta = -2; delta <= 3; delta++) {
      if (delta === 0) continue;
      let nm = m + delta;
      let ny = y;
      while (nm < 1) { nm += 12; ny -= 1; }
      while (nm > 12) { nm -= 12; ny += 1; }
      opts.push(`${ny}-${String(nm).padStart(2, "0")}`);
    }
    return opts;
  })();

  async function moveAdvanceMonth(it: { title: string; amount: number; externalRef?: string }) {
    if (!it.externalRef) return;
    const targetMk = moveTargets[it.externalRef] || adjacentMonths[2] || adjacentMonths[0];
    if (!targetMk || targetMk === monthKey) return;
    setBusy(true);
    try {
      const res = await fetch("/api/payroll/advance-override", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: worker.id,
          externalRef: it.externalRef,
          fromMonthKey: monthKey,
          toMonthKey: targetMk,
          amount: Math.max(0, Math.round(Number(it.amount) || 0)),
          title: it.title.trim(),
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(out.error || "خطا در انتقال مساعده به ماه دیگر", "warn");
      } else {
        setItems((prev) => prev.filter((x) => x.externalRef !== it.externalRef));
        onToast(`مساعده به ${getMonthTitleFa(targetMk)} منتقل شد (با حفظ تصمیم دستی مدیر).`, "ok");
        await onSaved();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box" style={{ maxWidth: "620px" }}>
        <div className="modal-head">
          <span className="modal-title">
            <Wallet size={16} /> ثبت کسورات و خالص دریافتی — {worker.fullName} ({getMonthTitleFa(monthKey)})
          </span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>

        {/* Live Gross / Deductions / Net Preview */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px", marginBottom: "12px" }}>
          <div style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", borderRadius: "10px", padding: "8px", textAlign: "center" }}>
            <div style={{ fontSize: "10.5px", color: "var(--text-sec)" }}>ناخالص دریافتی</div>
            <div dir="ltr" style={{ fontWeight: 800, fontSize: "13px" }}>{fmtRial(preview.grossPay)}</div>
          </div>
          <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "10px", padding: "8px", textAlign: "center", color: "#991b1b" }}>
            <div style={{ fontSize: "10.5px" }}>جمع کسورات</div>
            <div dir="ltr" style={{ fontWeight: 800, fontSize: "13px" }}>{fmtRial(preview.totalDeductions)}</div>
          </div>
          <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: "10px", padding: "8px", textAlign: "center", color: "#065f46" }}>
            <div style={{ fontSize: "10.5px" }}>خالص قابل پرداخت</div>
            <div dir="ltr" style={{ fontWeight: 900, fontSize: "13.5px" }}>{fmtRial(preview.netPay)}</div>
          </div>
        </div>

        <div className="form-grid cols-2">
          <div>
            <label className="field-label">بیمه (تأمین اجتماعی) — ریال</label>
            <input type="number" min={0} className="field-input" dir="ltr" value={insurance} onChange={(e) => setInsurance(Math.max(0, Number(e.target.value) || 0))} />
          </div>
          <div>
            <label className="field-label">بیمه تکمیلی — ریال</label>
            <input type="number" min={0} className="field-input" dir="ltr" value={suppIns} onChange={(e) => setSuppIns(Math.max(0, Number(e.target.value) || 0))} />
          </div>
          <div>
            <label className="field-label">مساعده — ریال</label>
            <input type="number" min={0} className="field-input" dir="ltr" value={advance} onChange={(e) => setAdvance(Math.max(0, Number(e.target.value) || 0))} />
          </div>
          <div>
            <label className="field-label">متفرقه (کسر عمومی) — ریال</label>
            <input type="number" min={0} className="field-input" dir="ltr" value={misc} onChange={(e) => setMisc(Math.max(0, Number(e.target.value) || 0))} />
          </div>
          <div>
            <label className="field-label">پاداش / سایر مزایا — ریال</label>
            <input type="number" min={0} className="field-input" dir="ltr" value={bonus} onChange={(e) => setBonus(Math.max(0, Number(e.target.value) || 0))} />
          </div>
          <div>
            <label className="field-label">توضیحات</label>
            <input className="field-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="یادداشت حقوقی..." />
          </div>
        </div>

        {/* Custom Dynamic Deduction Line Items */}
        <div style={{ marginTop: "12px", borderTop: "1px dashed var(--border)", paddingTop: "10px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
            <strong style={{ fontSize: "12px" }}>اقلام متفرقه دلخواه (قسط وام، جریمه، خسارت و...)</strong>
            <button
              type="button"
              className="micro-btn"
              onClick={() => setItems((prev) => [...prev, { title: "", amount: 0 }])}
            >
              <Plus size={11} /> افزودن قلم کسورات
            </button>
          </div>
          {items.length === 0 ? (
            <div style={{ fontSize: "11px", color: "var(--text-sec)" }}>قلم دلخواهی ثبت نشده است.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {items.map((it, idx) => {
                const isSynced = Boolean(it.locked || it.externalRef);
                const isLocked = isSynced && !isManagerRole;
                return (
                <div key={idx} style={{ display: "flex", flexDirection: "column", gap: "4px", background: isSynced ? "#fef3c7" : undefined, borderRadius: isSynced ? "8px" : undefined, padding: isSynced ? "6px" : undefined }}>
                  <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                    <input
                      className="field-input"
                      style={{ flex: 1, padding: "5px 8px", fontSize: "12px", background: isLocked ? "transparent" : "#fff", fontWeight: isSynced ? 700 : undefined }}
                      placeholder="عنوان (مثلاً قسط وام)"
                      value={it.title}
                      readOnly={isLocked}
                      disabled={isLocked}
                      onChange={(e) => setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)))}
                    />
                    <input
                      type="number"
                      min={0}
                      className="field-input"
                      dir="ltr"
                      style={{ width: "130px", padding: "5px 8px", fontSize: "12px", background: isLocked ? "transparent" : "#fff", fontWeight: isSynced ? 700 : undefined }}
                      placeholder="مبلغ (ریال)"
                      value={it.amount}
                      readOnly={isLocked}
                      disabled={isLocked}
                      onChange={(e) => setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, amount: Math.max(0, Number(e.target.value) || 0) } : r)))}
                    />
                    {isLocked ? (
                      <span className="badge warn" style={{ fontSize: "10px", whiteSpace: "nowrap" }} title="همگام‌سازی‌شده از سامانه انبار (فقط مدیر مجاز به ویرایش/انتقال است)">
                        🔒 قفل سیستمی
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="micro-btn"
                        style={{ color: "var(--absent)" }}
                        title={isSynced ? "حذف از این ماه (توسط مدیر)" : "حذف"}
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                  {isSynced && isManagerRole && it.externalRef && (
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", fontSize: "10.5px" }}>
                      <span className="badge ok" style={{ fontSize: "10px" }}>
                        🔓 ویرایش مدیر باز است {it.manualOverride ? "(تغییر دستی ثبت‌شده)" : ""}
                      </span>
                      <select
                        className="field-select"
                        style={{ padding: "2px 6px", fontSize: "10.5px", width: "auto" }}
                        value={moveTargets[it.externalRef] || adjacentMonths[2] || adjacentMonths[0]}
                        onChange={(e) => setMoveTargets((prev) => ({ ...prev, [it.externalRef!]: e.target.value }))}
                      >
                        {adjacentMonths.map((mk) => (
                          <option key={mk} value={mk}>انتقال به {getMonthTitleFa(mk)}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="micro-btn"
                        disabled={busy}
                        onClick={() => moveAdvanceMonth(it)}
                        style={{ fontWeight: 800, color: "#0369a1", borderColor: "#0369a1" }}
                      >
                        انتقال ماه
                      </button>
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>انصراف</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={save}>
            {busy ? "در حال ذخیره..." : "ذخیره کسورات و خالص دریافتی"}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
