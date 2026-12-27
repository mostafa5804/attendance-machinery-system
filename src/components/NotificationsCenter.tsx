"use client";

import React, { useEffect, useState } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { formatDateTimeFa, toFa } from "@/lib/jalali";
import type { UnitDTO, UserLiteDTO, UserNotificationDTO } from "@/lib/types";
import { ModalBackdrop } from "./ModalBackdrop";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const CAT_LABELS: Record<string, { label: string; color: string }> = {
  reminder: { label: "یادآوری", color: "#d97706" },
  warning: { label: "هشدار", color: "#dc2626" },
  birthday: { label: "تبریک تولد", color: "#7c3aed" },
  comment: { label: "کامنت کارکرد", color: "#0284c7" },
  general: { label: "اطلاعیه عمومی", color: "#0f766e" },
};

interface Props {
  notifications: UserNotificationDTO[];
  unreadCount: number;
  user: UserLiteDTO;
  units: UnitDTO[];
  users?: UserLiteDTO[];
  canSend: boolean;
  initialTab?: "inbox" | "send";
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
}

export function NotificationsCenterModal({
  notifications,
  unreadCount,
  user,
  units,
  users,
  canSend,
  initialTab = "inbox",
  onClose,
  onRefresh,
  onToast,
}: Props) {
  const [tab, setTab] = useState<"inbox" | "send">(canSend ? initialTab : "inbox");
  const [busy, setBusy] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [muteReminders, setMuteReminders] = useState(Boolean(user.muteReminders));

  // Send message form
  const [targetMode, setTargetMode] = useState<"all_supervisors" | "units" | "users">("all_supervisors");
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [category, setCategory] = useState<"reminder" | "warning" | "birthday" | "general">("general");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  useEffect(() => {
    const supported =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setPushSupported(supported);
    if (supported) {
      fetch("/api/push/subscribe", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setPushEnabled(Boolean(d.subscribed));
        })
        .catch(() => null);
    }
  }, []);

  async function togglePush() {
    if (!pushSupported) {
      onToast("مرورگر این دستگاه از اعلان‌های وب (Web Push) پشتیبانی نمی‌کند.", "warn");
      return;
    }
    setPushBusy(true);
    try {
      if (pushEnabled) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        const endpoint = sub?.endpoint || "";
        if (sub) await sub.unsubscribe().catch(() => null);
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
        setPushEnabled(false);
        onToast("اعلان گوشی برای این دستگاه غیرفعال شد.", "info");
        return;
      }

      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        onToast("مجوز نمایش اعلان در مرورگر رد شد. از تنظیمات مرورگر آن را فعال کنید.", "warn");
        return;
      }

      const keyRes = await fetch("/api/push/public-key", { cache: "no-store" });
      const keyData = await keyRes.json();
      if (!keyData?.enabled || !keyData?.publicKey) {
        onToast("کلید VAPID سرور تنظیم نشده است.", "warn");
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const appServerKey = urlBase64ToUint8Array(keyData.publicKey);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
      const subJson = sub.toJSON();
      const saveRes = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: subJson.endpoint,
          keys: subJson.keys,
        }),
      });
      if (!saveRes.ok) {
        onToast("خطا در ذخیره اشتراک اعلان روی سرور.", "warn");
        return;
      }
      setPushEnabled(true);
      onToast("اعلان واقعی گوشی (Web Push) با موفقیت فعال شد!", "ok");
    } catch {
      onToast("خطا در فعال‌سازی اعلان گوشی (نیازمند HTTPS و مرورگر سازگار).", "warn");
    } finally {
      setPushBusy(false);
    }
  }

  async function toggleMuteReminders(nextVal: boolean) {
    setMuteReminders(nextVal);
    const res = await fetch("/api/auth/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ muteReminders: nextVal }),
    });
    if (res.ok) {
      onToast(
        nextVal
          ? "حالت مرخصی فعال شد — یادآور ساعت ۰۹:۰۰ برای شما متوقف شد."
          : "یادآور ساعت ۰۹:۰۰ مجدداً برای شما فعال شد.",
        "ok"
      );
      await onRefresh();
    }
  }

  async function bulkAction(action: "read_all" | "clear_read" | "clear_all") {
    setBusy(true);
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function markOneRead(id: string) {
    await fetch(`/api/notifications/${encodeURIComponent(id)}`, { method: "PATCH" });
    await onRefresh();
  }

  async function dismissOne(id: string) {
    await fetch(`/api/notifications/${encodeURIComponent(id)}`, { method: "DELETE" });
    await onRefresh();
  }

  async function sendNotification() {
    if (!title.trim() || !body.trim()) {
      onToast("عنوان و متن پیام الزامی است.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetMode,
          unitIds: targetMode === "units" ? selectedUnitIds : undefined,
          userIds: targetMode === "users" ? selectedUserIds : undefined,
          category,
          title: title.trim(),
          body: body.trim(),
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(out.error || "خطا در ارسال پیام", "warn");
      } else {
        onToast(`پیام به ${toFa(out.recipients || 0)} کاربر ارسال شد (Push گوشی: ${toFa(out.pushSent || 0)}).`, "ok");
        setTitle("");
        setBody("");
        setTab("inbox");
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalBackdrop onClose={onClose} closeOnBackdrop={false}>
      <div className="modal-box" style={{ maxWidth: "640px" }}>
        <div className="modal-head">
          <span className="modal-title">
            <Bell size={16} /> مرکز اعلان‌ها و پیام‌رسانی
            {unreadCount > 0 && (
              <span className="badge err" style={{ marginRight: "6px" }}>{toFa(unreadCount)} خوانده‌نشده</span>
            )}
          </span>
          <button type="button" className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>

        {/* Web Push & Leave Mute Controls */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "9px 11px",
            borderRadius: "12px",
            background: "var(--surface-muted)",
            border: "1px solid var(--border)",
            marginBottom: "10px",
          }}
        >
          <button
            type="button"
            disabled={pushBusy || !pushSupported}
            onClick={togglePush}
            className={pushEnabled ? "btn-secondary" : "btn-primary"}
            style={{ padding: "5px 11px", fontSize: "11.5px" }}
          >
            {pushEnabled ? <BellRing size={13} /> : <BellOff size={13} />}
            {pushBusy
              ? "در حال تنظیم..."
              : pushEnabled
              ? "اعلان گوشی فعال است (لغو)"
              : "فعال‌سازی اعلان گوشی (Push)"}
          </button>

          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "11.5px", cursor: "pointer", fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={muteReminders}
              onChange={(e) => toggleMuteReminders(e.target.checked)}
            />
            حالت مرخصی (توقف موقت یادآور ۹ صبح)
          </label>
        </div>

        {canSend && (
          <div className="cat-toggle" style={{ marginBottom: "10px" }}>
            <button type="button" className={`cat-btn ${tab === "inbox" ? "active" : ""}`} onClick={() => setTab("inbox")}>
              <Bell size={13} /> صندوق اعلان‌ها ({toFa(notifications.length)})
            </button>
            <button type="button" className={`cat-btn ${tab === "send" ? "active" : ""}`} onClick={() => setTab("send")}>
              <Send size={13} /> ارسال پیام / نوتیف به سرپرستان
            </button>
          </div>
        )}

        {tab === "inbox" ? (
          <div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "10px" }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: "4px 10px", fontSize: "11px" }}
                disabled={busy || unreadCount === 0}
                onClick={() => bulkAction("read_all")}
              >
                <CheckCheck size={12} /> خواندن همه
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: "4px 10px", fontSize: "11px" }}
                disabled={busy || notifications.length === 0}
                onClick={() => bulkAction("clear_read")}
              >
                پاک کردن خوانده‌شده‌ها
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: "4px 10px", fontSize: "11px", color: "var(--absent)" }}
                disabled={busy || notifications.length === 0}
                onClick={() => bulkAction("clear_all")}
              >
                <Trash2 size={12} /> پاک کردن همه
              </button>
            </div>

            {notifications.length === 0 ? (
              <div style={{ textAlign: "center", padding: "24px", color: "var(--text-sec)", fontSize: "12px" }}>
                صندوق اعلان‌های شما خالی است.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "7px", maxHeight: "380px", overflowY: "auto" }}>
                {notifications.map((n) => {
                  const meta = CAT_LABELS[n.category] || CAT_LABELS.general;
                  return (
                    <div
                      key={n.id}
                      style={{
                        border: `1px solid ${n.isRead ? "var(--border)" : "#93c5fd"}`,
                        borderRight: `4px solid ${meta.color}`,
                        borderRadius: "10px",
                        padding: "9px 11px",
                        background: n.isRead ? "var(--surface)" : "var(--surface-muted)",
                        opacity: n.isRead ? 0.85 : 1,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                            <span style={{ fontSize: "10px", fontWeight: 700, padding: "1px 6px", borderRadius: "999px", background: meta.color, color: "#fff" }}>
                              {meta.label}
                            </span>
                            <strong style={{ fontSize: "12.5px" }}>{n.title}</strong>
                            {!n.isRead && <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#ef4444", display: "inline-block" }} />}
                          </div>
                          <div style={{ fontSize: "11.5px", color: "var(--text)", marginTop: "4px", whiteSpace: "pre-wrap" }}>
                            {n.body}
                          </div>
                          <div style={{ fontSize: "10px", color: "var(--text-sec)", marginTop: "4px" }}>
                            {n.senderName ? `از: ${n.senderName} · ` : ""}{formatDateTimeFa(n.createdAt)}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "4px", shrink: 0 } as React.CSSProperties}>
                          {!n.isRead && (
                            <button type="button" className="micro-btn" title="خوانده شد" onClick={() => markOneRead(n.id)}>
                              <Check size={12} />
                            </button>
                          )}
                          <button type="button" className="micro-btn" title="حذف" style={{ color: "var(--absent)" }} onClick={() => dismissOne(n.id)}>
                            <X size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "9px" }}>
            <div className="form-grid cols-2">
              <div>
                <label className="field-label">گیرندگان</label>
                <select className="field-select" value={targetMode} onChange={(e) => setTargetMode(e.target.value as "all_supervisors" | "units" | "users")}>
                  <option value="all_supervisors">همه سرپرستان واحدها</option>
                  <option value="units">انتخاب چند واحد مشخص</option>
                  {users && users.length > 0 && <option value="users">انتخاب کاربر مشخص</option>}
                </select>
              </div>
              <div>
                <label className="field-label">دسته‌بندی پیام</label>
                <select className="field-select" value={category} onChange={(e) => setCategory(e.target.value as "reminder" | "warning" | "birthday" | "general")}>
                  <option value="reminder">یادآوری</option>
                  <option value="warning">هشدار</option>
                  <option value="birthday">تبریک تولد</option>
                  <option value="general">اطلاعیه عمومی</option>
                </select>
              </div>
            </div>

            {targetMode === "units" && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", padding: "8px", border: "1px solid var(--border)", borderRadius: "10px" }}>
                {units.filter((u) => u.status !== "inactive").map((u) => {
                  const checked = selectedUnitIds.includes(u.id);
                  return (
                    <label key={u.id} style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "11px", padding: "3px 7px", borderRadius: "8px", border: "1px solid var(--border)", cursor: "pointer", background: checked ? "var(--navy-soft)" : undefined }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedUnitIds((prev) =>
                            prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                          )
                        }
                      />
                      {u.name}
                    </label>
                  );
                })}
              </div>
            )}

            {targetMode === "users" && users && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", padding: "8px", border: "1px solid var(--border)", borderRadius: "10px", maxHeight: "120px", overflowY: "auto" }}>
                {users.filter((u) => u.isActive).map((u) => {
                  const checked = selectedUserIds.includes(u.id);
                  return (
                    <label key={u.id} style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "11px", padding: "3px 7px", borderRadius: "8px", border: "1px solid var(--border)", cursor: "pointer", background: checked ? "var(--navy-soft)" : undefined }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedUserIds((prev) =>
                            prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                          )
                        }
                      />
                      {u.fullName} ({u.username})
                    </label>
                  );
                })}
              </div>
            )}

            <div>
              <label className="field-label">عنوان اعلان *</label>
              <input className="field-input" placeholder="مثال: یادآوری ثبت کارکرد امروز" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label className="field-label">متن پیام *</label>
              <textarea className="field-input" rows={3} placeholder="متن کامل پیام..." value={body} onChange={(e) => setBody(e.target.value)} />
            </div>
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setTab("inbox")}>بازگشت</button>
              <button type="button" className="btn-primary" disabled={busy} onClick={sendNotification}>
                <Send size={13} /> {busy ? "در حال ارسال..." : "ارسال اعلان + Push گوشی"}
              </button>
            </div>
          </div>
        )}
      </div>
    </ModalBackdrop>
  );
}

