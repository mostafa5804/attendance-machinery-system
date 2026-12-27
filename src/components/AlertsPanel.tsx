"use client";

import React, { useState } from "react";
import { Bell, Check, CheckCheck, FileText, X } from "lucide-react";
import { toFa } from "@/lib/jalali";
import { ModalBackdrop } from "./ModalBackdrop";
import type { AlertItemDTO } from "@/lib/types";

interface Props {
  alerts: AlertItemDTO[];
  onUpdateAlert: (alertId: string, status: "review" | "progress" | "done", note: string) => Promise<void>;
  onBulkDone?: () => Promise<void>;
}

const ST_BADGE: Record<string, [string, string]> = {
  new: ["جدید", "err"],
  review: ["بررسی شد", "info"],
  progress: ["در حال پیگیری", "warn"],
  done: ["خوانده‌شده", "ok"],
};

export function AlertsPanel({ alerts, onUpdateAlert, onBulkDone }: Props) {
  const [filter, setFilter] = useState<"open" | "all" | "done">("open");
  const [editing, setEditing] = useState<{ id: string; status: "review" | "progress" | "done"; lbl: string } | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const openAlerts = alerts.filter((a) => a.alertStatus !== "done");
  const filtered = alerts.filter((a) => {
    if (filter === "open") return a.alertStatus !== "done";
    if (filter === "done") return a.alertStatus === "done";
    return true;
  });

  async function quickMarkRead(alertId: string) {
    setBusyId(alertId);
    try {
      await onUpdateAlert(alertId, "done", "خوانده شد");
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    if (openAlerts.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await fetch("/api/alerts/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          alertIds: openAlerts.map((a) => a.id),
          status: "done",
          note: "خوانده شد",
        }),
      });
      if (res.ok) {
        if (onBulkDone) {
          await onBulkDone();
        } else if (openAlerts[0]) {
          await onUpdateAlert(openAlerts[0].id, "done", "خوانده شد");
        }
      }
    } finally {
      setBulkBusy(false);
    }
  }

  async function submitFollowUp() {
    if (!editing) return;
    setSaving(true);
    try {
      await onUpdateAlert(editing.id, editing.status, note);
      setEditing(null);
      setNote("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card card-navy-top">
      <div className="row-flex" style={{ marginBottom: "10px", gap: "8px", flexWrap: "wrap" }}>
        <div className="section-title">
          <Bell size={16} /> مرکز هشدارهای هوشمند ({toFa(openAlerts.length)} باز از {toFa(alerts.length)})
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginRight: "auto" }}>
          {openAlerts.length > 0 && (
            <button
              type="button"
              disabled={bulkBusy}
              onClick={markAllRead}
              className="btn-bulk"
              style={{ padding: "5px 10px", fontSize: "11.5px" }}
            >
              <CheckCheck size={14} /> {bulkBusy ? "در حال بستن..." : `خواندن همه (${toFa(openAlerts.length)})`}
            </button>
          )}
          <div className="filter-pills">
            <button type="button" className={`filter-pill ${filter === "open" ? "active" : ""}`} onClick={() => setFilter("open")}>
              باز ({toFa(openAlerts.length)})
            </button>
            <button type="button" className={`filter-pill ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>
              همه
            </button>
            <button type="button" className={`filter-pill ${filter === "done" ? "active" : ""}`} onClick={() => setFilter("done")}>
              خوانده‌شده
            </button>
          </div>
        </div>
      </div>

      {!filtered.length ? (
        <div className="empty-state">
          {filter === "open" ? "همه هشدارها خوانده و بررسی شده‌اند ✓" : "هیچ هشداری در این دسته‌بندی وجود ندارد."}
        </div>
      ) : (
        <div className="list-grid">
          {filtered.map((a) => {
            const sb = ST_BADGE[a.alertStatus] || ST_BADGE.new;
            const isDone = a.alertStatus === "done";
            return (
              <article key={a.id} className={`alert-card sev-${a.sev} ${isDone ? "st-done" : ""}`}>
                <div className="row-flex">
                  <strong style={{ fontSize: "12.5px", color: "var(--navy)" }}>{a.title}</strong>
                  <span className={`badge ${sb[1]}`}>{sb[0]}</span>
                </div>
                <div style={{ fontSize: "12px" }}>{a.msg}</div>
                {a.followNote && (
                  <div className="note-preview">
                    <FileText size={12} />
                    <span>پیگیری: {a.followNote}</span>
                  </div>
                )}
                {!isDone && (
                  <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "4px 8px", fontSize: "11px" }}
                      onClick={() => { setEditing({ id: a.id, status: "progress", lbl: "ثبت پیگیری" }); setNote(a.followNote || ""); }}
                    >
                      ثبت یادداشت
                    </button>
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      className="btn-bulk"
                      style={{ padding: "5px 10px", fontSize: "11.5px" }}
                      onClick={() => quickMarkRead(a.id)}
                    >
                      <Check size={13} /> {busyId === a.id ? "..." : "خوانده شد"}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {editing && (
        <ModalBackdrop onClose={() => setEditing(null)} closeOnBackdrop={false}>
          <div className="modal-box">
            <div className="modal-head">
              <span className="modal-title">ثبت وضعیت هشدار: {editing.lbl}</span>
              <button type="button" className="modal-close" onClick={() => setEditing(null)}>
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="field-label">یادداشت پیگیری (اختیاری):</label>
              <input
                className="field-input"
                placeholder="مثال: با سرپرست واحد هماهنگ شد"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>
                انصراف
              </button>
              <button type="button" className="btn-primary" onClick={submitFollowUp} disabled={saving}>
                {saving ? "در حال ثبت..." : "ثبت"}
              </button>
            </div>
          </div>
        </ModalBackdrop>
      )}
    </section>
  );
}
