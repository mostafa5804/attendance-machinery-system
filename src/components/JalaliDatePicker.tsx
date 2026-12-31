"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import {
  JALALI_MONTHS,
  g2j,
  getDaysInJalaliMonth,
  jalaliToDateKey,
  pad2,
  toFa,
} from "@/lib/jalali";

interface Props {
  value: string; // Gregorian YYYY-MM-DD (default) or Jalali YYYY/MM/DD when mode="jalali"
  onChange: (dateVal: string) => void;
  title?: string;
  mode?: "gregorian" | "jalali";
}

const WEEK_HEADERS = ["ش", "ی", "د", "س", "چ", "پ", "ج"];
const POPUP_WIDTH = 280;
const POPUP_EST_HEIGHT = 330;

function toAsciiDigits(s: string): string {
  return s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

function getTodayJalali(): [number, number, number] {
  const now = new Date();
  return g2j(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function getJalaliWeekdayIndex(jy: number, jm: number, jd: number): number {
  const dk = jalaliToDateKey(jy, jm, jd);
  const utcDay = new Date(Date.parse(`${dk}T12:00:00Z`)).getUTCDay();
  return (utcDay + 1) % 7;
}

export function JalaliDatePicker({ value, onChange, title, mode = "gregorian" }: Props) {
  let jy = 1405;
  let jm = 10;
  let jd = 1;

  if (mode === "jalali") {
    const clean = toAsciiDigits(value || "").trim();
    const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(clean);
    if (m) {
      jy = Number(m[1]);
      jm = Math.min(12, Math.max(1, Number(m[2])));
      jd = Math.max(1, Number(m[3]));
    } else {
      [jy, jm, jd] = getTodayJalali();
    }
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [gy, gm, gd] = value.split("-").map(Number);
    [jy, jm, jd] = g2j(gy, gm, gd);
  } else {
    [jy, jm, jd] = getTodayJalali();
  }

  const maxD = getDaysInJalaliMonth(jy, jm);
  const safeDay = Math.min(jd, maxD);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(jy);
  const [viewMonth, setViewMonth] = useState(jm);
  const [pos, setPos] = useState<{ top: number; left: number; isMobile: boolean }>({
    top: 80,
    left: 16,
    isMobile: false,
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setViewYear(jy);
    setViewMonth(jm);
  }, [jy, jm, open]);

  const updatePosition = useCallback(() => {
    if (typeof window === "undefined" || !triggerRef.current) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw < 640) {
      setPos({ top: 0, left: 0, isMobile: true });
      return;
    }
    const rect = triggerRef.current.getBoundingClientRect();
    const actualH = popupRef.current?.offsetHeight || POPUP_EST_HEIGHT;
    const actualW = popupRef.current?.offsetWidth || POPUP_WIDTH;
    const gap = 6;
    const margin = 8;

    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;

    let top: number;
    if (spaceBelow >= actualH + gap) {
      top = rect.bottom + gap;
    } else if (spaceAbove >= actualH + gap) {
      top = rect.top - actualH - gap;
    } else {
      // Clamp inside viewport vertically
      top = Math.max(margin, Math.min(vh - actualH - margin, rect.bottom + gap));
    }

    // Align right edge of popup with right edge of trigger (RTL-friendly), clamped to viewport
    let left = rect.right - actualW;
    if (left < margin) {
      left = rect.left;
    }
    left = Math.max(margin, Math.min(vw - actualW - margin, left));

    setPos({ top, left, isMobile: false });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    // Re-measure once after portal renders its actual height
    const raf = requestAnimationFrame(updatePosition);
    return () => cancelAnimationFrame(raf);
  }, [open, viewYear, viewMonth, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popupRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onResizeOrScroll = () => updatePosition();

    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResizeOrScroll);
    window.addEventListener("scroll", onResizeOrScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, true);
    };
  }, [open, updatePosition]);

  const emit = (ny: number, nm: number, nd: number) => {
    const capped = Math.min(nd, getDaysInJalaliMonth(ny, nm));
    if (mode === "jalali") {
      onChange(`${ny}/${pad2(nm)}/${pad2(capped)}`);
    } else {
      onChange(jalaliToDateKey(ny, nm, capped));
    }
    setOpen(false);
  };

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const daysInView = getDaysInJalaliMonth(viewYear, viewMonth);
  const firstOffset = getJalaliWeekdayIndex(viewYear, viewMonth, 1);
  const [ty, tm, td] = getTodayJalali();
  const years = [1403, 1404, 1405, 1406, 1407, 1408];
  const allYears = years.includes(viewYear) ? years : [...years, viewYear].sort((a, b) => a - b);

  const calendarCard = (
    <div
      ref={popupRef}
      dir="rtl"
      className="w-[280px] rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-2xl p-3 space-y-2.5"
      style={
        pos.isMobile
          ? undefined
          : {
              position: "fixed",
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              zIndex: 99999,
            }
      }
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Month / Year Header */}
      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={prevMonth}
          className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
          title="ماه قبل"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-1">
          <select
            aria-label="ماه"
            className="bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg px-2 py-1 text-xs font-bold border-0 cursor-pointer"
            value={viewMonth}
            onChange={(e) => setViewMonth(Number(e.target.value))}
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {JALALI_MONTHS[m]}
              </option>
            ))}
          </select>
          <select
            aria-label="سال"
            className="bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg px-2 py-1 text-xs font-bold border-0 cursor-pointer"
            value={viewYear}
            onChange={(e) => setViewYear(Number(e.target.value))}
          >
            {allYears.map((y) => (
              <option key={y} value={y}>
                {toFa(y)}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={nextMonth}
          className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
          title="ماه بعد"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Weekday Headers */}
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400">
        {WEEK_HEADERS.map((wh, idx) => (
          <div key={wh} className={idx === 6 ? "text-rose-500" : ""}>
            {wh}
          </div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-1 text-center">
        {Array.from({ length: firstOffset }).map((_, i) => (
          <span key={`empty-${i}`} />
        ))}
        {Array.from({ length: daysInView }, (_, i) => {
          const d = i + 1;
          const isSelected = viewYear === jy && viewMonth === jm && d === safeDay;
          const isToday = viewYear === ty && viewMonth === tm && d === td;
          const isFri = (firstOffset + i) % 7 === 6;
          return (
            <button
              key={d}
              type="button"
              onClick={() => emit(viewYear, viewMonth, d)}
              className={`h-8 rounded-lg text-xs font-bold transition cursor-pointer ${
                isSelected
                  ? "bg-sky-600 text-white shadow"
                  : isToday
                  ? "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 ring-1 ring-amber-400"
                  : isFri
                  ? "text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  : "text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {toFa(d)}
            </button>
          );
        })}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700">
        <button
          type="button"
          onClick={() => emit(ty, tm, td)}
          className="text-[11px] font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
        >
          انتخاب امروز ({toFa(td)} {JALALI_MONTHS[tm]})
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
        >
          بستن
        </button>
      </div>
    </div>
  );

  const portalNode =
    open && typeof document !== "undefined"
      ? createPortal(
          pos.isMobile ? (
            <div
              className="fixed inset-0 flex items-center justify-center bg-slate-950/45 p-3"
              style={{ zIndex: 99999 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setOpen(false);
              }}
            >
              {calendarCard}
            </div>
          ) : (
            calendarCard
          ),
          document.body
        )
      : null;

  return (
    <div className="relative inline-block no-print" title={title}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-600 text-xs font-bold shadow-sm hover:border-sky-500 transition cursor-pointer whitespace-nowrap"
      >
        <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
        <span>
          {toFa(safeDay)} {JALALI_MONTHS[jm]} {toFa(jy)}
        </span>
      </button>
      {portalNode}
    </div>
  );
}
