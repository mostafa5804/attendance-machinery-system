"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Edit3,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import type { BootstrapResponse } from "@/lib/types";
import { g2j, jalaliStrToDateKey, pad2, toFa, todayJalaliStr } from "@/lib/jalali";
import { JalaliDatePicker } from "./JalaliDatePicker";
import { ModalBackdrop } from "./ModalBackdrop";

interface LeaveRequestRow {
  id: string;
  formNumber: string;
  workerId: string;
  unitId: string;
  fromDate: string;
  toDate: string;
  returnDate: string;
  requestedDays: number;
  requestedTravelDays: number;
  durationDays: number;
  leaveType: "ENTITLEMENT" | "UNPAID" | "WITH_REASON";
  reason: string;
  requestDate: string;
  hasEntitlement: boolean;
  monthlyQuotaUsed: number;
  usedBeforeDays: number;
  remainingBalance: number;
  substituteName: string;
  supervisorName: string;
  supervisorDecision: "APPROVED" | "REJECTED";
  supervisorApprovedDays: number | null;
  supervisorApprovedTravelDays: number | null;
  supervisorToDate: string;
  supervisorReturnDate: string;
  supervisorNote: string;
  supervisorDate: string;
  approverName: string;
  approverDecision: string;
  finalApprovedDays: number | null;
  finalApprovedTravelDays: number | null;
  finalFromDate: string;
  finalToDate: string;
  finalReturnDate: string;
  approverNote: string;
  approverDate: string;
  status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "CANCELLED";
  worker: { id: string; code: string; fullName: string; role: string; unitId: string };
  unit: { id: string; code: string; name: string; supervisorName: string };
}

interface PreviewData {
  fromDate: string;
  leaveStartDate?: string;
  toDate: string;
  travelDays: number;
  travelDaysPosition?: "START" | "END";
  travelStartDate: string;
  travelEndDate: string;
  returnDate: string;
  durationDays: number;
  monthlyQuota: number;
  quotaLabel?: string;
  quotaWorkDays?: number;
  quotaMonthDays?: number;
  usedBeforeDays: number;
  hasEntitlement: boolean;
  remainingBalance: number;
  conflicts: { dateKey: string; jalaliDate: string; status: string; totalHours: number }[];
}

const LEAVE_TYPE_FA: Record<string, string> = {
  ENTITLEMENT: "استحقاقی",
  UNPAID: "بدون حقوق",
  WITH_REASON: "با ذکر علت",
};

const STATUS_META: Record<string, { label: string; cls: string }> = {
  PENDING_APPROVAL: { label: "در انتظار تصویب", cls: "badge warn" },
  APPROVED: { label: "تصویب‌شده (اعمال در کارکرد)", cls: "badge ok" },
  REJECTED: { label: "ردشده", cls: "badge err" },
  CANCELLED: { label: "لغوشده", cls: "badge" },
};

function normalizeIntInput(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[^0-9]/g, "");
}

