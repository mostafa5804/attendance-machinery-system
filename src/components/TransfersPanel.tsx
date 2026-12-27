"use client";

import React from "react";
import { ArrowLeftRight, Layers, Plus } from "lucide-react";
import { toFa } from "@/lib/jalali";
import type { CrewBundleDTO, TransferDTO, UnitDTO } from "@/lib/types";

interface Props {
  role: "SUPERVISOR" | "MANAGER" | "ADMIN_HR";
  currentUnitId?: string;
  hideMachinery?: boolean;
  transferPolicy: string;
  transfers: TransferDTO[];
  bundles: CrewBundleDTO[];
  units: UnitDTO[];
  allWorkersLite: { id: string; fullName: string }[];
  allMachinesLite: { id: string; code: string; type: string }[];
  onActionTransfer: (id: string, action: "accept" | "mgr_approve" | "reject" | "complete") => Promise<void>;
  onOpenNewTransfer: (bundle?: CrewBundleDTO) => void;
  onOpenNewBundle: () => void;
  onDeleteBundle: (id: string) => Promise<void>;
}

function getStatusBadge(st: string) {
  if (st === "pending_counterpart") return <span className="badge warn">در انتظار تأیید مقصد/مبدا</span>;
  if (st === "pending_manager") return <span className="badge leave">در انتظار تأیید مدیر</span>;
  if (st === "active") return <span className="badge ok">فعال</span>;
  if (st === "rejected") return <span className="badge err">ردشده</span>;
  return <span className="badge">پایان‌یافته</span>;
}

export function TransfersPanel({
  role,
  currentUnitId,
  hideMachinery,
  transferPolicy,
  transfers,
  bundles,
  units,
  allWorkersLite,
  allMachinesLite,
  onActionTransfer,
  onOpenNewTransfer,
  onOpenNewBundle,
  onDeleteBundle,
}: Props) {
  const isMgr = role === "MANAGER";
  const isHr = role === "ADMIN_HR";
  const unitMap = new Map(units.map((u) => [u.id, u]));
  const wMap = new Map(allWorkersLite.map((w) => [w.id, w.fullName]));
  const mMap = new Map(allMachinesLite.map((m) => [m.id, `${m.type} (${m.code})`]));
  const polLabel = transferPolicy === "free_notify" ? "آزاد با اعلان به مدیر" : "نیازمند تأیید مدیر";

  function itemsText(t: TransferDTO) {
    if (t.kind === "worker") return t.itemIds.map((id) => wMap.get(id) || id).join("، ");
    if (t.kind === "machine") return t.itemIds.map((id) => mMap.get(id) || id).join("، ");
    return `اکیپ (${toFa(t.itemIds.length)} مورد)`;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <section className="card card-navy-top">
        <div className="row-flex">
          <div>
            <div className="section-title">
              <ArrowLeftRight size={16} />{" "}
              {hideMachinery ? "لاگ جابه‌جایی نفرات" : "ساختار هوشمند جابه‌جایی نفرات و ماشین‌آلات"}
            </div>
            <div className="wcard-sub" style={{ marginTop: "2px" }}>
              سیاست فعلی: <strong>{polLabel}</strong>
            </div>
          </div>
          {!isHr && (
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              <button type="button" className="btn-amber" onClick={() => onOpenNewTransfer()}>
                <Plus size={14} /> ثبت جابه‌جایی
              </button>
              {isMgr && (
                <button type="button" className="btn-secondary" onClick={onOpenNewBundle}>
                  <Layers size={14} /> اکیپ جدید
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="list-grid">
        {!transfers.length ? (
          <div className="card wcard-sub">درخواست جابه‌جایی ثبت نشده است.</div>
        ) : (
          transfers.map((t) => {
            const f1 = unitMap.get(t.fromUnitId)?.name || t.fromUnitId;
            const f2 = unitMap.get(t.toUnitId)?.name || t.toUnitId;
            return (
              <article key={t.id} className={`transfer-card st-${t.status}`}>
                <div className="row-flex">
                  <div style={{ fontWeight: 700, fontSize: "12.5px" }}>
                    {t.kind === "machine" ? "ماشین‌آلات: " : t.kind === "bundle" ? "اکیپ: " : "نیروی انسانی: "}
                    {itemsText(t)}
                  </div>
                  {getStatusBadge(t.status)}
                </div>
                <div className="wcard-sub">
                  {f1} ← {f2} · نوع: {t.mode === "temp" ? "موقت" : "دائم"}
                  {t.reason ? ` · دلیل: ${t.reason}` : ""}
                </div>
                {!isHr && (
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {t.status === "pending_counterpart" && (
                      <>
                        {!(role === "SUPERVISOR" && currentUnitId && t.requestedByUnitId === currentUnitId) && (
                          <button
                            type="button"
                            className="btn-bulk"
                            style={{ padding: "4px 9px", fontSize: "11px" }}
                            onClick={() => onActionTransfer(t.id, "accept")}
                          >
                            تحویل دادم / تأیید
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-danger"
                          style={{ padding: "4px 9px", fontSize: "11px" }}
                          onClick={() => onActionTransfer(t.id, "reject")}
                        >
                          رد
                        </button>
                      </>
                    )}
                    {isMgr && t.status === "pending_manager" && (
                      <>
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ padding: "4px 9px", fontSize: "11px" }}
                          onClick={() => onActionTransfer(t.id, "mgr_approve")}
                        >
                          تأیید نهایی مدیر
                        </button>
                        <button
                          type="button"
                          className="btn-danger"
                          style={{ padding: "4px 9px", fontSize: "11px" }}
                          onClick={() => onActionTransfer(t.id, "reject")}
                        >
                          رد
                        </button>
                      </>
                    )}
                    {t.status === "active" && (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "4px 9px", fontSize: "11px" }}
                        onClick={() => onActionTransfer(t.id, "complete")}
                      >
                        بازگشت / اتمام
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {bundles.length > 0 && (
        <section className="card">
          <div className="section-title" style={{ marginBottom: "8px" }}>
            <Layers size={15} /> اکیپ‌بندی‌ها (جابه‌جایی یکپارچه)
          </div>
          <div className="list-grid cols-2">
            {bundles.map((b) => (
              <div key={b.id} className="bundle-card">
                <div className="row-flex">
                  <strong style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                    <Layers size={13} /> {b.name}
                  </strong>
                  <span className="badge info">{unitMap.get(b.unitId)?.name || b.unitId}</span>
                </div>
                <div className="wcard-sub">
                  نفرات: {toFa(b.workerIds.length)} نفر
                  {!hideMachinery ? ` · ماشین‌آلات: ${toFa(b.machineIds.length)} دستگاه` : ""}
                </div>
                {!isHr && (
                  <div style={{ display: "flex", gap: "6px", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="btn-amber"
                      style={{ padding: "4px 9px", fontSize: "11px" }}
                      onClick={() => onOpenNewTransfer(b)}
                    >
                      جابه‌جایی کل اکیپ
                    </button>
                    {isMgr && (
                      <button
                        type="button"
                        className="btn-danger"
                        style={{ padding: "4px 8px", fontSize: "11px" }}
                        onClick={() => onDeleteBundle(b.id)}
                      >
                        حذف
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
