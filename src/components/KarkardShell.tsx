"use client";

import React, { useState } from "react";
import {
  ArrowLeftRight,
  Bell,
  CalendarDays,
  ChevronDown,
  Clock,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  Sun,
  Wifi,
  WifiOff,
  X,
  ExternalLink,
} from "lucide-react";
import { toFa } from "@/lib/jalali";
import { DefaultLogoSvg } from "./LogoSvg";

export interface ShellNavItem {
  id: string;
  label: string;
  shortLabel?: string;
  group?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  badgeColor?: "red" | "amber" | "sky";
}

export interface KarkardShellProps {
  companyName: string;
  projectName: string;
  logoDataUrl: string;
  pageTitle: string;
  userFullName: string;
  userRoleLabel: string;
  unitName?: string;
  tehranClock: string;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  isOnline: boolean;
  pendingSyncCount: number;
  onFlushOffline: () => void;
  openAlerts: number;
  showAlertsBell: boolean;
  onJumpAlerts: () => void;
  viewMonthKey?: string;
  monthOptions?: { monthKey: string; label: string; isLocked?: boolean }[];
  onSwitchMonth?: (mk: string) => void;
  onOpenChangePassword: () => void;
  onLogout: () => void;
  navItems: ShellNavItem[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  hideMobileDock?: boolean;
  dualRoleOptions?: { key: string; label: string; active: boolean; onSelect: () => void }[];
  children: React.ReactNode;
}

export function KarkardShell({
  companyName,
  projectName,
  logoDataUrl,
  pageTitle,
  userFullName,
  userRoleLabel,
  unitName,
  tehranClock,
  darkMode,
  onToggleDarkMode,
  isOnline,
  pendingSyncCount,
  onFlushOffline,
  openAlerts,
  showAlertsBell,
  onJumpAlerts,
  viewMonthKey,
  monthOptions,
  onSwitchMonth,
  onOpenChangePassword,
  onLogout,
  navItems,
  activeTab,
  onSelectTab,
  hideMobileDock = false,
  dualRoleOptions,
  children,
}: KarkardShellProps) {
  const [showMobileMenu, setShowMobileMenu] = useState(false);

  const initials = (userFullName || "ک").trim().slice(0, 2);

  // Group nav items preserving insertion order
  const groups: { name: string; items: ShellNavItem[] }[] = [];
  for (const item of navItems) {
    const gName = item.group || "";
    let existing = groups.find((g) => g.name === gName);
    if (!existing) {
      existing = { name: gName, items: [] };
      groups.push(existing);
    }
    existing.items.push(item);
  }

  const hasOverflowMobile = navItems.length > 5;
  const mobileItems = hasOverflowMobile ? navItems.slice(0, 4) : navItems;
  const overflowItems = hasOverflowMobile ? navItems.slice(4) : [];
  const isOverflowActive = overflowItems.some((i) => i.id === activeTab);

  const selectAndClose = (id: string) => {
    onSelectTab(id);
    setShowMobileMenu(false);
  };

  const renderBadge = (item: ShellNavItem) => {
    if (!item.badge || item.badge <= 0) return null;
    const bg =
      item.badgeColor === "amber"
        ? "bg-amber-500 text-slate-950"
        : item.badgeColor === "sky"
        ? "bg-sky-500 text-white"
        : "bg-red-600 text-white";
    return (
      <span className={`mr-auto min-w-5 h-5 px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center ${bg}`}>
        {toFa(item.badge > 99 ? "99+" : item.badge)}
      </span>
    );
  };

  return (
    <div className="karkard-shell-root min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Deep Petrol RTL Sidebar (matches Anbar Nasr AppShell) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 bg-[#0a1628] text-slate-100 shrink-0 shadow-2xl relative overflow-hidden no-print">
        <div className="pointer-events-none absolute inset-0 bg-industrial-grid" />
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-l from-amber-400 via-sky-400 to-emerald-400 z-10" />

        {/* Brand Header */}
        <div className="relative z-10 p-5 border-b border-white/10 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white p-1.5 shrink-0 shadow-md flex items-center justify-center overflow-hidden">
            {logoDataUrl ? (
              <img src={logoDataUrl} alt="لوگو" className="w-full h-full object-contain" />
            ) : (
              <DefaultLogoSvg size={36} />
            )}
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-sm text-white truncate">
              {companyName || "شرکت نمونه صنعتی"}
            </div>
            <div className="text-[11px] text-amber-300/90 leading-snug mt-0.5 line-clamp-2 font-medium">
              {projectName || "پروژه اجرایی نمونه"}
            </div>
          </div>
        </div>

        {/* Compact Month Selector inside Desktop Sidebar (only for Manager / HR — never in top header) */}
        {viewMonthKey && monthOptions && monthOptions.length > 0 && onSwitchMonth && (
          <div className="relative z-10 px-4 pt-3 pb-1">
            <label className="block text-[10px] font-bold text-slate-400 mb-1">ماه کاری نمایش‌داده‌شده</label>
            <select
              className="w-full rounded-xl bg-white/10 border border-white/15 text-white text-xs font-bold px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-400"
              aria-label="انتخاب ماه"
              value={viewMonthKey}
              onChange={(e) => onSwitchMonth(e.target.value)}
            >
              {monthOptions.map((m) => (
                <option key={m.monthKey} value={m.monthKey} style={{ color: "#0f172a" }}>
                  {m.isLocked ? "🔒 " : ""}{m.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Grouped Navigation */}
        <nav className="relative z-10 flex-1 p-3.5 space-y-4 overflow-y-auto">
          {groups.map((grp, gi) => (
            <div key={grp.name || `g-${gi}`} className="space-y-1">
              {grp.name && (
                <div className="px-3 pb-1 text-[10px] font-bold text-slate-400 tracking-wide">
                  {grp.name}
                </div>
              )}
              {grp.items.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all text-right cursor-pointer ${
                      active
                        ? "bg-gradient-to-l from-sky-600/90 to-sky-700/80 text-white shadow-lg shadow-sky-900/40 border-r-4 border-amber-400"
                        : "text-slate-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? "text-amber-300" : ""}`} />
                    <span className="truncate">{item.label}</span>
                    {renderBadge(item)}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Profile Card */}
        <div className="relative z-10 p-4 m-3 rounded-2xl bg-white/5 border border-white/10 space-y-2.5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 font-extrabold text-xs flex items-center justify-center shrink-0 shadow">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">{userFullName}</div>
              <div className="text-[11px] text-sky-300 truncate mt-0.5">{userRoleLabel}</div>
              {unitName && <div className="text-[10px] text-slate-400 truncate">{unitName}</div>}
            </div>
          </div>

          {dualRoleOptions && dualRoleOptions.length > 1 && (
            <div className="grid grid-cols-1 gap-1 pt-1 border-t border-white/10">
              {dualRoleOptions.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={opt.onSelect}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    opt.active
                      ? "bg-amber-500 text-slate-950 font-bold"
                      : "bg-white/10 text-slate-200 hover:bg-white/20"
                  }`}
                >
                  <ArrowLeftRight className="w-3 h-3 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </button>
              ))}
            </div>
          )}

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={onOpenChangePassword}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-slate-200 transition cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              تغییر رمز
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-red-600 text-[11px] font-semibold text-slate-200 hover:text-white transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              خروج
            </button>
          </div>

          <a
            href="https://warehouse.example.com"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-white/10 text-[10.5px] text-amber-300/90 hover:bg-white/10 transition"
          >
            <ExternalLink className="w-3 h-3" />
            سامانه انبار نصر
          </a>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Frosted Sticky Header */}
        <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#0f1c2e]/90 backdrop-blur-xl border-b border-slate-200/80 dark:border-[#243650] px-3 sm:px-5 lg:px-7 h-16 flex items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setShowMobileMenu(true)}
              className="lg:hidden p-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 hover:bg-sky-50 cursor-pointer shrink-0"
              aria-label="باز کردن منو"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden w-9 h-9 rounded-xl border border-slate-200 p-0.5 bg-white shadow-sm shrink-0 flex items-center justify-center overflow-hidden">
              {logoDataUrl ? (
                <img src={logoDataUrl} alt="لوگو" className="w-full h-full object-contain" />
              ) : (
                <DefaultLogoSvg size={28} />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="font-extrabold text-slate-900 text-sm sm:text-base truncate m-0">
                {pageTitle}
              </h1>
              <div className="text-[10.5px] sm:text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5 truncate">
                <CalendarDays className="w-3 h-3 text-amber-500 shrink-0 hidden sm:inline" />
                <span className="truncate">{tehranClock || "—"}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {(!isOnline || pendingSyncCount > 0) && (
              <button
                type="button"
                onClick={pendingSyncCount > 0 ? onFlushOffline : undefined}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                  isOnline
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : "bg-red-50 border-red-200 text-red-700"
                }`}
              >
                {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">
                  {isOnline ? `همگام (${toFa(pendingSyncCount)})` : `آفلاین${pendingSyncCount > 0 ? ` (${toFa(pendingSyncCount)})` : ""}`}
                </span>
              </button>
            )}

            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#0a1628] text-amber-300 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {userRoleLabel}
            </span>

            {dualRoleOptions && dualRoleOptions.length > 1 && (
              <div className="lg:hidden relative">
                <button
                  type="button"
                  onClick={() => {
                    const idx = dualRoleOptions.findIndex((o) => o.active);
                    const next = dualRoleOptions[(idx + 1) % dualRoleOptions.length];
                    next.onSelect();
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[#0a1628] text-amber-300 text-[10.5px] font-bold cursor-pointer"
                  title="تغییر نقش"
                >
                  <ChevronDown className="w-3 h-3" />
                  <span>{dualRoleOptions.find((o) => o.active)?.label.slice(0, 8)}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleDarkMode}
              className="p-2.5 rounded-xl bg-slate-100 hover:bg-amber-50 border border-slate-200 text-slate-700 transition cursor-pointer"
              title={darkMode ? "حالت روز" : "حالت شب"}
              aria-label="تغییر تم"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>

            {showAlertsBell && (
              <button
                type="button"
                onClick={onJumpAlerts}
                className="relative p-2.5 rounded-xl bg-slate-100 hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-slate-700 transition cursor-pointer"
                aria-label="هشدارها"
              >
                <Bell className="w-4 h-4" />
                {openAlerts > 0 && (
                  <span className="absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white">
                    {toFa(openAlerts > 9 ? "9+" : openAlerts)}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onLogout}
              className="lg:hidden p-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
              aria-label="خروج"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Content Area — generous mobile bottom padding to guarantee ZERO overlap with bottom dock / sticky bar */}
        <main
          className={`flex-1 w-full max-w-[1360px] mx-auto p-3 sm:p-4 lg:p-6 overflow-x-clip ${hideMobileDock ? "pb-44 lg:pb-8" : "pb-32 lg:pb-8"}`}
          style={{ paddingBottom: hideMobileDock ? "calc(10.5rem + env(safe-area-inset-bottom, 0px))" : "calc(7.5rem + env(safe-area-inset-bottom, 0px))" }}
        >
          {children}
        </main>
      </div>

      {/* Floating Mobile Dock (hidden when Supervisor sticky save bar is active) */}
      {!hideMobileDock && navItems.length > 1 && (
        <nav
          style={{
            gridTemplateColumns: `repeat(${hasOverflowMobile ? 5 : mobileItems.length}, minmax(0, 1fr))`,
          }}
          className="lg:hidden fixed bottom-3 inset-x-3 z-30 bg-[#0a1628]/95 backdrop-blur-xl border border-white/10 rounded-2xl px-1.5 py-2 grid gap-1 shadow-2xl no-print"
        >
          {mobileItems.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition cursor-pointer ${
                  active ? "bg-sky-600 text-white font-bold shadow" : "text-slate-400 hover:text-white"
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? "text-amber-300" : ""}`} />
                <span className="text-[10px] whitespace-nowrap truncate max-w-full px-0.5">
                  {item.shortLabel || item.label}
                </span>
              </button>
            );
          })}
          {hasOverflowMobile && (
            <button
              type="button"
              onClick={() => setShowMobileMenu(true)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition cursor-pointer ${
                showMobileMenu
                  ? "bg-amber-500 text-slate-950 font-bold shadow"
                  : isOverflowActive
                  ? "bg-sky-600 text-white font-bold shadow"
                  : "text-amber-300 hover:text-white"
              }`}
            >
              <Menu className="w-4 h-4" />
              <span className="text-[10px] whitespace-nowrap">سایر منوها</span>
            </button>
          )}
        </nav>
      )}

      {/* Mobile Full Slide-Out Drawer */}
      {showMobileMenu && (
        <div className="lg:hidden fixed inset-0 z-50 flex no-print">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowMobileMenu(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-[#0a1628] text-white h-full flex flex-col shadow-2xl animate-fade-up">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white p-1 shrink-0 flex items-center justify-center overflow-hidden">
                  {logoDataUrl ? (
                    <img src={logoDataUrl} alt="لوگو" className="w-full h-full object-contain" />
                  ) : (
                    <DefaultLogoSvg size={30} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-xs truncate">{companyName}</div>
                  <div className="text-[10px] text-amber-300 truncate">{userRoleLabel}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileMenu(false)}
                className="p-1.5 rounded-lg bg-white/10 text-slate-200 cursor-pointer"
                aria-label="بستن منو"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {viewMonthKey && monthOptions && monthOptions.length > 0 && onSwitchMonth && (
              <div className="px-3 pt-3 pb-1 border-b border-white/10">
                <label className="block text-[10px] font-bold text-slate-400 mb-1">ماه کاری نمایش‌داده‌شده</label>
                <select
                  className="w-full rounded-xl bg-white/10 border border-white/15 text-white text-xs font-bold px-3 py-2 mb-2"
                  aria-label="انتخاب ماه"
                  value={viewMonthKey}
                  onChange={(e) => {
                    onSwitchMonth(e.target.value);
                    setShowMobileMenu(false);
                  }}
                >
                  {monthOptions.map((m) => (
                    <option key={m.monthKey} value={m.monthKey} style={{ color: "#0f172a" }}>
                      {m.isLocked ? "🔒 " : ""}{m.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex-1 p-3 space-y-3 overflow-y-auto">
              {groups.map((grp, gi) => (
                <div key={grp.name || `mg-${gi}`} className="space-y-1">
                  {grp.name && (
                    <div className="px-3 pb-0.5 text-[10px] font-bold text-slate-400">
                      {grp.name}
                    </div>
                  )}
                  {grp.items.map((item) => {
                    const Icon = item.icon;
                    const active = item.id === activeTab;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectAndClose(item.id)}
                        className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition text-right cursor-pointer ${
                          active
                            ? "bg-sky-600 text-white border-r-4 border-amber-400"
                            : "text-slate-300 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${active ? "text-amber-300" : ""}`} />
                        <span className="truncate">{item.label}</span>
                        {renderBadge(item)}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-white/10 bg-black/20 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{userFullName}</div>
                  {unitName && <div className="text-[10px] text-slate-400 truncate">{unitName}</div>}
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                  <Clock className="w-3 h-3" />
                </span>
              </div>

              {dualRoleOptions && dualRoleOptions.length > 1 && (
                <div className="space-y-1">
                  {dualRoleOptions.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        opt.onSelect();
                        setShowMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        opt.active ? "bg-amber-500 text-slate-950 font-bold" : "bg-white/10 text-slate-200"
                      }`}
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowMobileMenu(false);
                    onOpenChangePassword();
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  تغییر رمز
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-red-600/90 hover:bg-red-600 text-xs font-bold text-white cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  خروج
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
