"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Bell,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileSpreadsheet,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings,
  Shield,
  Tag,
  Trash2,
  Truck,
  Upload,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import { getMonthTitleFa, toFa } from "@/lib/jalali";
import {
  parseMachineCategories,
  parseWorkerCategories,
  type MachineCategoryConfig,
  type WorkerCategoryConfig,
} from "@/lib/domain";
import type { BootstrapResponse, SettingsDTO } from "@/lib/types";
import { DefaultLogoSvg } from "./LogoSvg";

type AccordionId =
  | "general"
  | "access"
  | "categories"
  | "attendance_payroll"
  | "machinery_pantry"
  | "reports_backup";

const TRACKED_KEYS: (keyof SettingsDTO)[] = [
  "projectName",
  "companyName",
  "subdomainLabel",
  "standardShiftHours",
  "lockHours",
  "transferPolicy",
  "maxLeaveDays",
  "monthlyLeaveQuota",
  "travelDaysEnabled",
  "travelDaysPosition",
  "leavePolicyMode",
  "firstHalfWorkDays",
  "firstHalfLeaveDays",
  "secondHalfWorkDays",
  "secondHalfLeaveDays",
  "esfandNonLeapMode",
  "machineryMonthBasis",
  "maxAbsentDays",
  "maxDailyOt",
  "maxMonthlyOt",
  "maxBreakdownDays",
  "maxStandbyDays",
  "sigPreparer",
  "sigReviewer",
  "sigApprover",
  "payrollFormulaMode",
  "includeOvertimePay",
  "overtimeCoeff",
  "defaultUnlockMinutes",
  "pantryDinnerEnabled",
  "pantryBreakfastEnabled",
  "pantryReminderEnabled",
  "supervisorWorkerHistoryEnabled",
  "workerCategoriesJson",
  "machineCategoriesJson",
];

interface Props {
  data: BootstrapResponse;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, kind?: "ok" | "warn" | "info") => void;
}

