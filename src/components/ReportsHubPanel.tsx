"use client";

import React, { useState } from "react";
import {
  Calendar,
  Download,
  ExternalLink,
  FileBarChart2,
  FileSpreadsheet,
  Printer,
  Truck,
  Users,
  Utensils,
  Wallet,
} from "lucide-react";
import { getMonthTitleFa } from "@/lib/jalali";
import type { BootstrapResponse } from "@/lib/types";
import { JalaliDatePicker } from "./JalaliDatePicker";
import type { ManagerTab } from "./ManagerView";

interface Props {
  data: BootstrapResponse;
  onSwitchMonth: (mk: string) => void;
  onJumpTab: (tab: ManagerTab) => void;
  onOpenOfficialMehr: (unitId: string) => void;
  onOpenOfficialMordad: (unitId: string) => void;
}

export function ReportsHubPanel({
  data,
  onSwitchMonth,
  onJumpTab,
  onOpenOfficialMehr,
  onOpenOfficialMordad,
}: Props) {
  const [dateKey, setDateKey] = useState(data.liveDays[0]?.key || "");
  const monthKey = data.viewMonthKey || data.settings.activeMonthKey;
  const monthTitle = getMonthTitleFa(monthKey);

  const dkEnc = encodeURIComponent(dateKey);
  const mkEnc = encodeURIComponent(monthKey);

  return (
    <div className="space-y-4">
      {/* Deep Petrol Shared Report Controls Header */}
      <section className="rounded-3xl bg-gradient-to-l from-[#0a1628] via-[#102947] to-[#07111f] text-white p-5 sm:p-6 shadow-xl relative overflow-visible no-print">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
          <div className="absolute inset-0 bg-industrial-grid" />
          <div className="absolute -top-16 -left-16 w-64 h-64 rounded-full bg-sky-500/20 blur-3xl" />
          <div className="absolute -bottom-16 -right-16 w-64 h-64 rounded-full bg-amber-500/15 blur-3xl" />
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shadow-lg shrink-0">
              <FileBarChart2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold m-0">
                مرکز تجمیعی گزارشات سامانه
              </h2>
              <p className="text-[11.5px] text-slate-300 mt-0.5 m-0">
                تمام گزارش‌های روزانه و ماهانه آبدارخانه، پرسنل و ماشین‌آلات با فونت فارسی وزیرمتن (قابل مشاهده و اشتراک‌گذاری آفلاین)
              </p>
            </div>
          </div>
        </div>

        {/* Shared Daily Date + Monthly Period Filters */}
        <div className="relative z-10 mt-4 pt-4 border-t border-white/10 grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white/10 border border-white/15 p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Calendar className="w-3.5 h-3.5" />
              تاریخ گزارش‌های روزانه:
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {data.liveDays.slice(0, 4).map((d) => (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => setDateKey(d.key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                    dateKey === d.key
                      ? "bg-amber-500 text-slate-950 shadow"
                      : "bg-white/10 text-slate-200 hover:bg-white/20"
                  }`}
                >
                  {d.label} ({d.shortJalali})
                </button>
              ))}
              <div className="mr-auto bg-white/10 rounded-xl px-2 py-0.5">
                <JalaliDatePicker value={dateKey} onChange={setDateKey} title="انتخاب تاریخ شمسی گزارش" />
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white/10 border border-white/15 p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              دوره گزارش‌های ماهانه:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="field-select flex-1 min-w-[180px]"
                style={{
                  background: "rgba(255,255,255,0.12)",
                  color: "#ffffff",
                  borderColor: "rgba(255,255,255,0.22)",
                }}
                value={monthKey}
                onChange={(e) => onSwitchMonth(e.target.value)}
              >
                {data.monthStates.map((m) => (
                  <option key={m.monthKey} value={m.monthKey} style={{ color: "#0f172a" }}>
                    {getMonthTitleFa(m.monthKey)}
                  </option>
                ))}
              </select>
              <span className="text-[11px] text-slate-300 whitespace-nowrap">
                فعال: <strong className="text-white">{monthTitle}</strong>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Unified Report Domain Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. PANTRY REPORTS */}
        <article className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-100 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shadow shrink-0">
              <Utensils className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-slate-900 m-0">گزارشات آبدارخانه و تغذیه</h3>
              <p className="text-[11px] text-slate-500 m-0">آمار تجمیعی غذا (بدون اطلاعات شخصی)</p>
            </div>
          </div>

          <div className="p-4 space-y-2.5 flex-1">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <div className="text-xs font-bold text-slate-800">گزارش روزانه آبدارخانه (HTML)</div>
              <div className="flex gap-2">
                <a
                  href={`/api/export/daily-pantry-html?dateKey=${dkEnc}&view=inline`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0a1628] hover:bg-[#132a47] text-white text-xs font-bold transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-amber-300" /> مشاهده
                </a>
                <a
                  href={`/api/export/daily-pantry-html?dateKey=${dkEnc}`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
                >
                  <Download className="w-3.5 h-3.5" /> دانلود
                </a>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <div className="text-xs font-bold text-slate-800">گزارش ماهانه آبدارخانه — {monthTitle}</div>
              <div className="flex gap-2">
                <a
                  href={`/api/export/monthly-pantry-html?monthKey=${mkEnc}&view=inline`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0a1628] hover:bg-[#132a47] text-white text-xs font-bold transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-amber-300" /> مشاهده
                </a>
                <a
                  href={`/api/export/monthly-pantry-html?monthKey=${mkEnc}`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
                >
                  <Download className="w-3.5 h-3.5" /> دانلود
                </a>
              </div>
            </div>
          </div>

          <div className="px-4 pb-4">
            <button
              type="button"
              onClick={() => onJumpTab("pantry")}
              className="w-full py-2 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              ورود به پنل آبدارخانه
            </button>
          </div>
        </article>

        {/* 2. PERSONNEL REPORTS */}
        <article className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-100 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 text-white flex items-center justify-center shadow shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-slate-900 m-0">گزارشات پرسنل (نفرات)</h3>
              <p className="text-[11px] text-slate-500 m-0">جدول فشرده واحدها، حضور و غیاب و حقوق</p>
            </div>
          </div>

          <div className="p-4 space-y-2.5 flex-1">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <div className="text-xs font-bold text-slate-800">گزارش روزانه پرسنل (HTML)</div>
              <div className="flex gap-2">
                <a
                  href={`/api/export/daily-personnel-html?dateKey=${dkEnc}&view=inline`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0a1628] hover:bg-[#132a47] text-white text-xs font-bold transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-sky-300" /> مشاهده
                </a>
                <a
                  href={`/api/export/daily-personnel-html?dateKey=${dkEnc}`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition"
                >
                  <Download className="w-3.5 h-3.5" /> دانلود
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => onOpenOfficialMehr("all")}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> فرم رسمی حضور و غیاب (مهر ۱۴۰۵)
              </button>
              <button
                type="button"
                onClick={() => onOpenOfficialMordad("all")}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" /> فرم رسمی حقوق (مرداد ۱۴۰۵)
              </button>
              <a
                href={`/api/export/personnel?monthKey=${mkEnc}&format=xlsx`}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-xs font-bold transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> دانلود Excel ماتریس پرسنل ({monthTitle})
              </a>
            </div>
          </div>

          <div className="px-4 pb-4">
            <button
              type="button"
              onClick={() => onJumpTab("monthly")}
              className="w-full py-2 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              مشاهده ماتریس ماهانه نفرات
            </button>
          </div>
        </article>

        {/* 3. MACHINERY REPORTS */}
        <article className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-100 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 text-white flex items-center justify-center shadow shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-slate-900 m-0">گزارشات ماشین‌آلات</h3>
              <p className="text-[11px] text-slate-500 m-0">خلاصه روزانه سبک و سنگین + روکش ماهانه</p>
            </div>
          </div>

          <div className="p-4 space-y-2.5 flex-1">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <div className="text-xs font-bold text-slate-800">گزارش روزانه ماشین‌آلات (HTML)</div>
              <div className="flex gap-2">
                <a
                  href={`/api/export/daily-machinery-html?dateKey=${dkEnc}&view=inline`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0a1628] hover:bg-[#132a47] text-white text-xs font-bold transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-amber-300" /> مشاهده
                </a>
                <a
                  href={`/api/export/daily-machinery-html?dateKey=${dkEnc}`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition"
                >
                  <Download className="w-3.5 h-3.5" /> دانلود
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <a
                href={`/api/export/machinery?monthKey=${mkEnc}&category=LIGHT&format=xlsx`}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 text-xs font-bold transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-sky-700" /> روکش ماهانه ماشین‌آلات سبک ({monthTitle})
              </a>
              <a
                href={`/api/export/machinery?monthKey=${mkEnc}&category=HEAVY&format=xlsx`}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-amber-700" /> روکش ماهانه ماشین‌آلات سنگین ({monthTitle})
              </a>
            </div>
          </div>

          <div className="px-4 pb-4">
            <button
              type="button"
              onClick={() => onJumpTab("monthlyMachines")}
              className="w-full py-2 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              مشاهده ماتریس ماهانه ماشین‌آلات
            </button>
          </div>
        </article>
      </div>
    </div>
  );
}
