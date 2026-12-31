export const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

export const JALALI_MONTHS = [
  "",
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
];

export const WEEKDAY_FA = [
  "یک‌شنبه",
  "دوشنبه",
  "سه‌شنبه",
  "چهارشنبه",
  "پنج‌شنبه",
  "جمعه",
  "شنبه",
];

export const WEEKDAY_SHORT = ["ی", "د", "س", "چ", "پ", "ج", "ش"];

export const SUPPORTED_JALALI_YEARS = [1404, 1405, 1406, 1407, 1408];

export const OFFICIAL_SOLAR_HOLIDAYS: Record<string, string> = {
  "1-1": "عید نوروز",
  "1-2": "عید نوروز",
  "1-3": "عید نوروز",
  "1-4": "عید نوروز",
  "1-12": "روز جمهوری اسلامی",
  "1-13": "روز طبیعت (سیزده‌بدر)",
  "3-14": "رحلت امام خمینی",
  "3-15": "قیام ۱۵ خرداد",
  "11-22": "پیروزی انقلاب اسلامی",
  "12-29": "روز ملی شدن صنعت نفت",
};

export function toFa(v: string | number | null | undefined): string {
  return String(v == null ? "" : v).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

export function toFaFixed(n: number | null | undefined, digits = 1): string {
  return toFa(Number(n || 0).toFixed(digits));
}

export function pad2(n: number): string {
  return n < 10 ? "0" + n : String(n);
}

export function fmtRial(v: number | null | undefined): string {
  return toFa(Math.round(Number(v) || 0).toLocaleString("en-US"));
}

export function g2j(gy: number, gm: number, gd: number): [number, number, number] {
  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 +
    365 * gy +
    Math.floor((gy2 + 3) / 4) -
    Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) +
    gd +
    g_d_m[gm - 1];
  let jy = -1595 + 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = days < 186 ? 1 + (days % 31) : 1 + ((days - 186) % 30);
  return [jy, jm, jd];
}

export function j2g(jy: number, jm: number, jd: number): [number, number, number] {
  let j = jy + 1595;
  let days =
    -355668 +
    365 * j +
    Math.floor(j / 33) * 8 +
    Math.floor(((j % 33) + 3) / 4) +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const isLeapG = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const sal_a = [0, 31, isLeapG ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  for (gm = 0; gm < 13 && gd > sal_a[gm]; gm++) {
    gd -= sal_a[gm];
  }
  return [gy, gm, gd];
}

export function jalaliToDateKey(jy: number, jm: number, jd: number): string {
  const [gy, gm, gd] = j2g(jy, jm, jd);
  return `${gy}-${pad2(gm)}-${pad2(gd)}`;
}

export function isJalaliLeap(jy: number): boolean {
  const g1 = j2g(jy, 12, 29);
  const g2 = j2g(jy + 1, 1, 1);
  const d1 = Date.UTC(g1[0], g1[1] - 1, g1[2]);
  const d2 = Date.UTC(g2[0], g2[1] - 1, g2[2]);
  return Math.round((d2 - d1) / 86400000) === 2;
}

export function isJalaliLeapYear(year: number): boolean {
  return isJalaliLeap(year);
}

export function getDaysInJalaliMonth(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

export function getJalaliMonthDays(year: number, month: number): number {
  return getDaysInJalaliMonth(year, month);
}

export function getMachineryMonthBasisDays(
  jy: number,
  jm: number,
  basis?: string | null
): number {
  if (basis === "FIXED_30") return 30;
  return getJalaliMonthDays(jy, jm);
}

export function monthKeyFrom(jy: number, jm: number): string {
  return `${jy}-${pad2(jm)}`;
}

export function parseMonthKey(mk: string | null | undefined): { jy: number; jm: number } {
  const parts = String(mk || "1405-10").split("-");
  const jy = Number(parts[0]) || 1405;
  const jm = Math.min(12, Math.max(1, Number(parts[1]) || 10));
  return { jy, jm };
}

export function getMonthTitleFa(mk: string): string {
  const { jy, jm } = parseMonthKey(mk);
  return `${JALALI_MONTHS[jm]} ${toFa(jy)}`;
}

export function getJalaliWeekday(jy: number, jm: number, jd: number): number {
  const [gy, gm, gd] = j2g(jy, jm, jd);
  return new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay(); // 0=Sun..5=Fri..6=Sat
}

export function isFridayJ(jy: number, jm: number, jd: number): boolean {
  return getJalaliWeekday(jy, jm, jd) === 5;
}

export interface HolidayInfo {
  day: number;
  title: string;
  official: boolean;
}

export interface CustomHolidayLite {
  monthKey: string;
  jDay: number;
  title: string;
}

export function getHolidayObj(
  dayNum: number,
  jy: number,
  jm: number,
  customHolidays: CustomHolidayLite[] = []
): HolidayInfo | null {
  const offKey = `${jm}-${dayNum}`;
  if (OFFICIAL_SOLAR_HOLIDAYS[offKey]) {
    return { day: dayNum, title: OFFICIAL_SOLAR_HOLIDAYS[offKey], official: true };
  }
  if (jm === 12 && dayNum === 30 && isJalaliLeap(jy)) {
    return { day: dayNum, title: "آخرین روز سال کبیسه", official: true };
  }
  const mk = monthKeyFrom(jy, jm);
  const found = customHolidays.find((h) => h.monthKey === mk && h.jDay === dayNum);
  if (found) {
    return { day: dayNum, title: found.title, official: false };
  }
  return null;
}

export function isHolidayOrFriday(
  jy: number,
  jm: number,
  jd: number,
  customHolidays: CustomHolidayLite[] = []
): boolean {
  return isFridayJ(jy, jm, jd) || Boolean(getHolidayObj(jd, jy, jm, customHolidays));
}

export function dateToKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function formatJalaliShortFromParts(jm: number, jd: number): string {
  return `${toFa(jd)} ${JALALI_MONTHS[jm]}`;
}

export function formatJalaliFullFromParts(jy: number, jm: number, jd: number): string {
  return `${toFa(jy)}/${toFa(pad2(jm))}/${toFa(pad2(jd))}`;
}

export function formatDateTimeFa(ts: string | number | Date): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || "0");
  const [, jm, jd] = g2j(get("year"), get("month"), get("day"));
  const hh = get("hour") === 24 ? 0 : get("hour");
  const mm = get("minute");
  return `${toFa(jd)} ${JALALI_MONTHS[jm]} • ${toFa(pad2(hh))}:${toFa(pad2(mm))}`;
}