export function UnreadNotificationsPopup({
  notifications,
  onMarkAllRead,
  onOpenCenter,
  onDismiss,
}: {
  notifications: UserNotificationDTO[];
  onMarkAllRead: () => Promise<void>;
  onOpenCenter: () => void;
  onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const unread = notifications.filter((n) => !n.isRead);
  if (unread.length === 0) return null;

  return (
    <ModalBackdrop onClose={onDismiss} closeOnBackdrop={false}>
      <div className="modal-box" style={{ maxWidth: "480px" }}>
        <div className="modal-head">
          <span className="modal-title" style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
            <span className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <BellRing size={17} />
            </span>
            اعلان جدید ({toFa(unread.length)})
          </span>
          <button type="button" className="modal-close" onClick={onDismiss}>
            <X size={16} />
          </button>
        </div>

        <div className="space-y-2.5 max-h-[55vh] overflow-y-auto py-1">
          {unread.slice(0, 6).map((n) => {
            const cat = CAT_LABELS[n.category] || CAT_LABELS.general;
            return (
              <div
                key={n.id}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className="px-2 py-0.5 rounded-full text-[10.5px] font-bold text-white"
                    style={{ background: cat.color }}
                  >
                    {cat.label}
                  </span>
                  <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                    {formatDateTimeFa(n.createdAt)}
                  </span>
                </div>
                <div className="font-extrabold text-sm text-slate-900 dark:text-white">{n.title}</div>
                <div className="text-xs leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                  {n.body}
                </div>
                {n.senderName && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    ارسال‌کننده: <strong>{n.senderName}</strong>
                  </div>
                )}
              </div>
            );
          })}
          {unread.length > 6 && (
            <div className="text-center text-xs text-slate-500">
              و {toFa(unread.length - 6)} اعلان خوانده‌نشده دیگر...
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-700">
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={onOpenCenter}
          >
            مرکز اعلان‌ها
          </button>
          <div className="flex items-center gap-2">
            <button type="button" className="btn-secondary text-xs" onClick={onDismiss}>
              بعداً
            </button>
            <button
              type="button"
              disabled={busy}
              className="btn-primary text-xs font-extrabold"
              onClick={async () => {
                setBusy(true);
                try {
                  await onMarkAllRead();
                } finally {
                  setBusy(false);
                }
              }}
            >
              <CheckCheck size={14} /> {busy ? "..." : "متوجه شدم (خوانده شد)"}
            </button>
          </div>
        </div>
      </div>
    </ModalBackdrop>
  );
}