function parseOptionalInt(s: string): number | null {
  if (!s.trim()) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function clampOnBlur(s: string, min: number, max: number): string {
  const n = parseOptionalInt(s);
  if (n === null || n < min) return String(min);
  if (n > max) return String(max);
  return String(n);
}

function computeLocalRange(
  fromDate: string,
  days: number | null,
  travelDays: number | null = 0,
  position: "START" | "END" = "START"
): {
  leaveStartDate: string;
  toDate: string;
  travelStartDate: string;
  travelEndDate: string;
  returnDate: string;
} | null {
  if (days === null || !Number.isFinite(days) || days < 1 || days > 62) return null;
  const n = Math.round(days);
  const tr = Math.max(0, Math.min(15, Math.round(travelDays || 0)));
  if (!fromDate) return null;
  const dk = jalaliStrToDateKey(fromDate);
  if (!dk) return null;
  const baseMs = Date.parse(`${dk}T12:00:00Z`);
  const fmt = (delta: number) => {
    const d = new Date(baseMs + delta * 86_400_000);
    const [jy, jm, jd] = g2j(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    return `${jy}/${pad2(jm)}/${pad2(jd)}`;
  };
  if (tr > 0 && position === "START") {
    return {
      leaveStartDate: fmt(tr),
      toDate: fmt(tr + n - 1),
      travelStartDate: fmt(0),
      travelEndDate: fmt(tr - 1),
      returnDate: fmt(tr + n),
    };
  }
  return {
    leaveStartDate: fmt(0),
    toDate: fmt(n - 1),
    travelStartDate: tr > 0 ? fmt(n) : "",
    travelEndDate: tr > 0 ? fmt(n + tr - 1) : "",
    returnDate: fmt(n + tr),
  };
}

export function LeaveRequestsPanel({
  data,
  mode,
  onRefresh,
  onToast,
}: {
  data: BootstrapResponse;
  mode: "supervisor" | "executive";
  onRefresh: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
}) {
  const [list, setList] = useState<LeaveRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQ, setSearchQ] = useState("");
  const [busy, setBusy] = useState(false);

  const travelEnabled = Boolean(data.settings?.travelDaysEnabled);
  const travelPos: "START" | "END" =
    data.settings?.travelDaysPosition === "END" ? "END" : "START";

  const [modalMode, setModalMode] = useState<"create" | "edit" | "approve" | null>(null);
  const [activeRow, setActiveRow] = useState<LeaveRequestRow | null>(null);
  const [workerId, setWorkerId] = useState("");
  const [fromDate, setFromDate] = useState(() => todayJalaliStr());

  // String states so users can freely clear & type single/multi-digit Persian/English numbers
  const [requestedDaysStr, setRequestedDaysStr] = useState<string>("1");
  const [requestedTravelDaysStr, setRequestedTravelDaysStr] = useState<string>("0");
  const [supervisorApprovedDaysStr, setSupervisorApprovedDaysStr] = useState<string>("1");
  const [supervisorApprovedTravelDaysStr, setSupervisorApprovedTravelDaysStr] = useState<string>("0");
  const [supDaysTouched, setSupDaysTouched] = useState(false);
  const [supTravelTouched, setSupTravelTouched] = useState(false);
  const [finalFromDate, setFinalFromDate] = useState(() => todayJalaliStr());
  const [finalApprovedDaysStr, setFinalApprovedDaysStr] = useState<string>("1");
  const [finalApprovedTravelDaysStr, setFinalApprovedTravelDaysStr] = useState<string>("0");

  const [leaveType, setLeaveType] = useState<"ENTITLEMENT" | "UNPAID" | "WITH_REASON">("ENTITLEMENT");
  const [reason, setReason] = useState("");
  const [substituteName, setSubstituteName] = useState("");
  const [supervisorDecision, setSupervisorDecision] = useState<"APPROVED" | "REJECTED">("APPROVED");
  const [supervisorNote, setSupervisorNote] = useState("");
  const [approverNote, setApproverNote] = useState("");
  const [confirmConflicts, setConfirmConflicts] = useState(false);

  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [previewErr, setPreviewErr] = useState("");

  const requestedDaysNum = parseOptionalInt(requestedDaysStr);
  const requestedTravelNum = parseOptionalInt(requestedTravelDaysStr) ?? 0;
  const supDaysNum = parseOptionalInt(supervisorApprovedDaysStr);
  const supTravelNum = parseOptionalInt(supervisorApprovedTravelDaysStr) ?? 0;
  const finalDaysNum = parseOptionalInt(finalApprovedDaysStr);
  const finalTravelNum = parseOptionalInt(finalApprovedTravelDaysStr) ?? 0;

  const isExecutive =
    mode === "executive" || data.user.role === "MANAGER" || data.user.role === "SITE_SUPERVISOR";

  const selectableWorkers = useMemo(() => {
    const active = data.workers.filter((w) => w.status === "active");
    if (mode === "supervisor" && data.user.unitId) {
      return active.filter((w) => w.unitId === data.user.unitId);
    }
    return active;
  }, [data.workers, mode, data.user.unitId]);

  const selectedWorker = useMemo(
    () =>
      data.workers.find((w) => w.id === workerId) ||
      (activeRow ? { ...activeRow.worker, unitId: activeRow.unitId } : null),
    [data.workers, workerId, activeRow]
  );

  const selectedWorkerUnit = useMemo(
    () =>
      selectedWorker
        ? data.units.find((u) => u.id === selectedWorker.unitId) || activeRow?.unit || null
        : null,
    [data.units, selectedWorker, activeRow]
  );

  const reqRange = useMemo(
    () => computeLocalRange(fromDate, requestedDaysNum, travelEnabled ? requestedTravelNum : 0, travelPos),
    [fromDate, requestedDaysNum, requestedTravelNum, travelEnabled, travelPos]
  );
  const supRange = useMemo(
    () => computeLocalRange(fromDate, supDaysNum, travelEnabled ? supTravelNum : 0, travelPos),
    [fromDate, supDaysNum, supTravelNum, travelEnabled, travelPos]
  );
  const finalRange = useMemo(
    () =>
      computeLocalRange(
        finalFromDate || fromDate,
        finalDaysNum,
        travelEnabled ? finalTravelNum : 0,
        travelPos
      ),
    [finalFromDate, fromDate, finalDaysNum, finalTravelNum, travelEnabled, travelPos]
  );

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/leave-requests", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setList(Array.isArray(d.requests) ? d.requests : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const previewTargetFrom =
    modalMode === "approve" || (modalMode === "edit" && activeRow?.status === "APPROVED")
      ? finalFromDate || fromDate
      : fromDate;
  const previewTargetDays =
    modalMode === "approve" || (modalMode === "edit" && activeRow?.status === "APPROVED")
      ? finalDaysNum
      : supDaysNum;
  const previewTargetTravel = travelEnabled
    ? modalMode === "approve" || (modalMode === "edit" && activeRow?.status === "APPROVED")
      ? finalTravelNum
      : supTravelNum
    : 0;

  useEffect(() => {
    if (!modalMode || !workerId || !previewTargetFrom || !previewTargetDays || previewTargetDays < 1) {
      setPreview(null);
      setPreviewErr("");
      return;
    }
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          workerId,
          fromDate: previewTargetFrom,
          days: String(previewTargetDays),
          travelDays: String(previewTargetTravel),
          leaveType,
          ...(activeRow ? { excludeId: activeRow.id } : {}),
        });
        const res = await fetch(`/api/leave-requests/preview?${qs.toString()}`);
        const d = await res.json().catch(() => ({}));
        if (res.ok && d.preview) {
          setPreview(d.preview);
          setPreviewErr("");
        } else {
          setPreview(null);
          setPreviewErr(d.error || "خطا در محاسبه بازه");
        }
      } catch {
        setPreview(null);
      }
    }, 160);
    return () => clearTimeout(t);
  }, [modalMode, workerId, previewTargetFrom, previewTargetDays, previewTargetTravel, leaveType, activeRow]);

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return list.filter((r) => {
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.formNumber.toLowerCase().includes(q) ||
        r.worker.fullName.toLowerCase().includes(q) ||
        r.worker.code.toLowerCase().includes(q) ||
        r.unit.name.toLowerCase().includes(q)
      );
    });
  }, [list, statusFilter, searchQ]);

  const counts = useMemo(() => {
    const c = { ALL: list.length, PENDING_APPROVAL: 0, APPROVED: 0, REJECTED: 0, CANCELLED: 0 };
    for (const r of list) {
      if (r.status in c) c[r.status as keyof typeof c]++;
    }
    return c;
  }, [list]);

  function openCreate() {
    const today = todayJalaliStr();
    setActiveRow(null);
    setWorkerId(selectableWorkers[0]?.id || "");
    setFromDate(today);
    setRequestedDaysStr("1");
    setRequestedTravelDaysStr("0");
    setSupervisorApprovedDaysStr("1");
    setSupervisorApprovedTravelDaysStr("0");
    setSupDaysTouched(false);
    setSupTravelTouched(false);
    setFinalFromDate(today);
    setFinalApprovedDaysStr("1");
    setFinalApprovedTravelDaysStr("0");
    setLeaveType("ENTITLEMENT");
    setReason("");
    setSubstituteName("");
    setSupervisorDecision("APPROVED");
    setSupervisorNote("");
    setApproverNote("");
    setConfirmConflicts(false);
    setModalMode("create");
  }

  function openEditOrApprove(r: LeaveRequestRow, targetMode: "edit" | "approve") {
    const reqD = r.requestedDays > 0 ? r.requestedDays : Math.max(1, Math.round(r.durationDays));
    const supD = r.supervisorApprovedDays ?? reqD;
    const finD = r.finalApprovedDays ?? supD;
    const reqTr = r.requestedTravelDays || 0;
    const supTr = r.supervisorApprovedTravelDays ?? reqTr;
    const finTr = r.finalApprovedTravelDays ?? supTr;
    setActiveRow(r);
    setWorkerId(r.workerId);
    setFromDate(r.fromDate);
    setRequestedDaysStr(String(reqD));
    setRequestedTravelDaysStr(String(reqTr));
    setSupervisorApprovedDaysStr(String(supD));
    setSupervisorApprovedTravelDaysStr(String(supTr));
    setSupDaysTouched(true);
    setSupTravelTouched(true);
    setFinalFromDate(r.finalFromDate || r.fromDate);
    setFinalApprovedDaysStr(String(finD));
    setFinalApprovedTravelDaysStr(String(finTr));
    setLeaveType(r.leaveType);
    setReason(r.reason || "");
    setSubstituteName(r.substituteName || "");
    setSupervisorDecision(r.supervisorDecision || "APPROVED");
    setSupervisorNote(r.supervisorNote || "");
    setApproverNote(r.approverNote || "");
    setConfirmConflicts(false);
    setModalMode(targetMode);
  }

  async function handleSubmitModal(e: React.FormEvent) {
    e.preventDefault();
    if (!workerId) {
      onToast("لطفاً پرسنل را انتخاب کنید.", "warn");
      return;
    }
    const reqDays = parseOptionalInt(requestedDaysStr);
    const supDays = parseOptionalInt(supervisorApprovedDaysStr);
    const finDays = parseOptionalInt(finalApprovedDaysStr);
    const reqTr = parseOptionalInt(requestedTravelDaysStr) ?? 0;
    const supTr = parseOptionalInt(supervisorApprovedTravelDaysStr) ?? 0;
    const finTr = parseOptionalInt(finalApprovedTravelDaysStr) ?? 0;

    if (reqDays === null || reqDays < 1 || reqDays > 62) {
      onToast("تعداد روز مرخصی درخواستی باید بین ۱ تا ۶۲ روز باشد.", "warn");
      return;
    }
    if (supDays === null || supDays < 1 || supDays > 62) {
      onToast("تعداد روز تاییدشده سرپرست واحد باید بین ۱ تا ۶۲ روز باشد.", "warn");
      return;
    }
    if (isExecutive && modalMode !== "create" && (finDays === null || finDays < 1 || finDays > 62)) {
      onToast("تعداد روز تصویب نهایی باید بین ۱ تا ۶۲ روز باشد.", "warn");
      return;
    }
    if (travelEnabled && (reqTr < 0 || reqTr > 15 || supTr < 0 || supTr > 15 || finTr < 0 || finTr > 15)) {
      onToast("تعداد روز توراهی باید بین ۰ تا ۱۵ روز باشد.", "warn");
      return;
    }
    if (leaveType === "WITH_REASON" && !reason.trim()) {
      onToast("برای مرخصی با ذکر علت، نوشتن توضیحات الزامی است.", "warn");
      return;
    }

    setBusy(true);
    try {
      if (modalMode === "create") {
        const res = await fetch("/api/leave-requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workerId,
            fromDate,
            requestedDays: reqDays,
            supervisorApprovedDays: supDays,
            ...(travelEnabled
              ? { requestedTravelDays: reqTr, supervisorApprovedTravelDays: supTr }
              : {}),
            leaveType,
            reason,
            substituteName,
            supervisorDecision,
            supervisorNote,
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          onToast(d.error || "خطا در ثبت درخواست مرخصی.", "warn");
          return;
        }
        onToast(`درخواست مرخصی ${d.request.formNumber} ثبت شد و به کارتابل تصویب ارسال گردید.`, "ok");
        setModalMode(null);
        await Promise.all([loadList(), onRefresh()]);
        return;
      }

      if (activeRow) {
        const action = modalMode === "approve" ? "APPROVE" : "EDIT";
        const res = await fetch(`/api/leave-requests/${activeRow.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            fromDate,
            requestedDays: reqDays,
            supervisorApprovedDays: supDays,
            finalFromDate: finalFromDate || fromDate,
            finalApprovedDays: finDays ?? supDays,
            ...(travelEnabled
              ? {
                  requestedTravelDays: reqTr,
                  supervisorApprovedTravelDays: supTr,
                  finalApprovedTravelDays: finTr,
                }
              : {}),
            leaveType,
            reason,
            substituteName,
            supervisorDecision,
            supervisorNote,
            approverNote,
            confirmConflicts,
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (res.status === 409 && d.requiresConfirmation) {
          onToast("تداخل با کارکرد ثبت‌شده وجود دارد — لطفاً تیک تایید جایگزینی را فعال کنید.", "warn");
          return;
        }
        if (!res.ok) {
          onToast(d.error || "خطا در ذخیره تغییرات.", "warn");
          return;
        }
        onToast(
          action === "APPROVE"
            ? `حکم مرخصی ${activeRow.formNumber} با مدت نهایی ${toFa(finDays ?? supDays)} روز${
                travelEnabled && finTr > 0 ? ` + ${toFa(finTr)} روز توراهی` : ""
              } تصویب و اعمال شد.`
            : `تغییرات درخواست مرخصی ${activeRow.formNumber} ذخیره شد.`,
          "ok"
        );
        setModalMode(null);
        await Promise.all([loadList(), onRefresh()]);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReject(r: LeaveRequestRow) {
    const note = window.prompt(`علت رد درخواست مرخصی ${r.formNumber} (${r.worker.fullName}):`);
    if (note === null) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/leave-requests/${r.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REJECT", approverNote: note }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(d.error || "خطا در رد درخواست.", "warn");
      } else {
        onToast(`درخواست مرخصی ${r.formNumber} رد شد.`, "info");
        await Promise.all([loadList(), onRefresh()]);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelApproved(r: LeaveRequestRow) {
    if (
      !window.confirm(
        `آیا از لغو حکم مرخصی ${r.formNumber} (${r.worker.fullName}) و آزادسازی روزهای ثبت‌شده در کارکرد مطمئن هستید؟`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/leave-requests/${r.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CANCEL" }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(d.error || "خطا در لغو مرخصی.", "warn");
      } else {
        onToast(`مرخصی ${r.formNumber} لغو شد و روزهای آن در حضور و غیاب آزاد گردید.`, "ok");
        await Promise.all([loadList(), onRefresh()]);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(r: LeaveRequestRow) {
    if (!window.confirm(`آیا از حذف درخواست مرخصی ${r.formNumber} مطمئن هستید؟`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/leave-requests/${r.id}`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(d.error || "خطا در حذف درخواست.", "warn");
      } else {
        onToast(`درخواست ${r.formNumber} حذف شد.`, "ok");
        await Promise.all([loadList(), onRefresh()]);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <section className="card" style={{ padding: "12px 14px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <div>
            <h2 style={{ fontSize: "15px", fontWeight: 900, display: "flex", alignItems: "center", gap: "6px", margin: 0 }}>
              <CalendarDays size={18} />
              {mode === "supervisor" ? "درخواست و حکم مرخصی روزانه واحد (FM06)" : "کارتابل درخواست‌های مرخصی روزانه (FM06)"}
            </h2>
            <div style={{ fontSize: "11px", color: "var(--text-sec)", marginTop: "3px" }}>
              محاسبه تقویمی (با احتساب جمعه و تعطیلات رسمی) بر اساس تاریخ شروع + تعداد روز — ثبت مستقل تعداد روز در مراحل متقاضی، سرپرست واحد و تصویب‌کننده.
            </div>
          </div>
          <button
            type="button"
            className="btn-primary"
            style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px" }}
            onClick={openCreate}
          >
            <Plus size={15} />
            ثبت درخواست مرخصی جدید (FM06)
          </button>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", marginTop: "10px" }}>
          <input
            className="field-input"
            style={{ flex: 1, minWidth: "200px", fontSize: "12px" }}
            placeholder="جستجو با شماره سند، نام پرسنل، کد پرسنلی یا واحد..."
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
          />
          <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
            {[
              { id: "ALL", label: "همه" },
              { id: "PENDING_APPROVAL", label: "در انتظار تصویب" },
              { id: "APPROVED", label: "تصویب‌شده" },
              { id: "REJECTED", label: "ردشده" },
              { id: "CANCELLED", label: "لغوشده" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={statusFilter === f.id ? "btn-primary" : "btn-secondary"}
                style={{ padding: "5px 10px", fontSize: "11px" }}
                onClick={() => setStatusFilter(f.id)}
              >
                {f.label} ({toFa(counts[f.id as keyof typeof counts] ?? 0)})
              </button>
            ))}
          </div>
        </div>
      </section>

      {loading ? (
        <div className="card" style={{ padding: "28px", textAlign: "center", color: "var(--text-sec)", fontSize: "12px" }}>
          در حال بارگذاری درخواست‌های مرخصی...
        </div>
      ) : filtered.length === 0 ? (
        <div className="card" style={{ padding: "32px", textAlign: "center", color: "var(--text-sec)", fontSize: "12px" }}>
          هیچ درخواست مرخصی با این فیلتر ثبت نشده است.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {filtered.map((r) => {
            const st = STATUS_META[r.status] || { label: r.status, cls: "badge" };
            const canEdit = isExecutive || r.status === "PENDING_APPROVAL";
            const canDelete = isExecutive || r.status === "PENDING_APPROVAL";
            const reqD = r.requestedDays > 0 ? r.requestedDays : Math.round(r.durationDays);
            const supD = r.supervisorApprovedDays ?? reqD;
            const finD = r.finalApprovedDays;
            const activeTravel =
              r.status === "APPROVED"
                ? r.finalApprovedTravelDays || 0
                : r.supervisorApprovedTravelDays ?? r.requestedTravelDays ?? 0;
            const activeEnd = r.status === "APPROVED" && r.finalToDate ? r.finalToDate : r.supervisorToDate || r.toDate;
            const activeReturn =
              r.status === "APPROVED" && r.finalReturnDate
                ? r.finalReturnDate
                : r.supervisorReturnDate || r.returnDate;
            return (
              <div
                key={r.id}
                className="card"
                style={{
                  padding: "12px 14px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: "4px", flex: 1, minWidth: "240px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "13px" }}>{toFa(r.formNumber)}</strong>
                    <span className={st.cls} style={{ fontSize: "10.5px" }}>{st.label}</span>
                    <span className="badge info" style={{ fontSize: "10.5px" }}>
                      {LEAVE_TYPE_FA[r.leaveType] || r.leaveType}
                    </span>
                    <span className="badge" style={{ fontSize: "10.5px", fontWeight: 800 }}>
                      متقاضی: {toFa(reqD)} روز | سرپرست واحد: {toFa(supD)} روز
                      {finD !== null && finD !== undefined ? ` | تصویب نهایی: ${toFa(finD)} روز` : ""}
                    </span>
                    {activeTravel > 0 && (
                      <span className="badge warn" style={{ fontSize: "10.5px", fontWeight: 800 }}>
                        + {toFa(activeTravel)} روز توراهی
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: "12.5px", fontWeight: 700 }}>
                    {r.worker.fullName}{" "}
                    <span dir="ltr" style={{ fontSize: "11px", color: "var(--text-sec)", fontFamily: "monospace" }}>
                      ({r.worker.code})
                    </span>{" "}
                    — {r.worker.role} • واحد: {r.unit.name}
                  </div>
                  <div style={{ fontSize: "11.5px", color: "var(--text-sec)" }}>
                    شروع: <strong>{toFa(r.status === "APPROVED" && r.finalFromDate ? r.finalFromDate : r.fromDate)}</strong> •{" "}
                    پایان مرخصی: <strong>{toFa(activeEnd)}</strong>
                    {activeReturn ? (
                      <>
                        {" "}• حضور در کارگاه: <strong style={{ color: "var(--present)" }}>{toFa(activeReturn)}</strong>
                      </>
                    ) : null}
                  </div>
                  {r.reason && (
                    <div style={{ fontSize: "11px", color: "var(--text-sec)" }}>
                      توضیح / علت: {r.reason}
                    </div>
                  )}
                  {r.approverName && (
                    <div style={{ fontSize: "11px", color: "var(--text-sec)" }}>
                      تصویب‌کننده: <strong>{r.approverName}</strong> ({toFa(r.approverDate)})
                      {r.approverNote ? ` — ${r.approverNote}` : ""}
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                  {isExecutive && r.status === "PENDING_APPROVAL" && (
                    <>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ padding: "5px 10px", fontSize: "11.5px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                        disabled={busy}
                        onClick={() => openEditOrApprove(r, "approve")}
                      >
                        <CheckCircle2 size={13} /> بررسی و تصویب
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "5px 10px", fontSize: "11.5px", color: "var(--absent)", display: "inline-flex", alignItems: "center", gap: "4px" }}
                        disabled={busy}
                        onClick={() => handleReject(r)}
                      >
                        <XCircle size={13} /> رد
                      </button>
                    </>
                  )}
                  {isExecutive && r.status === "APPROVED" && (
                    <button
                      type="button"
                      className="btn-amber"
                      style={{ padding: "5px 10px", fontSize: "11.5px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                      disabled={busy}
                      onClick={() => handleCancelApproved(r)}
                    >
                      <RotateCcw size={13} /> لغو مرخصی
                    </button>
                  )}
                  <a
                    href={`/leave-requests/${r.id}/print`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary"
                    style={{ padding: "5px 10px", fontSize: "11.5px", display: "inline-flex", alignItems: "center", gap: "4px", textDecoration: "none" }}
                  >
                    <Printer size={13} /> چاپ FM06
                  </a>
                  {canEdit && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "5px 9px", fontSize: "11.5px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                      disabled={busy}
                      onClick={() => openEditOrApprove(r, "edit")}
                    >
                      <Edit3 size={13} /> ویرایش
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "5px 9px", fontSize: "11.5px", color: "var(--absent)", display: "inline-flex", alignItems: "center", gap: "4px" }}
                      disabled={busy}
                      onClick={() => handleDelete(r)}
                    >
                      <Trash2 size={13} /> حذف
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalMode && (
        <ModalBackdrop onClose={() => setModalMode(null)} closeOnBackdrop={false}>
          <form onSubmit={handleSubmitModal} className="modal-box" style={{ maxWidth: "680px", maxHeight: "92vh", overflowY: "auto" }}>
            <div className="modal-head">
              <span className="modal-title">
                <CalendarDays size={16} />
                {modalMode === "create"
                  ? "ثبت درخواست مرخصی روزانه (FM06)"
                  : modalMode === "approve"
                  ? `بررسی، ویرایش و تصویب حکم مرخصی (${activeRow?.formNumber})`
                  : `ویرایش درخواست مرخصی (${activeRow?.formNumber})`}
              </span>
              <button type="button" className="modal-close" onClick={() => setModalMode(null)}>
                <X size={16} />
              </button>
            </div>

            {/* Sections 1-4 */}
            <div className="form-grid cols-2" style={{ gap: "10px", marginBottom: "10px" }}>
              <div style={{ gridColumn: "1 / -1" }}>
                <label className="field-label">۱- نام و نام خانوادگی متقاضی *</label>
                {modalMode === "create" ? (
                  <select
                    className="field-select"
                    value={workerId}
                    onChange={(e) => setWorkerId(e.target.value)}
                    required
                  >
                    <option value="">-- انتخاب پرسنل --</option>
                    {selectableWorkers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.fullName} ({w.code}) — {w.role}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input className="field-input" value={selectedWorker?.fullName || ""} disabled />
                )}
              </div>
              <div>
                <label className="field-label">۲- کد پرسنلی (خودکار)</label>
                <input className="field-input" dir="ltr" value={selectedWorker?.code || "—"} disabled />
              </div>
              <div>
                <label className="field-label">۳- عنوان شغل / ۴- واحد (خودکار)</label>
                <input
                  className="field-input"
                  value={`${selectedWorker?.role || "—"} • ${selectedWorkerUnit?.name || "—"}`}
                  disabled
                />
              </div>
            </div>

            {/* Stage 1: Sections 5-6 (Applicant) */}
            <div style={{ padding: "10px 12px", borderRadius: "12px", border: "1px solid var(--border)", background: "var(--surface-muted)", marginBottom: "10px" }}>
              <div style={{ fontSize: "12px", fontWeight: 900, marginBottom: "8px" }}>
                بند ۵ و ۶ — درخواست متقاضی (با احتساب جمعه و تعطیلات رسمی)
              </div>
              <div className="form-grid cols-2" style={{ gap: "10px" }}>
                <div>
                  <label className="field-label">تاریخ شروع مرخصی (اولین روز غیبت) *</label>
                  <JalaliDatePicker
                    mode="jalali"
                    value={fromDate}
                    onChange={(val) => {
                      setFromDate(val);
                      if (modalMode === "create") setFinalFromDate(val);
                    }}
                    title="تاریخ شروع مرخصی"
                  />
                </div>
                <div>
                  <label className="field-label">تعداد روز مرخصی درخواستی *</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    className="field-input"
                    value={requestedDaysStr}
                    placeholder="مثلاً 6"
                    onChange={(e) => {
                      const clean = normalizeIntInput(e.target.value);
                      setRequestedDaysStr(clean);
                      if (!supDaysTouched) {
                        setSupervisorApprovedDaysStr(clean);
                        setFinalApprovedDaysStr(clean);
                      }
                    }}
                    onBlur={() => {
                      const clamped = clampOnBlur(requestedDaysStr, 1, 62);
                      setRequestedDaysStr(clamped);
                      if (!supDaysTouched) {
                        setSupervisorApprovedDaysStr(clamped);
                        setFinalApprovedDaysStr(clamped);
                      }
                    }}
                  />
                </div>
                {travelEnabled && (
                  <div>
                    <label className="field-label">
                      تعداد روز توراهی ({travelPos === "START" ? "ابتدای مرخصی" : "انتهای مرخصی"})
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      className="field-input"
                      value={requestedTravelDaysStr}
                      placeholder="0"
                      onChange={(e) => {
                        const clean = normalizeIntInput(e.target.value);
                        setRequestedTravelDaysStr(clean);
                        if (!supTravelTouched) {
                          setSupervisorApprovedTravelDaysStr(clean);
                          setFinalApprovedTravelDaysStr(clean);
                        }
                      }}
                      onBlur={() => {
                        const clamped = clampOnBlur(requestedTravelDaysStr, 0, 15);
                        setRequestedTravelDaysStr(clamped);
                        if (!supTravelTouched) {
                          setSupervisorApprovedTravelDaysStr(clamped);
                          setFinalApprovedTravelDaysStr(clamped);
                        }
                      }}
                    />
                  </div>
                )}
              </div>
              {reqRange && requestedDaysNum !== null && (
                <div style={{ marginTop: "8px", fontSize: "11.5px", fontWeight: 700, display: "flex", gap: "12px", flexWrap: "wrap" }}>
                  {travelEnabled && requestedTravelNum > 0 && travelPos === "START" && (
                    <span style={{ color: "#b45309" }}>
                      توراهی (ابتدا): {toFa(requestedTravelNum)} روز ({toFa(reqRange.travelStartDate)} تا {toFa(reqRange.travelEndDate)})
                    </span>
                  )}
                  <span>مرخصی: از <strong>{toFa(reqRange.leaveStartDate)}</strong> تا پایان <strong>{toFa(reqRange.toDate)}</strong> ({toFa(requestedDaysNum)} روز)</span>
                  {travelEnabled && requestedTravelNum > 0 && travelPos === "END" && (
                    <span style={{ color: "#b45309" }}>
                      توراهی (انتها): {toFa(requestedTravelNum)} روز ({toFa(reqRange.travelStartDate)} تا {toFa(reqRange.travelEndDate)})
                    </span>
                  )}
                  <span style={{ color: "var(--present)" }}>
                    تاریخ حضور در کارگاه: <strong>{toFa(reqRange.returnDate)}</strong>
                  </span>
                </div>
              )}
            </div>

            {/* Section 7: Leave Type */}
            <div style={{ marginBottom: "10px" }}>
              <label className="field-label">۷- نوع مرخصی *</label>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {(["ENTITLEMENT", "UNPAID", "WITH_REASON"] as const).map((t) => (
                  <label
                    key={t}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "6px 12px",
                      borderRadius: "10px",
                      border: leaveType === t ? "2px solid var(--primary)" : "1px solid var(--border)",
                      background: leaveType === t ? "var(--surface-muted)" : "transparent",
                      fontSize: "12px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="radio"
                      name="leaveType"
                      checked={leaveType === t}
                      onChange={() => setLeaveType(t)}
                    />
                    {LEAVE_TYPE_FA[t]}
                  </label>
                ))}
              </div>
              {(leaveType === "WITH_REASON" || reason) && (
                <div style={{ marginTop: "8px" }}>
                  <label className="field-label">
                    توضیحات / علت مرخصی {leaveType === "WITH_REASON" ? "*" : "(اختیاری)"}
                  </label>
                  <input
                    className="field-input"
                    required={leaveType === "WITH_REASON"}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="علت درخواست مرخصی را بنویسید..."
                  />
                </div>
              )}
            </div>

            {/* Stage 2: Section 10 (Unit Supervisor) */}
            <div style={{ padding: "10px 12px", borderRadius: "12px", border: "1px solid #bae6fd", background: "#f0f9ff", marginBottom: "10px" }}>
              <div style={{ fontSize: "12px", fontWeight: 900, color: "#0369a1", marginBottom: "8px" }}>
                بند ۱۰ — نظر و تعداد روز تاییدشده سرپرست واحد
              </div>
              <div className="form-grid cols-2" style={{ gap: "10px" }}>
                <div>
                  <label className="field-label">تعداد روز مرخصی تاییدشده سرپرست واحد *</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    className="field-input"
                    value={supervisorApprovedDaysStr}
                    placeholder="مثلاً 7"
                    onChange={(e) => {
                      const clean = normalizeIntInput(e.target.value);
                      setSupDaysTouched(true);
                      setSupervisorApprovedDaysStr(clean);
                      if (modalMode === "create") setFinalApprovedDaysStr(clean);
                    }}
                    onBlur={() => {
                      const clamped = clampOnBlur(supervisorApprovedDaysStr, 1, 62);
                      setSupervisorApprovedDaysStr(clamped);
                      if (modalMode === "create") setFinalApprovedDaysStr(clamped);
                    }}
                  />
                </div>
                {travelEnabled && (
                  <div>
                    <label className="field-label">تعداد روز توراهی سرپرست واحد</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      className="field-input"
                      value={supervisorApprovedTravelDaysStr}
                      placeholder="0"
                      onChange={(e) => {
                        const clean = normalizeIntInput(e.target.value);
                        setSupTravelTouched(true);
                        setSupervisorApprovedTravelDaysStr(clean);
                        if (modalMode === "create") setFinalApprovedTravelDaysStr(clean);
                      }}
                      onBlur={() => {
                        const clamped = clampOnBlur(supervisorApprovedTravelDaysStr, 0, 15);
                        setSupervisorApprovedTravelDaysStr(clamped);
                        if (modalMode === "create") setFinalApprovedTravelDaysStr(clamped);
                      }}
                    />
                  </div>
                )}
                <div>
                  <label className="field-label">اظهار نظر سرپرست واحد</label>
                  <select
                    className="field-select"
                    value={supervisorDecision}
                    onChange={(e) => setSupervisorDecision(e.target.value as "APPROVED" | "REJECTED")}
                  >
                    <option value="APPROVED">موافقت می‌شود</option>
                    <option value="REJECTED">موافقت نمی‌شود</option>
                  </select>
                </div>
              </div>
              {supRange && supDaysNum !== null && (
                <div style={{ marginTop: "6px", fontSize: "11.5px", fontWeight: 700, color: "#0c4a6e", display: "flex", gap: "12px", flexWrap: "wrap" }}>
                  <span>بازه سرپرست: از <strong>{toFa(supRange.leaveStartDate)}</strong> تا <strong>{toFa(supRange.toDate)}</strong> ({toFa(supDaysNum)} روز)</span>
                  {travelEnabled && supTravelNum > 0 && (
                    <span>+ {toFa(supTravelNum)} روز توراهی ({travelPos === "START" ? "ابتدا" : "انتها"}: {toFa(supRange.travelStartDate)} تا {toFa(supRange.travelEndDate)})</span>
                  )}
                  <span>حضور در کارگاه: <strong>{toFa(supRange.returnDate)}</strong></span>
                </div>
              )}
              {supervisorDecision === "REJECTED" && (
                <div style={{ marginTop: "8px" }}>
                  <label className="field-label">علت عدم موافقت سرپرست</label>
                  <input
                    className="field-input"
                    value={supervisorNote}
                    onChange={(e) => setSupervisorNote(e.target.value)}
                    placeholder="علت عدم موافقت..."
                  />
                </div>
              )}
            </div>

            {/* Stage 3: Section 11 (Final Approver) */}
            {isExecutive && modalMode !== "create" && (
              <div style={{ padding: "10px 12px", borderRadius: "12px", border: "1px solid #a7f3d0", background: "#ecfdf5", marginBottom: "10px" }}>
                <div style={{ fontSize: "12px", fontWeight: 900, color: "#065f46", marginBottom: "8px" }}>
                  بند ۱۱ — تصویب نهایی سرپرست کارگاه / مدیر (ملاک اعمال کارکرد و ناهار)
                </div>
                <div className="form-grid cols-2" style={{ gap: "10px" }}>
                  <div>
                    <label className="field-label">تاریخ شروع نهایی</label>
                    <JalaliDatePicker
                      mode="jalali"
                      value={finalFromDate || fromDate}
                      onChange={setFinalFromDate}
                      title="تاریخ شروع تصویب نهایی"
                    />
                  </div>
                  <div>
                    <label className="field-label">تعداد روز مرخصی تصویب نهایی *</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      className="field-input"
                      value={finalApprovedDaysStr}
                      placeholder="مثلاً 6"
                      onChange={(e) => setFinalApprovedDaysStr(normalizeIntInput(e.target.value))}
                      onBlur={() => setFinalApprovedDaysStr(clampOnBlur(finalApprovedDaysStr, 1, 62))}
                    />
                  </div>
                  {travelEnabled && (
                    <div>
                      <label className="field-label">تعداد روز توراهی تصویب نهایی</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        className="field-input"
                        value={finalApprovedTravelDaysStr}
                        placeholder="0"
                        onChange={(e) => setFinalApprovedTravelDaysStr(normalizeIntInput(e.target.value))}
                        onBlur={() => setFinalApprovedTravelDaysStr(clampOnBlur(finalApprovedTravelDaysStr, 0, 15))}
                      />
                    </div>
                  )}
                  <div style={{ gridColumn: travelEnabled ? undefined : "1 / -1" }}>
                    <label className="field-label">یادداشت تصویب‌کننده (اختیاری)</label>
                    <input
                      className="field-input"
                      value={approverNote}
                      onChange={(e) => setApproverNote(e.target.value)}
                      placeholder="یادداشت تصویب‌کننده..."
                    />
                  </div>
                </div>
                {finalRange && finalDaysNum !== null && (
                  <div style={{ marginTop: "6px", fontSize: "11.5px", fontWeight: 800, color: "#065f46", display: "flex", gap: "12px", flexWrap: "wrap" }}>
                    <span>مرخصی نهایی: از <strong>{toFa(finalRange.leaveStartDate)}</strong> تا <strong>{toFa(finalRange.toDate)}</strong> ({toFa(finalDaysNum)} روز)</span>
                    {travelEnabled && finalTravelNum > 0 && (
                      <span>توراهی ({travelPos === "START" ? "ابتدا" : "انتها"} — حضور بدون ناهار): {toFa(finalTravelNum)} روز ({toFa(finalRange.travelStartDate)} تا {toFa(finalRange.travelEndDate)})</span>
                    )}
                    <span>حضور در کارگاه: <strong>{toFa(finalRange.returnDate)}</strong></span>
                  </div>
                )}
              </div>
            )}

            {/* Section 8 Auto HR Preview */}
            {previewErr ? (
              <div style={{ padding: "8px 10px", borderRadius: "10px", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: "11.5px", marginBottom: "10px" }}>
                {previewErr}
              </div>
            ) : preview ? (
              <div style={{ padding: "8px 12px", borderRadius: "10px", background: "var(--surface-muted)", border: "1px solid var(--border)", fontSize: "11.5px", marginBottom: "10px" }}>
                <strong>۸- کارگزینی:</strong>{" "}
                <span style={{ color: "var(--primary)", fontWeight: 800 }}>
                  {preview.quotaLabel || `سهمیه ماهانه: ${toFa(preview.monthlyQuota)} روز`}
                </span>{" "}
                | مصرف قبلی {toFa(preview.usedBeforeDays)} روز | وضعیت:{" "}
                <strong style={{ color: preview.hasEntitlement ? "var(--present)" : "var(--absent)" }}>
                  {preview.hasEntitlement ? "استحقاق دارد ✓" : "استحقاق ندارد ✗"}
                </strong>{" "}
                — مانده پس از مرخصی: <strong>{toFa(preview.remainingBalance)} روز</strong>
              </div>
            ) : null}

            {preview && preview.conflicts.length > 0 && (
              <div style={{ padding: "10px 12px", borderRadius: "12px", background: "#fffbeb", border: "1px solid #f59e0b", color: "#92400e", fontSize: "11.5px", marginBottom: "10px" }}>
                <div style={{ fontWeight: 800, display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
                  <AlertTriangle size={15} />
                  هشدار تداخل با حضور و غیاب ثبت‌شده ({toFa(preview.conflicts.length)} روز):
                </div>
                <div style={{ marginBottom: "6px" }}>
                  {preview.conflicts
                    .map((c) => `${toFa(c.jalaliDate)} (${c.status === "present" ? `حاضر ${toFa(c.totalHours)} ساعت` : c.status})`)
                    .join("، ")}
                </div>
                {(modalMode === "approve" || (modalMode === "edit" && activeRow?.status === "APPROVED")) && (
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 800, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={confirmConflicts}
                      onChange={(e) => setConfirmConflicts(e.target.checked)}
                    />
                    با آگاهی از تداخل فوق، روزهای مذکور روی «م» (مرخصی) جایگزین شوند.
                  </label>
                )}
              </div>
            )}

            <div style={{ marginBottom: "12px" }}>
              <label className="field-label">۹- جانشین (اختیاری — در چاپ خالی می‌ماند اگر پر نشود)</label>
              <input
                className="field-input"
                value={substituteName}
                onChange={(e) => setSubstituteName(e.target.value)}
                placeholder="اختیاری..."
              />
            </div>

            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setModalMode(null)}>
                انصراف
              </button>
              <button
                type="submit"
                className="btn-primary"
                disabled={
                  busy ||
                  Boolean(previewErr) ||
                  ((modalMode === "approve" || (modalMode === "edit" && activeRow?.status === "APPROVED")) &&
                    Boolean(preview && preview.conflicts.length > 0 && !confirmConflicts))
                }
              >
                {busy
                  ? "در حال ثبت..."
                  : modalMode === "create"
                  ? "ثبت درخواست مرخصی"
                  : modalMode === "approve"
                  ? `تصویب نهایی (${toFa(finalDaysNum ?? supDaysNum ?? 1)} روز${travelEnabled && finalTravelNum > 0 ? ` + ${toFa(finalTravelNum)} توراهی` : ""})`
                  : "ذخیره تغییرات"}
              </button>
            </div>
          </form>
        </ModalBackdrop>
      )}
    </div>
  );
}
