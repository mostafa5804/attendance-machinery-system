"use client";

import React, { useState } from "react";
import { Check, MessageSquare, Send, X } from "lucide-react";
import { formatDateTimeFa, getMonthTitleFa, toFa } from "@/lib/jalali";
import type { AttendanceCommentDTO, WorkerDTO } from "@/lib/types";
import { ModalBackdrop } from "./ModalBackdrop";

const STATUS_FA: Record<string, string> = {
  present: "حاضر",
  absent: "غایب",
  leave: "مرخصی",
  mission: "مأموریت",
};

const APPLY_BADGE: Record<string, { label: string; cls: string }> = {
  pending: { label: "در انتظار بررسی", cls: "warn" },
  applied: { label: "اعمال شد ✓", cls: "ok" },
  rejected: { label: "اعمال نشد", cls: "err" },
};

export function AttendanceCellCommentsModal({
  worker,
  monthKey,
  jDay,
  dateKey,
  comments,
  canReview,
  canApplyToAttendance,
  onClose,
  onSaved,
  onToast,
}: {
  worker: WorkerDTO;
  monthKey: string;
  jDay: number;
  dateKey: string;
  comments: AttendanceCommentDTO[];
  canReview: boolean;
  canApplyToAttendance: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
}) {
  const [body, setBody] = useState("");
  const [suggestedStatus, setSuggestedStatus] = useState<"" | "present" | "absent" | "leave" | "mission">("");
  const [suggestedOvertime, setSuggestedOvertime] = useState<number>(0);
  const [busy, setBusy] = useState(false);

  const cellComments = comments.filter(
    (c) => c.workerId === worker.id && c.monthKey === monthKey && c.jDay === jDay
  );

  async function addComment() {
    if (!body.trim()) {
      onToast("متن یادداشت/کامنت را وارد کنید.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/attendance/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: worker.id,
          monthKey,
          jDay,
          dateKey,
          body: body.trim(),
          suggestedStatus,
          suggestedOvertime: suggestedStatus === "present" || suggestedStatus === "mission" ? suggestedOvertime : null,
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) onToast(out.error || "خطا در ثبت کامنت", "warn");
      else {
        onToast("کامنت ثبت شد و اعلان برای سرپرست ارسال گردید.", "ok");
        setBody("");
        setSuggestedStatus("");
        setSuggestedOvertime(0);
        await onSaved();
      }
    } finally {
      setBusy(false);
    }
  }

  async function updateApplyStatus(commentId: string, applyStatus: "applied" | "rejected" | "pending", applyToAttendance: boolean) {
    setBusy(true);
    try {
      const res = await fetch(`/api/attendance/comments/${encodeURIComponent(commentId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applyStatus, applyToAttendance }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) onToast(out.error || "خطا در تغییر وضعیت", "warn");
      else {
        onToast(
          out.appliedToAttendance
            ? "کامنت تأیید و تغییر مستقیماً روی کارکرد و لیست حقوق اعمال شد."
            : "وضعیت بررسی کامنت ثبت شد.",
          "ok"
        );
        await onSaved();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box" style={{ maxWidth: "560px" }}>
        <div className="modal-head">
          <span className="modal-title">
            <MessageSquare size={15} /> کامنت کارکرد — {worker.fullName} (روز {toFa(jDay)} {getMonthTitleFa(monthKey)})
          </span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "7px", maxHeight: "260px", overflowY: "auto", marginBottom: "12px" }}>
          {cellComments.length === 0 ? (
            <div style={{ textAlign: "center", padding: "14px", fontSize: "12px", color: "var(--text-sec)" }}>
              هنوز کامنتی برای این روز و این نفر ثبت نشده است.
            </div>
          ) : (
            cellComments.map((c) => {
              const b = APPLY_BADGE[c.applyStatus] || APPLY_BADGE.pending;
              return (
                <div key={c.id} style={{ border: "1px solid var(--border)", borderRadius: "10px", padding: "9px 11px", background: "var(--surface-muted)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                    <strong style={{ fontSize: "12px" }}>{c.authorName}</strong>
                    <span className={`badge ${b.cls}`} style={{ fontSize: "10px" }}>{b.label}</span>
                  </div>
                  <div style={{ fontSize: "12px", marginTop: "4px" }}>{c.body}</div>
                  {c.suggestedStatus && (
                    <div style={{ fontSize: "11px", color: "#0369a1", fontWeight: 700, marginTop: "4px" }}>
                      پیشنهاد اصلاح: {STATUS_FA[c.suggestedStatus] || c.suggestedStatus}
                      {c.suggestedOvertime ? ` (+${toFa(c.suggestedOvertime)} س اضافه‌کاری)` : ""}
                    </div>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px", marginTop: "6px" }}>
                    <span style={{ fontSize: "10px", color: "var(--text-sec)" }}>
                      {formatDateTimeFa(c.createdAt)}
                      {c.reviewedBy ? ` · بررسی: ${c.reviewedBy}` : ""}
                    </span>
                    {canReview && (
                      <div style={{ display: "flex", gap: "4px" }}>
                        {canApplyToAttendance && c.applyStatus !== "applied" && (
                          <button
                            type="button"
                            className="micro-btn"
                            style={{ background: "#ecfdf5", color: "#047857" }}
                            disabled={busy}
                            onClick={() => updateApplyStatus(c.id, "applied", Boolean(c.suggestedStatus))}
                          >
                            <Check size={11} /> {c.suggestedStatus ? "اعمال روی کارکرد و حقوق" : "اعمال شود"}
                          </button>
                        )}
                        {c.applyStatus !== "rejected" && (
                          <button
                            type="button"
                            className="micro-btn"
                            style={{ color: "var(--absent)" }}
                            disabled={busy}
                            onClick={() => updateApplyStatus(c.id, "rejected", false)}
                          >
                            اعمال نشد
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div style={{ borderTop: "1px dashed var(--border)", paddingTop: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
          <div className="form-grid cols-2">
            <div>
              <label className="field-label">پیشنهاد وضعیت اصلاحی (اختیاری)</label>
              <select className="field-select" value={suggestedStatus} onChange={(e) => setSuggestedStatus(e.target.value as "" | "present" | "absent" | "leave" | "mission")}>
                <option value="">فقط یادداشت متنی</option>
                <option value="present">حاضر (۱۰ ساعت)</option>
                <option value="leave">مرخصی</option>
                <option value="absent">غایب</option>
                <option value="mission">مأموریت</option>
              </select>
            </div>
            {(suggestedStatus === "present" || suggestedStatus === "mission") && (
              <div>
                <label className="field-label">اضافه‌کاری پیشنهادی (ساعت)</label>
                <input type="number" min={0} max={12} className="field-input" value={suggestedOvertime} onChange={(e) => setSuggestedOvertime(Math.max(0, Number(e.target.value) || 0))} />
              </div>
            )}
          </div>
          <div>
            <label className="field-label">متن کامنت / توضیح *</label>
            <textarea
              className="field-input"
              rows={2}
              placeholder="مثال: این نیرو در کارگاه حضور داشته، به اشتباه مرخصی ثبت شده است..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>بستن</button>
            <button type="button" className="btn-primary" disabled={busy} onClick={addComment}>
              <Send size={13} /> ثبت کامنت و ارسال اعلان
            </button>
          </div>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function MonthlyCommentsReviewPanel({
  comments,
  workers,
  monthKey,
  canApplyToAttendance,
  onRefresh,
  onToast,
}: {
  comments: AttendanceCommentDTO[];
  workers: { id: string; fullName: string; code: string }[];
  monthKey: string;
  canApplyToAttendance: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
}) {
  const [filter, setFilter] = useState<"pending" | "all" | "applied">("pending");
  const [busyId, setBusyId] = useState<string | null>(null);
  const wMap = new Map(workers.map((w) => [w.id, w]));

  const monthComments = comments.filter((c) => c.monthKey === monthKey);
  const list = monthComments.filter((c) => (filter === "all" ? true : c.applyStatus === filter));
  const pendingCount = monthComments.filter((c) => c.applyStatus === "pending").length;

  if (monthComments.length === 0) return null;

  async function handleAction(c: AttendanceCommentDTO, applyStatus: "applied" | "rejected") {
    setBusyId(c.id);
    try {
      const res = await fetch(`/api/attendance/comments/${encodeURIComponent(c.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applyStatus,
          applyToAttendance: applyStatus === "applied" && canApplyToAttendance && Boolean(c.suggestedStatus),
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) onToast(out.error || "خطا در اعمال وضعیت", "warn");
      else {
        onToast(
          out.appliedToAttendance ? "تغییر روی کارکرد و لیست حقوق اعمال شد." : "وضعیت کامنت ثبت شد.",
          "ok"
        );
        await onRefresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="card no-print" style={{ borderRight: "4px solid #0284c7" }}>
      <div className="row-flex" style={{ marginBottom: "8px" }}>
        <div className="section-title">
          <MessageSquare size={15} /> کامنت‌های حضور و غیاب و اعمال آخر ماه ({toFa(monthComments.length)})
          {pendingCount > 0 && <span className="badge warn">{toFa(pendingCount)} در انتظار</span>}
        </div>
        <div className="filter-pills">
          {(["pending", "applied", "all"] as const).map((f) => (
            <button key={f} type="button" className={`filter-pill ${filter === f ? "active" : ""}`} onClick={() => setFilter(f)}>
              {f === "pending" ? "در انتظار بررسی" : f === "applied" ? "اعمال‌شده" : "همه"}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        {list.length === 0 ? (
          <div style={{ fontSize: "11.5px", color: "var(--text-sec)" }}>موردی در این فیلتر وجود ندارد.</div>
        ) : (
          list.map((c) => {
            const w = wMap.get(c.workerId);
            const b = APPLY_BADGE[c.applyStatus] || APPLY_BADGE.pending;
            return (
              <div key={c.id} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px", padding: "8px 10px", borderRadius: "10px", border: "1px solid var(--border)", background: "var(--surface-muted)" }}>
                <div style={{ flex: 1, minWidth: "200px" }}>
                  <div style={{ fontSize: "12px", fontWeight: 700 }}>
                    {w?.fullName || c.workerId} — روز {toFa(c.jDay)}{" "}
                    <span className={`badge ${b.cls}`} style={{ fontSize: "10px" }}>{b.label}</span>
                  </div>
                  <div style={{ fontSize: "11.5px", marginTop: "2px" }}>
                    <strong>{c.authorName}:</strong> {c.body}
                    {c.suggestedStatus && (
                      <span style={{ color: "#0369a1", fontWeight: 700, marginRight: "6px" }}>
                        (پیشنهاد: {STATUS_FA[c.suggestedStatus] || c.suggestedStatus})
                      </span>
                    )}
                  </div>
                </div>
                {c.applyStatus === "pending" && (
                  <div style={{ display: "flex", gap: "5px" }}>
                    {canApplyToAttendance && (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ padding: "4px 10px", fontSize: "11px" }}
                        disabled={busyId === c.id}
                        onClick={() => handleAction(c, "applied")}
                      >
                        <Check size={12} /> اعمال روی حقوق
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "4px 9px", fontSize: "11px", color: "var(--absent)" }}
                      disabled={busyId === c.id}
                      onClick={() => handleAction(c, "rejected")}
                    >
                      اعمال نشد
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