export function ManagerSettingsPanel({ data, onRefresh, onToast }: Props) {
  const [openAcc, setOpenAcc] = useState<AccordionId | null>("access");
  const [search, setSearch] = useState("");
  const [setForm, setSetForm] = useState<SettingsDTO>(() => ({ ...data.settings }));
  const [monthlyQuotaStr, setMonthlyQuotaStr] = useState<string>(() =>
    String(data.settings.monthlyLeaveQuota ?? 2.5)
  );
  const [saving, setSaving] = useState(false);

  // Dynamic Categories state synced with setForm
  const [workerCats, setWorkerCats] = useState<WorkerCategoryConfig[]>(() =>
    parseWorkerCategories(data.settings.workerCategoriesJson)
  );
  const [machineCats, setMachineCats] = useState<MachineCategoryConfig[]>(() =>
    parseMachineCategories(data.settings.machineCategoriesJson)
  );
  const [newWCatName, setNewWCatName] = useState("");
  const [newWCatPrefix, setNewWCatPrefix] = useState("");

  // Auxiliary states (holidays, bulk rates, excel import)
  const [holDay, setHolDay] = useState("");
  const [holTitle, setHolTitle] = useState("");
  const [impMode, setImpMode] = useState<"personnel_monthly" | "machinery_light" | "machinery_heavy">("personnel_monthly");
  const [impBusy, setImpBusy] = useState(false);
  const [bulkRateKind, setBulkRateKind] = useState<"worker" | "machine">("worker");
  const [bulkRateDate, setBulkRateDate] = useState("1406/01/01");
  const [bulkRateMode, setBulkRateMode] = useState<"percent" | "fixed">("percent");
  const [bulkRateVal, setBulkRateVal] = useState("25");
  const [bulkRateFilter, setBulkRateFilter] = useState("all");
  const [bulkRateReason, setBulkRateReason] = useState("افزایش سال جدید ۱۴۰۶");
  const [bulkRateBusy, setBulkRateBusy] = useState(false);

  useEffect(() => {
    setSetForm({ ...data.settings });
    setMonthlyQuotaStr(String(data.settings.monthlyLeaveQuota ?? 2.5));
    setWorkerCats(parseWorkerCategories(data.settings.workerCategoriesJson));
    setMachineCats(parseMachineCategories(data.settings.machineCategoriesJson));
  }, [data.settings]);

  const updateWorkerCats = (next: WorkerCategoryConfig[]) => {
    setWorkerCats(next);
    setSetForm((prev) => ({ ...prev, workerCategoriesJson: JSON.stringify(next) }));
  };

  const updateMachineCats = (next: MachineCategoryConfig[]) => {
    setMachineCats(next);
    setSetForm((prev) => ({ ...prev, machineCategoriesJson: JSON.stringify(next) }));
  };

  const hasUnsavedChanges = useMemo(() => {
    return TRACKED_KEYS.some((k) => {
      const a = setForm[k];
      const b = data.settings[k];
      if (typeof a === "boolean" || typeof b === "boolean") return Boolean(a) !== Boolean(b);
      return String(a ?? "") !== String(b ?? "");
    });
  }, [setForm, data.settings]);

  async function savePatch(patch: Record<string, unknown>, msg: string) {
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        onToast(msg, "ok");
        await onRefresh();
      } else {
        const out = await res.json().catch(() => ({}));
        onToast(out.error || "خطا در ذخیره تنظیمات.", "warn");
      }
    } finally {
      setSaving(false);
    }
  }

  async function saveAllDirty() {
    const patch: Record<string, unknown> = {};
    for (const k of TRACKED_KEYS) {
      const a = setForm[k];
      const b = data.settings[k];
      const changed =
        typeof a === "boolean" || typeof b === "boolean"
          ? Boolean(a) !== Boolean(b)
          : String(a ?? "") !== String(b ?? "");
      if (changed) patch[k] = a;
    }
    if (Object.keys(patch).length === 0) return;
    await savePatch(patch, "تمامی تغییرات تنظیمات ذخیره شد.");
  }

  const customHolidaysInView = data.customHolidays.filter((h) => h.monthKey === data.viewMonthKey);
  const q = search.trim().toLowerCase();
  const isSearching = q.length > 0;

  const sections: { id: AccordionId; title: string; subtitle: string; icon: React.ReactNode; keywords: string }[] = [
    {
      id: "general",
      title: "۱. عمومی، هویت بصری و تعطیلات",
      subtitle: "نام پروژه و شرکت، لوگو، فاوآیکون PWA و تعطیلات رسمی ماه",
      icon: <Settings size={16} className="text-sky-600" />,
      keywords: "عمومی سیستم نام پروژه شرکت ساب‌دامین لوگو فاوآیکون آیکون pwa تعطیلات",
    },
    {
      id: "access",
      title: "۲. دسترسی‌ها، سرپرستان و قفل",
      subtitle: "سوییچ نمایش تاریخچه کل ماه‌ها برای سرپرستان (بدون حقوق)، قفل ۴۸ ساعته و جابه‌جایی",
      icon: <Shield size={16} className="text-amber-600" />,
      keywords: "دسترسی سرپرستان تاریخچه کارکرد تمام ماه‌ها بدون حقوق قفل ۴۸ ساعته فرجه بازگشایی جابه‌جایی",
    },
    {
      id: "categories",
      title: "۳. دسته‌بندی‌ها و پیشوند کدها (نفرات و ماشین‌آلات)",
      subtitle: "مدیریت داینامیک دسته‌بندی‌ها و پیشوند تولید خودکار کد (P، K، N، M، L-C، L-R، H-C، H-R)",
      icon: <Tag size={16} className="text-violet-600" />,
      keywords: "دسته دسته‌بندی پیشوند کد پرسنلی ماشین‌آلات داینامیک پویا",
    },
    {
      id: "attendance_payroll",
      title: "۴. حضور و غیاب، حقوق و تغییر نرخ گروهی",
      subtitle: "شیفت استاندارد، فرمول حقوق و ضریب اضافه‌کاری، آستانه هشدار پرسنل و افزایش نرخ سال جدید",
      icon: <Wallet size={16} className="text-emerald-600" />,
      keywords: "حضور غیاب شیفت حقوق فرمول اضافه‌کاری آستانه هشدار مرخصی نرخ گروهی سال جدید",
    },
    {
      id: "machinery_pantry",
      title: "۵. ماشین‌آلات و آبدارخانه",
      subtitle: "آستانه هشدار خرابی/استندبای ماشین‌آلات، وعده‌های آبدارخانه و یادآور صبح ۰۹:۰۰",
      icon: <Truck size={16} className="text-orange-600" />,
      keywords: "ماشین‌آلات خرابی استندبای آبدارخانه ناهار شام صبحانه یادآور ۰۹:۰۰",
    },
    {
      id: "reports_backup",
      title: "۶. گزارش‌ها، چاپ، ایمپورت اکسل و بکاپ",
      subtitle: "امضاکنندگان چاپ/PDF، ورود فایل اکسل کارکرد و دانلود/بازیابی بکاپ دیتابیس",
      icon: <Printer size={16} className="text-cyan-600" />,
      keywords: "چاپ امضا pdf گزارش اکسل ایمپورت بکاپ دیتابیس sqlite json بازیابی",
    },
  ];

  const visibleSections = isSearching
    ? sections.filter((s) => s.keywords.toLowerCase().includes(q) || s.title.toLowerCase().includes(q))
    : sections;

  return (
    <div className="space-y-2.5 pb-24">
      {/* Compact Header + Quick Search */}
      <section className="card card-navy-top p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Settings size={17} className="text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm sm:text-base font-extrabold m-0">تنظیمات سامانه (منوی کشویی)</h2>
            {hasUnsavedChanges && <span className="badge warn text-[10.5px]">تغییرات ذخیره‌نشده</span>}
          </div>
          <div className="search-wrap" style={{ minWidth: "220px", maxWidth: "360px", flex: 1 }}>
            <span className="search-ico"><Search size={14} /></span>
            <input
              type="text"
              className="search-input"
              placeholder="جستجوی سریع تنظیمات (مثلاً تاریخچه، پیشوند، حقوق، لوگو)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button type="button" className="search-clear" onClick={() => setSearch("")}>
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Single-Open Accordion List */}
      <div className="space-y-2">
        {visibleSections.map((sec) => {
          const isOpen = isSearching ? true : openAcc === sec.id;
          return (
            <div
              key={sec.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1c2e] shadow-sm overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setOpenAcc((prev) => (prev === sec.id ? null : sec.id))}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-right hover:bg-slate-50 dark:hover:bg-slate-800/50 transition cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    {sec.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-xs sm:text-sm">{sec.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{sec.subtitle}</div>
                  </div>
                </div>
                <span className="shrink-0 text-slate-400">
                  {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
              </button>

              {isOpen && (
                <div className="px-4 pb-4 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
                  {/* SECTION 1: GENERAL */}
                  {sec.id === "general" && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div className="space-y-2.5">
                        <div>
                          <label className="field-label">نام پروژه</label>
                          <input className="field-input" value={setForm.projectName} onChange={(e) => setSetForm({ ...setForm, projectName: e.target.value })} />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="field-label">نام شرکت</label>
                            <input className="field-input" value={setForm.companyName} onChange={(e) => setSetForm({ ...setForm, companyName: e.target.value })} />
                          </div>
                          <div>
                            <label className="field-label">ساب‌دامین</label>
                            <input className="field-input" dir="ltr" style={{ textAlign: "left" }} value={setForm.subdomainLabel} onChange={(e) => setSetForm({ ...setForm, subdomainLabel: e.target.value })} />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                          <div className="text-[11px] font-bold">لوگوی اصلی شرکت</div>
                          <div className="flex items-center gap-2.5">
                            <div className="logo-preview-box" style={{ width: 42, height: 42 }}>
                              {data.settings.logoDataUrl ? <img src={data.settings.logoDataUrl} alt="لوگو" /> : <DefaultLogoSvg size={34} />}
                            </div>
                            <div className="flex flex-col gap-1">
                              <label className="btn-secondary text-[11px] py-1 px-2 cursor-pointer">
                                <Upload size={12} /> آپلود
                                <input
                                  type="file"
                                  accept="image/*"
                                  style={{ display: "none" }}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (!f) return;
                                    const rd = new FileReader();
                                    rd.onload = () => savePatch({ logoDataUrl: String(rd.result || "") }, "لوگوی شرکت ذخیره شد.");
                                    rd.readAsDataURL(f);
                                  }}
                                />
                              </label>
                              {data.settings.logoDataUrl && (
                                <button type="button" className="btn-danger text-[10.5px] py-0.5 px-2" onClick={() => savePatch({ logoDataUrl: "" }, "لوگو حذف شد.")}>حذف</button>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                          <div className="text-[11px] font-bold">فاوآیکون و آیکون نصب (PWA)</div>
                          <div className="flex items-center gap-2.5">
                            <div className="logo-preview-box" style={{ width: 42, height: 42 }}>
                              {data.settings.appIconDataUrl ? (
                                <img src={data.settings.appIconDataUrl} alt="آیکون" />
                              ) : data.settings.logoDataUrl ? (
                                <img src={data.settings.logoDataUrl} alt="آیکون" style={{ opacity: 0.6 }} />
                              ) : (
                                <DefaultLogoSvg size={34} />
                              )}
                            </div>
                            <div className="flex flex-col gap-1">
                              <label className="btn-primary text-[11px] py-1 px-2 cursor-pointer">
                                <Upload size={12} /> آپلود (۱۹۲/۵۱۲)
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/x-icon"
                                  style={{ display: "none" }}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (!f) return;
                                    const rd = new FileReader();
                                    rd.onload = () => {
                                      const rawUrl = String(rd.result || "");
                                      const img = new Image();
                                      img.onload = () => {
                                        try {
                                          const renderPng = (sz: number) => {
                                            const c = document.createElement("canvas");
                                            c.width = sz;
                                            c.height = sz;
                                            const ctx = c.getContext("2d");
                                            if (!ctx) return "";
                                            ctx.clearRect(0, 0, sz, sz);
                                            const scale = Math.min(sz / img.width, sz / img.height);
                                            const dw = img.width * scale;
                                            const dh = img.height * scale;
                                            ctx.drawImage(img, (sz - dw) / 2, (sz - dh) / 2, dw, dh);
                                            return c.toDataURL("image/png");
                                          };
                                          const png512 = renderPng(512);
                                          const png192 = renderPng(192);
                                          if (png512 && png192) {
                                            savePatch({ appIconDataUrl: png512, appIcon192DataUrl: png192 }, "آیکون برنامه (۱۹۲ و ۵۱۲) ذخیره شد.");
                                            return;
                                          }
                                        } catch { /* fallback */ }
                                        savePatch({ appIconDataUrl: rawUrl }, "آیکون برنامه ذخیره شد.");
                                      };
                                      img.onerror = () => savePatch({ appIconDataUrl: rawUrl }, "آیکون برنامه ذخیره شد.");
                                      img.src = rawUrl;
                                    };
                                    rd.readAsDataURL(f);
                                  }}
                                />
                              </label>
                              {data.settings.appIconDataUrl && (
                                <button type="button" className="btn-danger text-[10.5px] py-0.5 px-2" onClick={() => savePatch({ appIconDataUrl: "" }, "آیکون مجزا حذف شد.")}>حذف</button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="lg:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
                        <div className="text-xs font-bold">تعطیلات سفارشی ماه ({getMonthTitleFa(data.viewMonthKey)})</div>
                        <div className="flex flex-wrap gap-1.5">
                          {customHolidaysInView.length ? (
                            customHolidaysInView.map((h) => (
                              <span key={`${h.monthKey}_${h.jDay}`} className="badge holiday">
                                {toFa(h.jDay)} {h.title}{" "}
                                <button
                                  type="button"
                                  style={{ fontWeight: 700, marginRight: "3px" }}
                                  onClick={async () => {
                                    await fetch(`/api/holidays?monthKey=${encodeURIComponent(h.monthKey)}&jDay=${h.jDay}`, { method: "DELETE" });
                                    await onRefresh();
                                  }}
                                >
                                  ×
                                </button>
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-slate-500">تعطیلی سفارشی ثبت نشده است.</span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2 items-center">
                          <input type="number" min={1} max={31} className="field-input" style={{ width: "86px" }} placeholder="روز" value={holDay} onChange={(e) => setHolDay(e.target.value)} />
                          <input className="field-input flex-1 min-w-[160px]" placeholder="عنوان تعطیلی رسمی" value={holTitle} onChange={(e) => setHolTitle(e.target.value)} />
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={async () => {
                              const dNum = Number(holDay);
                              if (dNum < 1 || dNum > 31) { onToast("روز معتبر بین ۱ تا ۳۱ وارد کنید.", "warn"); return; }
                              const res = await fetch("/api/holidays", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ monthKey: data.viewMonthKey, jDay: dNum, title: holTitle || "تعطیل رسمی" }),
                              });
                              if (res.ok) { setHolDay(""); setHolTitle(""); onToast("تعطیلی اضافه شد.", "ok"); await onRefresh(); }
                            }}
                          >
                            افزودن
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SECTION 2: ACCESS & SUPERVISORS */}
                  {sec.id === "access" && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div className="space-y-2.5">
                        <label
                          className="flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition"
                          style={{
                            background: setForm.supervisorWorkerHistoryEnabled !== false ? "rgba(14, 165, 233, 0.08)" : "transparent",
                            borderColor: setForm.supervisorWorkerHistoryEnabled !== false ? "#0284c7" : "var(--border)",
                          }}
                        >
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={setForm.supervisorWorkerHistoryEnabled !== false}
                            onChange={(e) => setSetForm({ ...setForm, supervisorWorkerHistoryEnabled: e.target.checked })}
                          />
                          <div>
                            <div className="text-xs font-extrabold">
                              نمایش تاریخچه کارکرد تمام ماه‌های نیرو برای سرپرستان (بدون ارقام حقوق)
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              سرپرست هر بخش می‌تواند کارنامه حضور، غیبت، مرخصی و اضافه‌کاری نفرات واحد خود را در همه ماه‌ها ببیند (بدون هیچ رقم مالی).
                            </div>
                          </div>
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="field-label">مهلت قفل خودکار (ساعت)</label>
                            <input type="number" className="field-input" value={setForm.lockHours} onChange={(e) => setSetForm({ ...setForm, lockHours: Number(e.target.value) })} />
                          </div>
                          <div>
                            <label className="field-label">فرجه پیش‌فرض بازگشایی (دقیقه)</label>
                            <input type="number" min={15} max={10080} className="field-input" value={setForm.defaultUnlockMinutes || 240} onChange={(e) => setSetForm({ ...setForm, defaultUnlockMinutes: Number(e.target.value) })} />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="text-xs font-bold flex items-center gap-1.5"><ArrowLeftRight size={14} /> سیاست جابه‌جایی</div>
                        <button
                          type="button"
                          className={`policy-opt w-full text-right ${setForm.transferPolicy === "free_notify" ? "active" : ""}`}
                          onClick={() => setSetForm({ ...setForm, transferPolicy: "free_notify" })}
                        >
                          <strong className="text-xs">آزاد با اعلان به مدیر</strong>
                          <span className="wcard-sub">پس از تأیید طرفین فوراً فعال می‌شود.</span>
                        </button>
                        <button
                          type="button"
                          className={`policy-opt w-full text-right ${setForm.transferPolicy !== "free_notify" ? "active" : ""}`}
                          onClick={() => setSetForm({ ...setForm, transferPolicy: "require_approval" })}
                        >
                          <strong className="text-xs">نیازمند تأیید مدیر</strong>
                          <span className="wcard-sub">وارد کارتابل تأیید مدیر می‌شود.</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* SECTION 3: DYNAMIC CATEGORIES & CODE PREFIXES */}
                  {sec.id === "categories" && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Worker Categories */}
                      <div className="space-y-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                        <div className="text-xs font-extrabold">دسته‌بندی‌ها و پیشوند کد پرسنل (نفرات)</div>
                        <div className="space-y-1.5">
                          {workerCats.map((cat, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                              <input
                                className="field-input flex-1 text-xs"
                                value={cat.name}
                                placeholder="نام دسته"
                                onChange={(e) => {
                                  const next = workerCats.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c));
                                  updateWorkerCats(next);
                                }}
                              />
                              <input
                                className="field-input text-xs text-center font-bold"
                                dir="ltr"
                                style={{ width: "84px" }}
                                value={cat.prefix}
                                placeholder="پیشوند"
                                onChange={(e) => {
                                  const next = workerCats.map((c, i) =>
                                    i === idx ? { ...c, prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") } : c
                                  );
                                  updateWorkerCats(next);
                                }}
                              />
                              {workerCats.length > 1 && (
                                <button
                                  type="button"
                                  className="micro-btn"
                                  style={{ color: "var(--absent)" }}
                                  onClick={() => updateWorkerCats(workerCats.filter((_, i) => i !== idx))}
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 pt-2 border-t border-dashed border-slate-200 dark:border-slate-700">
                          <input
                            className="field-input flex-1 text-xs"
                            placeholder="نام دسته جدید (مثلاً پیمانکار)"
                            value={newWCatName}
                            onChange={(e) => setNewWCatName(e.target.value)}
                          />
                          <input
                            className="field-input text-xs text-center"
                            dir="ltr"
                            style={{ width: "84px" }}
                            placeholder="پیشوند (C)"
                            value={newWCatPrefix}
                            onChange={(e) => setNewWCatPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
                          />
                          <button
                            type="button"
                            className="btn-primary text-xs py-1.5 px-2.5"
                            onClick={() => {
                              if (!newWCatName.trim() || !newWCatPrefix.trim()) {
                                onToast("نام دسته و پیشوند کد الزامی است.", "warn");
                                return;
                              }
                              updateWorkerCats([...workerCats, { name: newWCatName.trim(), prefix: newWCatPrefix.trim() }]);
                              setNewWCatName("");
                              setNewWCatPrefix("");
                            }}
                          >
                            <Plus size={13} /> افزودن
                          </button>
                        </div>
                      </div>

                      {/* Machine Categories */}
                      <div className="space-y-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                        <div className="text-xs font-extrabold">گروه‌ها و پیشوند کد ماشین‌آلات</div>
                        <div className="space-y-1.5">
                          {machineCats.map((mc, idx) => (
                            <div key={`${mc.category}_${mc.ownershipType}_${idx}`} className="flex items-center gap-2">
                              <span className="badge navy text-[10px] shrink-0">
                                {mc.category === "HEAVY" ? "سنگین" : "سبک"} / {mc.ownershipType === "COMPANY" ? "شرکتی" : "استیجاری"}
                              </span>
                              <input
                                className="field-input flex-1 text-xs"
                                value={mc.name}
                                onChange={(e) => {
                                  const next = machineCats.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c));
                                  updateMachineCats(next);
                                }}
                              />
                              <input
                                className="field-input text-xs text-center font-bold"
                                dir="ltr"
                                style={{ width: "90px" }}
                                value={mc.prefix}
                                onChange={(e) => {
                                  const next = machineCats.map((c, i) =>
                                    i === idx ? { ...c, prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") } : c
                                  );
                                  updateMachineCats(next);
                                }}
                              />
                            </div>
                          ))}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          پس از ذخیره تغییرات، فرم افزودن نفر/ماشین و تولید خودکار کد بعدی مستقیماً از همین پیشوندها استفاده می‌کنند.
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SECTION 4: ATTENDANCE & PAYROLL */}
                  {sec.id === "attendance_payroll" && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="field-label">شیفت استاندارد (ساعت)</label>
                            <input type="number" className="field-input" value={setForm.standardShiftHours} onChange={(e) => setSetForm({ ...setForm, standardShiftHours: Number(e.target.value) })} />
                          </div>
                          <div>
                            <label className="field-label">ضریب اضافه‌کاری</label>
                            <input type="number" step={0.1} min={0.5} max={4} className="field-input" value={setForm.overtimeCoeff ?? 1.4} onChange={(e) => setSetForm({ ...setForm, overtimeCoeff: Number(e.target.value) })} />
                          </div>
                        </div>
                        <div>
                          <label className="field-label">فرمول محاسبه حقوق پایه</label>
                          <select className="field-select" value={setForm.payrollFormulaMode || "base24"} onChange={(e) => setSetForm({ ...setForm, payrollFormulaMode: e.target.value })}>
                            <option value="base24">مبنای ۲۴ روزه اقماری (حضور × مبلغ ۲۴ روز ÷ ۲۴)</option>
                            <option value="month_days">مبنای کل ایام ماه (۳۰/۳۱ روز)</option>
                          </select>
                        </div>
                        <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                          <input type="checkbox" checked={Boolean(setForm.includeOvertimePay)} onChange={(e) => setSetForm({ ...setForm, includeOvertimePay: e.target.checked })} />
                          احتساب اضافه‌کاری در محاسبه حقوق
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div><label className="field-label">سقف مرخصی متوالی (روز)</label><input type="number" className="field-input" value={setForm.maxLeaveDays} onChange={(e) => setSetForm({ ...setForm, maxLeaveDays: Number(e.target.value) })} /></div>
                        <div><label className="field-label">آستانه غیبت متوالی (روز)</label><input type="number" className="field-input" value={setForm.maxAbsentDays} onChange={(e) => setSetForm({ ...setForm, maxAbsentDays: Number(e.target.value) })} /></div>
                        <div><label className="field-label">اضافه‌کاری روزانه (ساعت)</label><input type="number" className="field-input" value={setForm.maxDailyOt} onChange={(e) => setSetForm({ ...setForm, maxDailyOt: Number(e.target.value) })} /></div>
                        <div><label className="field-label">اضافه‌کاری ماهانه (ساعت)</label><input type="number" className="field-input" value={setForm.maxMonthlyOt} onChange={(e) => setSetForm({ ...setForm, maxMonthlyOt: Number(e.target.value) })} /></div>
                      </div>

                      {/* Leave Quota Policy (FIXED vs ROTATIONAL) */}
                      <div className="lg:col-span-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-extrabold">الگوی سهمیه مرخصی (بند ۸ فرم FM06)</div>
                          <div className="flex items-center gap-2">
                            <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                              <input
                                type="radio"
                                name="leavePolicyMode"
                                checked={(setForm.leavePolicyMode || "FIXED") === "FIXED"}
                                onChange={() => setSetForm((prev) => ({ ...prev, leavePolicyMode: "FIXED" }))}
                              />
                              ثابت ماهانه
                            </label>
                            <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                              <input
                                type="radio"
                                name="leavePolicyMode"
                                checked={setForm.leavePolicyMode === "ROTATIONAL"}
                                onChange={() => setSetForm((prev) => ({ ...prev, leavePolicyMode: "ROTATIONAL" }))}
                              />
                              اقماری (۶ ماه اول / ۶ ماه دوم)
                            </label>
                          </div>
                        </div>

                        {(setForm.leavePolicyMode || "FIXED") === "FIXED" ? (
                          <div className="max-w-xs">
                            <label className="field-label">سهمیه مرخصی ثابت ماهانه (روز — پیش‌فرض ۲.۵)</label>
                            <input
                              type="text"
                              inputMode="decimal"
                              dir="ltr"
                              className="field-input"
                              placeholder="2.5"
                              value={monthlyQuotaStr}
                              onChange={(e) => {
                                const normalized = e.target.value
                                  .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
                                  .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
                                  .replace(/[٫,/]/g, ".")
                                  .replace(/[^0-9.]/g, "");
                                setMonthlyQuotaStr(normalized);
                                const parsed = Number(normalized);
                                if (normalized !== "" && Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 31) {
                                  setSetForm((prev) => ({ ...prev, monthlyLeaveQuota: parsed }));
                                }
                              }}
                              onBlur={() => {
                                const parsed = Number(monthlyQuotaStr);
                                const safe = Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 31 ? parsed : Number(data.settings.monthlyLeaveQuota ?? 2.5);
                                setMonthlyQuotaStr(String(safe));
                                setSetForm((prev) => ({ ...prev, monthlyLeaveQuota: safe }));
                              }}
                            />
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 space-y-1.5">
                              <div className="text-[11px] font-extrabold text-sky-700 dark:text-sky-300">نیمه اول (فروردین تا شهریور — ۳۱ روزه)</div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="field-label">روز کار</label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={31}
                                    dir="ltr"
                                    className="field-input"
                                    value={setForm.firstHalfWorkDays ?? 24}
                                    onChange={(e) => setSetForm((prev) => ({ ...prev, firstHalfWorkDays: Number(e.target.value) || 24 }))}
                                  />
                                </div>
                                <div>
                                  <label className="field-label">روز مرخصی</label>
                                  <input
                                    type="number"
                                    step={0.5}
                                    min={0}
                                    max={31}
                                    dir="ltr"
                                    className="field-input"
                                    value={setForm.firstHalfLeaveDays ?? 7}
                                    onChange={(e) => setSetForm((prev) => ({ ...prev, firstHalfLeaveDays: Number(e.target.value) }))}
                                  />
                                </div>
                              </div>
                            </div>
                            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 space-y-1.5">
                              <div className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">نیمه دوم (مهر تا اسفند — ۳۰ روزه)</div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="field-label">روز کار</label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={30}
                                    dir="ltr"
                                    className="field-input"
                                    value={setForm.secondHalfWorkDays ?? 24}
                                    onChange={(e) => setSetForm((prev) => ({ ...prev, secondHalfWorkDays: Number(e.target.value) || 24 }))}
                                  />
                                </div>
                                <div>
                                  <label className="field-label">روز مرخصی</label>
                                  <input
                                    type="number"
                                    step={0.5}
                                    min={0}
                                    max={30}
                                    dir="ltr"
                                    className="field-input"
                                    value={setForm.secondHalfLeaveDays ?? 6}
                                    onChange={(e) => setSetForm((prev) => ({ ...prev, secondHalfLeaveDays: Number(e.target.value) }))}
                                  />
                                </div>
                              </div>
                            </div>
                            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 space-y-1.5">
                              <div className="text-[11px] font-extrabold text-amber-700 dark:text-amber-300">اسفند غیرکبیسه (۲۹ روزه)</div>
                              <label className="field-label">اختلاف ۱ روز از کجا کسر شود؟</label>
                              <select
                                className="field-select"
                                value={setForm.esfandNonLeapMode || "DEDUCT_WORK"}
                                onChange={(e) => setSetForm((prev) => ({ ...prev, esfandNonLeapMode: e.target.value }))}
                              >
                                <option value="DEDUCT_WORK">کسر از روز کار (مرخصی ثابت)</option>
                                <option value="DEDUCT_LEAVE">کسر از سهمیه مرخصی</option>
                              </select>
                              <div className="text-[10px] text-slate-500">در سال کبیسه (اسفند ۳۰ روزه) دقیقاً مطابق نیمه دوم محاسبه می‌شود.</div>
                            </div>
                          </div>
                        )}

                        {/* Travel Days (توراهی) */}
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(setForm.travelDaysEnabled)}
                              onChange={(e) => setSetForm((prev) => ({ ...prev, travelDaysEnabled: e.target.checked }))}
                            />
                            فعال‌سازی «روزهای توراهی» در فرم مرخصی FM06 (حضور عادی بدون کسر سهمیه و بدون ناهار آبدارخانه)
                          </label>
                          {Boolean(setForm.travelDaysEnabled) && (
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">جایگاه توراهی:</span>
                              <select
                                className="field-select"
                                style={{ width: "auto", minWidth: "150px" }}
                                value={setForm.travelDaysPosition || "START"}
                                onChange={(e) => setSetForm((prev) => ({ ...prev, travelDaysPosition: e.target.value }))}
                              >
                                <option value="START">ابتدای مرخصی</option>
                                <option value="END">انتهای مرخصی</option>
                              </select>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="lg:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
                        <div className="text-xs font-bold">تغییر گروهی حقوق و نرخ ماشین‌آلات از تاریخ خاص</div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                          <select className="field-select" value={bulkRateKind} onChange={(e) => { setBulkRateKind(e.target.value as "worker" | "machine"); setBulkRateFilter("all"); }}>
                            <option value="worker">حقوق پرسنل</option>
                            <option value="machine">نرخ ماشین‌آلات</option>
                          </select>
                          <select className="field-select" value={bulkRateFilter} onChange={(e) => setBulkRateFilter(e.target.value)}>
                            <option value="all">همه فعال</option>
                            {bulkRateKind === "worker"
                              ? workerCats.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)
                              : (
                                <>
                                  <option value="LIGHT">سبک</option>
                                  <option value="HEAVY">سنگین</option>
                                </>
                              )}
                          </select>
                          <input className="field-input" dir="ltr" value={bulkRateDate} onChange={(e) => setBulkRateDate(e.target.value)} />
                          <select className="field-select" value={bulkRateMode} onChange={(e) => setBulkRateMode(e.target.value as "percent" | "fixed")}>
                            <option value="percent">درصدی (٪)</option>
                            <option value="fixed">مبلغ ثابت</option>
                          </select>
                          <input type="number" className="field-input" dir="ltr" value={bulkRateVal} onChange={(e) => setBulkRateVal(e.target.value)} />
                          <button
                            type="button"
                            className="btn-amber justify-center"
                            disabled={bulkRateBusy}
                            onClick={async () => {
                              const val = Number(bulkRateVal);
                              if (!Number.isFinite(val) || val === 0) { onToast("مقدار نامعتبر است.", "warn"); return; }
                              if (!window.confirm(`اعمال افزایش ${bulkRateMode === "percent" ? `${val}%` : `${val} ریال`} از تاریخ ${bulkRateDate}؟`)) return;
                              setBulkRateBusy(true);
                              try {
                                const res = await fetch("/api/rates", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ mode: "bulk", kind: bulkRateKind, effectiveFromDate: bulkRateDate, changeType: bulkRateMode, value: val, filter: bulkRateFilter, reason: bulkRateReason }),
                                });
                                const out = await res.json();
                                if (!res.ok) onToast(out.error || "خطا", "warn");
                                else { onToast(`نرخ جدید برای ${toFa(out.count)} مورد ثبت شد.`, "ok"); await onRefresh(); }
                              } finally { setBulkRateBusy(false); }
                            }}
                          >
                            {bulkRateBusy ? "..." : "اعمال"}
                          </button>
                        </div>
                        <input className="field-input" placeholder="توضیح علت تغییر نرخ..." value={bulkRateReason} onChange={(e) => setBulkRateReason(e.target.value)} />
                      </div>
                    </div>
                  )}

                  {/* SECTION 5: MACHINERY & PANTRY */}
                  {sec.id === "machinery_pantry" && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          <div><label className="field-label">خرابی متوالی دستگاه (روز)</label><input type="number" className="field-input" value={setForm.maxBreakdownDays} onChange={(e) => setSetForm({ ...setForm, maxBreakdownDays: Number(e.target.value) })} /></div>
                          <div><label className="field-label">استندبای طولانی (روز)</label><input type="number" className="field-input" value={setForm.maxStandbyDays} onChange={(e) => setSetForm({ ...setForm, maxStandbyDays: Number(e.target.value) })} /></div>
                        </div>
                        <div>
                          <label className="field-label">مبنای محاسبه ماهانه ماشین‌آلات (۳۰/۳۱ روزه و اسفند کبیسه)</label>
                          <select
                            className="field-select"
                            value={setForm.machineryMonthBasis || "ACTUAL_DAYS"}
                            onChange={(e) => setSetForm({ ...setForm, machineryMonthBasis: e.target.value })}
                          >
                            <option value="ACTUAL_DAYS">روز واقعی ماه شمسی (۳۱ / ۳۰ / ۲۹ و در کبیسه ۳۰ روز)</option>
                            <option value="FIXED_30">ثابت ۳۰ روزه در همه ماه‌ها</option>
                          </select>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                          <input type="checkbox" checked={setForm.pantryReminderEnabled !== false} onChange={(e) => setSetForm({ ...setForm, pantryReminderEnabled: e.target.checked })} />
                          ارسال یادآور خودکار ساعت ۰۹:۰۰ صبح برای ثبت ناهار
                        </label>
                        <label className="flex items-center gap-2 text-xs cursor-pointer">
                          <input type="checkbox" checked={Boolean(setForm.pantryDinnerEnabled)} onChange={(e) => setSetForm({ ...setForm, pantryDinnerEnabled: e.target.checked })} />
                          فعال‌سازی ستون «شام» در پنل آبدارخانه
                        </label>
                        <label className="flex items-center gap-2 text-xs cursor-pointer">
                          <input type="checkbox" checked={Boolean(setForm.pantryBreakfastEnabled)} onChange={(e) => setSetForm({ ...setForm, pantryBreakfastEnabled: e.target.checked })} />
                          فعال‌سازی ستون «صبحانه» در پنل آبدارخانه
                        </label>
                      </div>
                    </div>
                  )}

                  {/* SECTION 6: REPORTS, PRINT & BACKUP */}
                  {sec.id === "reports_backup" && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div className="grid grid-cols-3 gap-2">
                        <div><label className="field-label">ستون اول</label><input className="field-input" value={setForm.sigPreparer || ""} onChange={(e) => setSetForm({ ...setForm, sigPreparer: e.target.value })} /></div>
                        <div><label className="field-label">ستون دوم</label><input className="field-input" value={setForm.sigReviewer || ""} onChange={(e) => setSetForm({ ...setForm, sigReviewer: e.target.value })} /></div>
                        <div><label className="field-label">ستون سوم</label><input className="field-input" value={setForm.sigApprover || ""} onChange={(e) => setSetForm({ ...setForm, sigApprover: e.target.value })} /></div>
                      </div>
                      <div className="flex flex-wrap gap-2 items-end">
                        <select className="field-select flex-1 min-w-[160px]" value={impMode} onChange={(e) => setImpMode(e.target.value as "personnel_monthly" | "machinery_light" | "machinery_heavy")}>
                          <option value="personnel_monthly">کارکرد ماهانه پرسنل انسانی</option>
                          <option value="machinery_light">روکش ماشین‌آلات سبک</option>
                          <option value="machinery_heavy">روکش ماشین‌آلات سنگین</option>
                        </select>
                        <label className="btn-amber cursor-pointer">
                          <Upload size={14} /> {impBusy ? "..." : "ورود Excel"}
                          <input
                            type="file"
                            accept=".xlsx,.xls"
                            style={{ display: "none" }}
                            disabled={impBusy}
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              if (!f) return;
                              setImpBusy(true);
                              try {
                                const fd = new FormData();
                                fd.append("file", f);
                                fd.append("mode", impMode);
                                fd.append("monthKey", data.viewMonthKey);
                                const res = await fetch("/api/import/excel", { method: "POST", body: fd });
                                const out = await res.json();
                                if (!res.ok) onToast(out.error || "خطا", "warn");
                                else { onToast(`ورود موفق: ${toFa(out.matched)} تطبیق، ${toFa(out.recordsUpserted)} رکورد.`, "ok"); await onRefresh(); }
                              } finally { setImpBusy(false); }
                            }}
                          />
                        </label>
                      </div>
                      <div className="lg:col-span-2 flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                        <a className="btn-primary" href="/api/backup" style={{ textDecoration: "none" }}>
                          <Download size={14} /> دانلود بکاپ کامل JSON
                        </a>
                        <a className="btn-secondary" href="/api/backup/sqlite" style={{ textDecoration: "none" }}>
                          <Database size={14} /> دانلود دیتابیس SQLite (.db)
                        </a>
                        <label className="btn-amber cursor-pointer">
                          <Upload size={14} /> بازیابی بکاپ JSON
                          <input
                            type="file"
                            accept=".json,application/json"
                            style={{ display: "none" }}
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              if (!f) return;
                              if (!window.confirm("بازیابی فایل JSON باعث جایگزینی داده‌های کارکرد می‌شود. ادامه می‌دهید؟")) return;
                              try {
                                const txt = await f.text();
                                const res = await fetch("/api/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: txt });
                                const out = await res.json().catch(() => ({}));
                                if (!res.ok) onToast(out.error || "خطا", "warn");
                                else { onToast("بکاپ بازیابی شد.", "ok"); await onRefresh(); }
                              } catch { onToast("فایل JSON نامعتبر است.", "warn"); }
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* STICKY SAVE BAR — Appears ONLY when there are unsaved changes */}
      {hasUnsavedChanges && (
        <div className="fixed bottom-16 lg:bottom-4 left-4 right-4 lg:right-[280px] z-40 rounded-2xl bg-[#0a1628] text-white border border-amber-400/60 shadow-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 no-print">
          <div className="text-xs sm:text-sm font-bold flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
            تغییرات ذخیره‌نشده در تنظیمات دارید
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSetForm({ ...data.settings });
                setWorkerCats(parseWorkerCategories(data.settings.workerCategoriesJson));
                setMachineCats(parseMachineCategories(data.settings.machineCategoriesJson));
              }}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={13} /> بازگردانی
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={saveAllDirty}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow cursor-pointer"
            >
              <Save size={15} /> {saving ? "در حال ذخیره..." : "ذخیره تغییرات"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
