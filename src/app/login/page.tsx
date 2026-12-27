"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Lock,
  LogIn,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { g2j, JALALI_MONTHS, toFa, WEEKDAY_FA } from "@/lib/jalali";

const THEME_STORAGE_KEY = "karkard_theme";

function getTodayJalaliLabel(): string {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || "0");
    const gy = get("year");
    const gm = get("month");
    const gd = get("day");
    const [jy, jm, jd] = g2j(gy, gm, gd);
    const wdIdx = new Date(Date.UTC(gy, gm - 1, gd, 12, 0, 0)).getUTCDay();
    return `${WEEKDAY_FA[wdIdx] || ""} ${toFa(jd)} ${JALALI_MONTHS[jm]} ${toFa(jy)}`;
  } catch {
    return "";
  }
}

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [todayLabel, setTodayLabel] = useState("");
  const [branding, setBranding] = useState<{
    companyName: string;
    projectName: string;
    logoDataUrl: string;
  }>({
    companyName: "شرکت نمونه",
    projectName: "پروژه خط انتقال گاز ۵۶ اینچ کارگاه نمونه - تبریز",
    logoDataUrl: "",
  });

  useEffect(() => {
    setTodayLabel(getTodayJalaliLabel());
    try {
      if (localStorage.getItem(THEME_STORAGE_KEY) === "dark") {
        setDarkMode(true);
        document.documentElement.setAttribute("data-theme", "dark");
        document.documentElement.classList.add("dark");
      }
    } catch {
      // ignore
    }
    fetch("/api/public/branding", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setBranding(d);
      })
      .catch(() => null);
  }, []);

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.setAttribute("data-theme", "dark");
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.removeAttribute("data-theme");
        document.documentElement.classList.remove("dark");
      }
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next ? "dark" : "light");
      } catch {
        // ignore
      }
      return next;
    });
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password, rememberMe }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "ورود ناموفق بود.");
        setLoading(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً اتصال اینترنت را بررسی کنید.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#07111f] p-4 relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-industrial-grid" />
      <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-sky-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-amber-500/15 blur-3xl" />

      <button
        type="button"
        onClick={toggleTheme}
        className="absolute top-4 left-4 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold backdrop-blur-md transition cursor-pointer"
        title={darkMode ? "تم روشن" : "تم تیره"}
      >
        {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5 text-sky-200" />}
        <span>{darkMode ? "روشن" : "تیره"}</span>
      </button>

      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.55)] border border-white/10 animate-fade-up relative z-10">
        {/* Right Deep Petrol Hero Panel — compact slim bar on mobile, full panel on desktop */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#0c1b30] via-[#102947] to-[#081526] p-4 sm:p-7 text-white flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-l from-amber-400 via-sky-400 to-emerald-400" />

          <div>
            {todayLabel && (
              <div className="hidden lg:inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] text-amber-300 font-medium">
                <Flame className="w-3.5 h-3.5" />
                {todayLabel}
              </div>
            )}

            <div className="lg:mt-5 flex items-center gap-3">
              <div className="w-12 h-12 lg:w-16 lg:h-16 bg-white rounded-2xl p-1.5 flex items-center justify-center shadow-lg shrink-0 overflow-hidden">
                {branding.logoDataUrl ? (
                  <img src={branding.logoDataUrl} alt={branding.companyName} className="w-full h-full object-contain" />
                ) : (
                  <svg width="40" height="40" viewBox="0 0 48 48" fill="none">
                    <rect width="48" height="48" rx="11" fill="#0a1628" />
                    <path d="M8 28h10l4-10 6 16 5-12 3 6h4" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                    <rect x="8" y="11" width="32" height="3.5" rx="1.75" fill="#e2e8f0" />
                    <rect x="8" y="34" width="32" height="3.5" rx="1.75" fill="#64748b" />
                  </svg>
                )}
              </div>
              <div className="min-w-0">
                <h1 className="text-base lg:text-lg font-extrabold tracking-tight text-white truncate">
                  {branding.companyName}
                </h1>
                <p className="text-[11px] lg:text-xs text-sky-300 mt-0.5 leading-snug line-clamp-2">
                  {branding.projectName}
                </p>
              </div>
            </div>

            <p className="hidden lg:block mt-4 text-xs text-slate-300 leading-7">
              سامانه یکپارچه ثبت حضور و غیاب پرسنل، کنترل ماشین‌آلات سبک و سنگین، حقوق و دستمزد و مدیریت تغذیه کارگاه.
            </p>
          </div>

          <div className="mt-6 space-y-2.5 text-xs text-slate-200 hidden lg:block">
            <div className="flex items-center gap-2.5 bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>تفکیک دقیق پرسنل و ماشین‌آلات استیجاری / شرکتی</span>
            </div>
            <div className="flex items-center gap-2.5 bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>سطح دسترسی امن بر اساس نقش سازمانی و قفل ۴۸ ساعته</span>
            </div>
            <div className="flex items-center gap-2.5 bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5">
              <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
              <span>تقویم کامل شمسی، گزارش‌های رسمی اکسل و چاپ A4</span>
            </div>
          </div>
        </div>

        {/* Left Form Panel */}
        <div className="lg:col-span-7 bg-white p-6 sm:p-10 flex flex-col justify-center">
          <div className="mb-6">
            <h2 className="text-xl font-extrabold text-slate-900">ورود به سامانه کارکرد</h2>
            <p className="text-xs text-slate-500 mt-1">
              نام کاربری و رمز عبور سازمانی خود را وارد نمایید
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" autoComplete="on">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="login-username" className="block text-xs font-bold text-slate-700 mb-1.5">
                نام کاربری
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  dir="ltr"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="username"
                  required
                  autoFocus
                  className="w-full pr-10 pl-3.5 py-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-transparent text-left transition"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-bold text-slate-700 mb-1.5">
                رمز عبور
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  name="password"
                  type={showPass ? "text" : "password"}
                  autoComplete="current-password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  required
                  className="w-full pr-10 pl-10 py-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-transparent text-left transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? "مخفی کردن رمز" : "نمایش رمز"}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs pt-1">
              <label className="flex items-center gap-2 text-slate-700 font-semibold cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded accent-sky-700"
                />
                مرا به خاطر بسپار (ورود ماندگار ۳۰ روزه)
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-gradient-to-l from-sky-700 to-sky-900 hover:from-sky-800 hover:to-slate-900 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-sky-900/20 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {loading ? "در حال ورود..." : "ورود به سامانه"}
            </button>

            <div className="pt-3 border-t border-slate-200/80 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>مدیریت • سرپرست کارگاه • سرپرست واحد • اداری • آبدارخانه</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
