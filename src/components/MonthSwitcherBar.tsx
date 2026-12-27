"use client";

import React from "react";
import { Calendar, Lock, ClipboardCheck, ArrowLeftRight } from "lucide-react";
import {
  JALALI_MONTHS,
  SUPPORTED_JALALI_YEARS,
  getMonthTitleFa,
  monthKeyFrom,
  parseMonthKey,
  toFa,
} from "@/lib/jalali";
import type { MonthStateDTO, TransferDTO } from "@/lib/types";
import { getActiveTransfersCount, getPendingTransfersCount } from "@/lib/domain";

interface MonthBarProps {
  viewMonthKey: string;
  activeMonthKey: string;
  monthStates: MonthStateDTO[];
  isReadOnly: boolean;
  onSwitchMonth: (mk: string) => void;
  onSetActiveMonth?: () => void;
  onOpenChecklist?: () => void;
  onToggleLockMonth?: () => void;
}

export function MonthSwitcherBar({
  viewMonthKey,
  activeMonthKey,
  monthStates,
  isReadOnly,
  onSwitchMonth,
  onSetActiveMonth,
  onOpenChecklist,
  onToggleLockMonth,
}: MonthBarProps) {
  const { jy, jm } = parseMonthKey(viewMonthKey);
  const lockMap = new Map(monthStates.map((m) => [m.monthKey, m.isLocked]));
  const isLocked = Boolean(lockMap.get(viewMonthKey));
  const isActiveM = viewMonthKey === activeMonthKey;

  const keys = Array.from(
    new Set([
      "1405-04",
      "1405-05",
      "1405-06",
      "1405-07",
      "1405-08",
      "1405-09",
      "1405-10",
      ...monthStates.map((m) => m.monthKey),
      viewMonthKey,
      activeMonthKey,
    ])
  ).sort();

  return (
    <section className="month-bar no-print">
      <div className="month-bar-left">
        <Calendar size={15} />
        <select
          className="month-sel"
          aria-label="انتخاب سال"
          value={jy}
          onChange={(e) => onSwitchMonth(monthKeyFrom(Number(e.target.value), jm))}
        >
          {SUPPORTED_JALALI_YEARS.map((y) => (
            <option key={y} value={y}>
              {toFa(y)}
            </option>
          ))}
        </select>
        <select
          className="month-sel"
          aria-label="انتخاب ماه"
          value={jm}
          onChange={(e) => onSwitchMonth(monthKeyFrom(jy, Number(e.target.value)))}
        >
          {JALALI_MONTHS.slice(1).map((mName, idx) => (
            <option key={idx + 1} value={idx + 1}>
              {mName}
            </option>
          ))}
        </select>
        <div className="month-pill-strip">
          {keys.map((k) => {
            const lk = Boolean(lockMap.get(k));
            const act = k === activeMonthKey;
            const cls =
              "month-chip" +
              (k === viewMonthKey ? " active" : "") +
              (act ? " is-active-m" : "") +
              (lk ? " is-locked-m" : "");
            return (
              <button key={k} type="button" className={cls} onClick={() => onSwitchMonth(k)}>
                {lk && <Lock size={11} />}
                {getMonthTitleFa(k)}
                {act ? " •" : ""}
              </button>
            );
          })}
        </div>
      </div>

      <div className="month-bar-right">
        {isLocked ? (
          <span className="badge err">
            <Lock size={11} /> ماه قفل‌شده
          </span>
        ) : (
          <span className="badge ok">ماه باز</span>
        )}
        {isActiveM ? (
          <span className="badge warn">ماه فعال سرپرستان</span>
        ) : (
          !isReadOnly &&
          onSetActiveMonth && (
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: "4px 9px", fontSize: "11px" }}
              onClick={onSetActiveMonth}
            >
              تعیین ماه فعال
            </button>
          )
        )}
        {!isReadOnly && onOpenChecklist && (
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "4px 9px", fontSize: "11px" }}
            onClick={onOpenChecklist}
          >
            <ClipboardCheck size={13} /> چک‌لیست بستن ماه
          </button>
        )}
        {!isReadOnly && onToggleLockMonth && (
          <button
            type="button"
            className={isLocked ? "btn-secondary" : "btn-amber"}
            style={{ padding: "4px 9px", fontSize: "11px" }}
            onClick={onToggleLockMonth}
          >
            {isLocked ? "بازگشایی قفل ماه" : "قفل نهایی ماه"}
          </button>
        )}
      </div>
    </section>
  );
}

export function ActiveTransfersStrip({
  transfers,
  onJumpTransfers,
}: {
  transfers: TransferDTO[];
  onJumpTransfers: () => void;
}) {
  const pend = getPendingTransfersCount(transfers);
  const act = getActiveTransfersCount(transfers);
  return (
    <div className={`active-strip no-print ${pend > 0 ? "" : "clean"}`}>
      <div style={{ display: "flex", alignItems: "center", gap: "7px", flexWrap: "wrap" }}>
        <ArrowLeftRight size={14} />
        <strong>جابه‌جایی‌های فعال و امروز:</strong>
        <span className="badge ok">{toFa(act)} مورد فعال</span>
        <span className={`badge ${pend > 0 ? "warn" : "ok"}`}>{toFa(pend)} در انتظار تأیید</span>
      </div>
      <button
        type="button"
        className="btn-secondary"
        style={{ padding: "4px 9px", fontSize: "11px" }}
        onClick={onJumpTransfers}
      >
        مشاهده کارتابل جابه‌جایی
      </button>
    </div>
  );
}
