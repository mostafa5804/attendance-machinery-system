"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock, Lock, Unlock, XCircle } from "lucide-react";
import {
  formatDateTimeFa,
  formatDurationFa,
  formatJalaliFullFromParts,
  g2j,
  toFa,
} from "@/lib/jalali";
import type { UnitDTO, UnlockRequestDTO, UnlockRequestProposedItem } from "@/lib/types";

interface Props {
  role: "MANAGER" | "SITE_SUPERVISOR" | "ADMIN_HR" | "SUPERVISOR";
  requests: UnlockRequestDTO[];
  units: UnitDTO[];
  allWorkersLite: { id: string; fullName: string; code: string }[];
  defaultUnlockMinutes: number;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
}

const ST_LABEL: Record<string, string> = {
  present: "حاضر",
  absent: "غایب",
  leave: "مرخصی",
  mission: "مأموریت",
  settled: "تسویه",
  active: "فعال",
  standby: "استندبای",
  breakdown: "خراب",
};

function fmtDateKeyJalali(dk: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dk)) return dk;
  const [gy, gm, gd] = dk.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  return formatJalaliFullFromParts(jy, jm, jd);
}

export function UnlockRequestsPanel({
  role,
  requests,
  units,
  allWorkersLite,
  onRefresh,
  onToast,
}: Props) {
  const canReview = role === "MANAGER" || role === "SITE_SUPERVISOR";
  const [noteByReq, setNoteByReq] = useState<Record<string, string>>({});
  const [editedByReq, setEditedByReq] = useState<Record<string, UnlockRequestProposedItem[]>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const unitMap = new Map(units.map((u) => [u.id, u.name]));
  const wMap = new Map(allWorkersLite.map((w) => [w.id, `${w.fullName} (${toFa(w.code)})`]));

  function getRows(r: UnlockRequestDTO): UnlockRequestProposedItem[] {
    return editedByReq[r.id] ?? r.proposed ?? [];
  }

  function patchRow(r: UnlockRequestDTO, idx: number, patch: Partial<UnlockRequestProposedItem>) {
    const base = getRows(r).map((item, i) => (i === idx ? { ...item, ...patch } : item));
    setEditedByReq((prev) => ({ ...prev, [r.id]: base }));
  }

  async function act(r: UnlockRequestDTO, action: "approve_apply" | "reject" | "close_early") {
    setBusyId(r.id);
    try {
      const rows = getRows(r);
      const res = await fetch(`/api/unlock-requests/${encodeURIComponent(r.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          reviewNote: noteByReq[r.id] || "",
          ...(action === "approve_apply" ? { proposed: rows } : {}),
        }),
      });
      const out = await res.json();
      if (!res.ok) onToast(out.error || "خطا", "warn");
      else {
        onToast(
          action === "approve_apply"
            ? "کارکرد با موفقیت تأیید و ثبت نهایی شد."
            : action === "close_early"
            ? "فرجه بازگشایی بسته شد."
            : "درخواست رد شد.",
          "ok"
        );
        await onRefresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="card card-navy-top" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      <div className="row-flex">
        <div className="section-title">
          <Unlock size={16} /> کارتابل ثبت و اصلاح روزهای قفل‌شده ({toFa(requests.length)})
        </div>
        {role === "ADMIN_HR" && (
          <span className="badge info">فقط مشاهده — بررسی و تأیید با سرپرست کارگاه / مدیر سایت است</span>
        )}
      </div>

      {!requests.length ? (
        <div className="wcard-sub">درخواستی ثبت نشده است.</div>
      ) : (
        <div className="list-grid">
          {requests.map((r) => {
            const expMs = r.expiresAt ? Date.parse(r.expiresAt) : 0;
            const activeCountdown = r.status === "approved_unlock" && expMs > nowMs;
            const rows = getRows(r);

            return (
              <article key={r.id} className={`unlock-req-card st-${r.status}`}>
                <div className="row-flex">
                  <div>
                    <strong style={{ fontSize: "12.5px", color: "var(--text)" }}>
                      {unitMap.get(r.unitId) || r.unitId} — {fmtDateKeyJalali(r.dateKey)}
                    </strong>{" "}
                    <span className="badge navy" style={{ fontSize: "10px" }}>
                      {toFa(rows.length)} نفر
                    </span>
                  </div>
                  {r.status === "pending" ? (
                    <span className="badge warn"><Clock size={11} /> در انتظار تأیید سرپرست کارگاه</span>
                  ) : r.status === "approved_unlock" ? (
                    <span className="badge ok">
                      <Unlock size={11} />{" "}
                      {activeCountdown ? `بازگشایی‌شده (${formatDurationFa(expMs - nowMs)})` : "پایان‌یافته"}
                    </span>
                  ) : r.status === "approved_applied" ? (
                    <span className="badge ok"><CheckCircle2 size={11} /> تأیید و ثبت شد</span>
                  ) : (
                    <span className="badge err"><XCircle size={11} /> ردشده</span>
                  )}
                </div>

                <div style={{ fontSize: "12px", marginTop: "4px" }}>
                  <strong>دلیل ({r.requestedByName}):</strong> {r.reason}
                </div>
                <div className="wcard-sub" style={{ marginTop: "2px" }}>
                  زمان ثبت: {formatDateTimeFa(r.createdAt)}
                  {r.reviewedByName ? ` · بررسی توسط: ${r.reviewedByName}` : ""}
                  {r.reviewNote ? ` · یادداشت: ${r.reviewNote}` : ""}
                </div>

                {rows.length > 0 && (
                  <div
                    style={{
                      marginTop: "7px",
                      background: "var(--surface-soft)",
                      border: "1px solid var(--border)",
                      borderRadius: "8px",
                      padding: "7px 8px",
                      fontSize: "11.5px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "5px",
                    }}
                  >
                    <div style={{ fontWeight: 700 }}>
                      {canReview && r.status === "pending"
                        ? "لیست نفرات ارسالی (قابل ویرایش پیش از تأیید نهایی):"
                        : `لیست نفرات (${toFa(rows.length)} نفر):`}
                    </div>
                    {canReview && r.status === "pending" ? (
                      rows.map((p, idx) => {
                        const otDis = p.status === "absent" || p.status === "leave";
                        return (
                          <div
                            key={idx}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                              flexWrap: "wrap",
                              padding: "4px 6px",
                              borderRadius: "6px",
                              background: "var(--surface)",
                              border: "1px solid var(--border)",
                            }}
                          >
                            <span style={{ minWidth: "145px", fontWeight: 600 }}>
                              {p.workerId ? wMap.get(p.workerId) || p.workerId : p.machineId}
                            </span>
                            <select
                              className="field-select"
                              style={{ width: "auto", padding: "2px 6px", fontSize: "11px" }}
                              value={p.status}
                              onChange={(e) => patchRow(r, idx, { status: e.target.value })}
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
                              disabled={otDis}
                              className="field-input"
                              style={{ width: "58px", padding: "2px 4px", fontSize: "11px" }}
                              value={otDis ? 0 : p.overtime || 0}
                              onChange={(e) => patchRow(r, idx, { overtime: Number(e.target.value) || 0 })}
                            />
                            <input
                              className="field-input"
                              style={{ flex: 1, minWidth: "100px", padding: "2px 6px", fontSize: "11px" }}
                              placeholder="توضیح"
                              value={p.note || ""}
                              onChange={(e) => patchRow(r, idx, { note: e.target.value })}
                            />
                          </div>
                        );
                      })
                    ) : (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                        {rows.map((p, idx) => (
                          <span key={idx} className="badge navy" style={{ fontSize: "10px" }}>
                            {p.workerId ? wMap.get(p.workerId) || p.workerId : p.machineId} → {ST_LABEL[p.status] || p.status}
                            {p.overtime ? ` (+${toFa(p.overtime)}س)` : ""}
                            {p.note ? ` (${p.note})` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {(canReview || role === "SUPERVISOR") && activeCountdown && (
                  <div style={{ marginTop: "8px", display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="btn-danger"
                      style={{ padding: "5px 10px", fontSize: "11px" }}
                      disabled={busyId === r.id}
                      onClick={() => act(r, "close_early")}
                    >
                      <Lock size={12} /> بستن فرجه
                    </button>
                  </div>
                )}

                {canReview && r.status === "pending" && (
                  <div style={{ marginTop: "8px", display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                    <input
                      className="field-input"
                      style={{ flex: 1, minWidth: "150px", padding: "5px 8px", fontSize: "11.5px" }}
                      placeholder="یادداشت سرپرست کارگاه / مدیر (اختیاری)..."
                      value={noteByReq[r.id] || ""}
                      onChange={(e) => setNoteByReq({ ...noteByReq, [r.id]: e.target.value })}
                    />
                    <button
                      type="button"
                      className="btn-bulk"
                      style={{ padding: "6px 12px", fontSize: "11.5px" }}
                      disabled={busyId === r.id}
                      onClick={() => act(r, "approve_apply")}
                    >
                      <CheckCircle2 size={13} /> تأیید و ثبت نهایی کارکرد
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      style={{ padding: "6px 10px", fontSize: "11.5px" }}
                      disabled={busyId === r.id}
                      onClick={() => act(r, "reject")}
                    >
                      رد
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