export function formatDurationFa(ms: number): string {
  if (ms <= 0) return "۰۰:۰۰:۰۰";
  const s = Math.floor(ms / 1000);
  return `${toFa(pad2(Math.floor(s / 3600)))}:${toFa(pad2(Math.floor((s % 3600) / 60)))}:${toFa(pad2(s % 60))}`;
}

export function fmtTimeDec(hDec: number): string {
  const totalMin = Math.round(hDec * 60);
  const hh = Math.floor(totalMin / 60) % 24;
  const mm = totalMin % 60;
  return toFa(`${pad2(hh)}:${pad2(mm)}`);
}

export function getMachineShifts(category: "LIGHT" | "HEAVY" | "light" | "heavy", hours: number) {
  const h = Number(hours) || 0;
  const isLight = category === "LIGHT" || category === "light";
  if (h <= 0) {
    return { s1Start: "", s1End: "", s2Start: "", s2End: "", totalText: "-" };
  }
  if (isLight) {
    // Exact formula from 08-کارکرد ماشین آلات سبک.xlsx:
    // Shift 1: 07:00 to 07:00 + MIN(12, h)
    // Shift 2: if h > 12 => 19:00 to 19:00 + (h - 12)
    const s1 = Math.min(12, h);
    const s2 = h > 12 ? h - 12 : 0;
    return {
      s1Start: fmtTimeDec(7),
      s1End: fmtTimeDec(7 + s1),
      s2Start: s2 > 0 ? fmtTimeDec(19) : "",
      s2End: s2 > 0 ? fmtTimeDec(19 + s2) : "",
      totalText: fmtTimeDec(h),
    };
  }
  // Exact formula from 08-کارکرد ماشین آلات سنگین.xlsx:
  // Shift 1: 07:00 to 07:00 + MIN(5, h)  [07:00-12:00]
  // Shift 2: if h > 5  => 13:00 to 13:00 + (h - 5)  [13:00-17:00 for 9h]
  const hs1 = Math.min(5, h);
  const hs2 = h > 5 ? h - 5 : 0;
  return {
    s1Start: fmtTimeDec(7),
    s1End: fmtTimeDec(7 + hs1),
    s2Start: hs2 > 0 ? fmtTimeDec(13) : "",
    s2End: hs2 > 0 ? fmtTimeDec(13 + hs2) : "",
    totalText: fmtTimeDec(h),
  };
}

export function normalizePersian(s: string | null | undefined): string {
  return String(s || "")
    .replace(/\u200c/g, " ")
    .replace(/ي/g, "ی")
    .replace(/ئ/g, "ی")
    .replace(/ى/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/آ/g, "ا")
    .replace(/أ|إ/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

export function toAsciiDigits(s: string | null | undefined): string {
  return String(s || "")
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

export function jalaliStrToDateKey(input: string | null | undefined): string | null {
  const s = toAsciiDigits(input).trim();
  if (!s) return null;
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  if (y >= 1300 && y <= 1500) {
    const [gy, gm, gd] = j2g(y, mo, d);
    return `${gy}-${pad2(gm)}-${pad2(gd)}`;
  }
  if (y >= 1970 && y <= 2100) {
    return `${y}-${pad2(mo)}-${pad2(d)}`;
  }
  return null;
}

export function enumerateDateKeys(
  startInput: string | null | undefined,
  endInput?: string | null,
  maxDays = 31
): string[] {
  const startKey = jalaliStrToDateKey(startInput);
  if (!startKey) return [];
  const endKey = jalaliStrToDateKey(endInput) || startKey;
  const [sy, sm, sd] = startKey.split("-").map(Number);
  const [ey, em, ed] = endKey.split("-").map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  if (endMs < startMs) return [startKey];
  const out: string[] = [];
  for (let ms = startMs; ms <= endMs && out.length < maxDays; ms += 86400000) {
    const dt = new Date(ms);
    out.push(`${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`);
  }
  return out;
}

export function todayJalaliStr(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || "0");
  const [jy, jm, jd] = g2j(get("year"), get("month"), get("day"));
  return `${jy}/${pad2(jm)}/${pad2(jd)}`;
}
