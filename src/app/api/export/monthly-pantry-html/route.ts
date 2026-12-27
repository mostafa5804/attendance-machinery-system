import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import { getVazirmatnFontCss } from "@/lib/report-font";
import {
  formatJalaliFullFromParts,
  getDaysInJalaliMonth,
  getMonthTitleFa,
  jalaliToDateKey,
  parseMonthKey,
  toFa,
} from "@/lib/jalali";
import { ensureDefaultPantryGroups } from "@/app/api/pantry/daily/route";

function esc(s: string | number | null | undefined): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "شما دسترسی دریافت گزارش ماهانه آبدارخانه را ندارید." }, { status: 403 });
  }

  await ensureDefaultPantryGroups();

  const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const rawMk = req.nextUrl.searchParams.get("monthKey") || "";
  const isInline = req.nextUrl.searchParams.get("view") === "inline";
  const monthKey = /^\d{4}-\d{2}$/.test(rawMk) ? rawMk : settings?.activeMonthKey || "1405-10";
  const { jy, jm } = parseMonthKey(monthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  const monthTitle = getMonthTitleFa(monthKey);

  const [attPresent, manualCounts, summaries, groups] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where: { monthKey, status: "present" },
      select: { jDay: true, workerId: true },
    }),
    prisma.pantryManualCount.findMany({ where: { monthKey } }),
    prisma.pantryDaySummary.findMany({ where: { monthKey } }),
    prisma.pantryGroup.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
  ]);

  const presentByDay = new Map<number, Set<string>>();
  for (const r of attPresent) {
    const s = presentByDay.get(r.jDay) || new Set<string>();
    s.add(r.workerId);
    presentByDay.set(r.jDay, s);
  }

  const manualByDay = new Map<number, typeof manualCounts>();
  for (const mc of manualCounts) {
    const arr = manualByDay.get(mc.jDay) || [];
    arr.push(mc);
    manualByDay.set(mc.jDay, arr);
  }

  const sumByDay = new Map(summaries.map((s) => [s.jDay, s]));
  const groupCodeById = new Map(groups.map((g) => [g.id, g.code]));

  const days: {
    jDay: number;
    dateKey: string;
    jalaliLabel: string;
    autoPresent: number;
    supClient: number;
    guests: number;
    manualTotal: number;
    grandLunch: number;
    grandDinner: number;
    grandBreakfast: number;
    status: string;
    foodNote: string;
  }[] = [];

  let totAuto = 0,
    totSupClient = 0,
    totGuests = 0,
    totGrandLunch = 0,
    totGrandDinner = 0,
    totGrandBreakfast = 0;

  for (let d = 1; d <= daysInM; d++) {
    const autoPresent = presentByDay.get(d)?.size || 0;
    const mcs = manualByDay.get(d) || [];
    let supClient = 0,
      guests = 0,
      dinnerMan = 0,
      breakfastMan = 0;
    for (const mc of mcs) {
      const code = groupCodeById.get(mc.groupId) || "";
      if (code === "supervision_client") supClient += mc.lunchCount;
      else if (code === "guests") guests += mc.lunchCount;
      else continue;
      dinnerMan += mc.dinnerCount;
      breakfastMan += mc.breakfastCount;
    }
    const manualTotal = supClient + guests;
    const grandLunch = autoPresent + manualTotal;
    const grandDinner = autoPresent + dinnerMan;
    const grandBreakfast = autoPresent + breakfastMan;
    const sum = sumByDay.get(d);

    if (grandLunch > 0 || grandDinner > 0 || grandBreakfast > 0 || sum?.foodNote) {
      totAuto += autoPresent;
      totSupClient += supClient;
      totGuests += guests;
      totGrandLunch += grandLunch;
      totGrandDinner += grandDinner;
      totGrandBreakfast += grandBreakfast;
      days.push({
        jDay: d,
        dateKey: jalaliToDateKey(jy, jm, d),
        jalaliLabel: formatJalaliFullFromParts(jy, jm, d),
        autoPresent,
        supClient,
        guests,
        manualTotal,
        grandLunch,
        grandDinner,
        grandBreakfast,
        status: sum?.status || "open",
        foodNote: sum?.foodNote || "",
      });
    }
  }

  const totManual = totSupClient + totGuests;
  const avgDaily = days.length > 0 ? Math.round(totGrandLunch / days.length) : 0;
  const dinnerEnabled = Boolean(settings?.pantryDinnerEnabled);
  const breakfastEnabled = Boolean(settings?.pantryBreakfastEnabled);
  const companyName = settings?.companyName || "شرکت نمونه";
  const projectName = settings?.projectName || "پروژه خط انتقال گاز ۵۶ اینچ کارگاه نمونه - تبریز";
  const fontCss = getVazirmatnFontCss();

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>گزارش ماهانه آبدارخانه و تغذیه — ${esc(monthTitle)}</title>
  <style>
    ${fontCss}
    :root{--bg:#f1f5f9;--card:#fff;--text:#0f172a;--sec:#475569;--muted:#64748b;--border:#e2e8f0;--ok:#047857;--ok-bg:#ecfdf5;--ok-bd:#a7f3d0;--warn:#b45309;--warn-bg:#fffbeb;--warn-bd:#fde68a}
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Vazirmatn',Tahoma,'Segoe UI',system-ui,sans-serif;background:var(--bg);color:var(--text);font-size:13.5px;line-height:1.6}
    button{font-family:'Vazirmatn',Tahoma,'Segoe UI',system-ui,sans-serif}
    .wrap{max-width:1160px;margin:0 auto;padding:14px 12px 40px}
    .hdr{background:linear-gradient(135deg,#0a1628 0%,#132a47 100%);border-bottom:3px solid #f59e0b;color:#fff;border-radius:16px;padding:18px 20px;margin-bottom:14px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;box-shadow:0 8px 24px rgba(10,22,40,.14)}
    .hdr h1{font-size:1.22rem;font-weight:800;margin-bottom:3px}
    .hdr .proj{font-size:.86rem;color:#fcd34d}
    .meta-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .pill{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.22);border-radius:10px;padding:6px 12px}
    .pill-lbl{font-size:.68rem;color:rgba(255,255,255,.72);display:block}
    .pill-val{font-size:.88rem;font-weight:700}
    .btn-print{background:#f59e0b;color:#0a1628;border:none;border-radius:10px;padding:9px 14px;cursor:pointer;font-weight:800;font-size:.82rem}
    .kpi-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:14px}
    @media(min-width:768px){.kpi-grid{grid-template-columns:repeat(4,1fr)}}
    .kpi{background:var(--card);border:1px solid var(--border);border-top:4px solid var(--accent,#0a1628);border-radius:14px;padding:12px 14px}
    .kpi-lbl{font-size:.78rem;color:var(--sec);font-weight:600}
    .kpi-val{font-size:1.5rem;font-weight:800;margin:2px 0}
    .kpi-sub{font-size:.75rem;color:var(--muted)}
    .card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px;margin-bottom:14px}
    .card-title{font-weight:800;font-size:.94rem;margin-bottom:10px}
    .tbl-wrap{overflow-x:auto}
    table{width:100%;border-collapse:collapse;font-size:.82rem}
    th,td{padding:8px 9px;border-bottom:1px solid var(--border);text-align:center}
    th:first-child,td:first-child,th.r,td.r{text-align:right}
    thead th{background:#0a1628;color:#f8fafc;border-bottom:2px solid #f59e0b;font-weight:700;white-space:nowrap}
    tbody tr:nth-child(even){background:#f8fafc}
    tfoot td{background:#e0f2fe;font-weight:800;border-top:2px solid #0a1628}
    .empty{padding:24px;text-align:center;color:var(--muted);font-weight:600}
    .sigs{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:16px}
    .sig{background:var(--card);border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;text-align:center;font-size:.8rem;font-weight:700;min-height:68px;color:var(--sec)}
    @media(max-width:767px){
      .tbl-wrap table thead{display:none}
      .tbl-wrap table,.tbl-wrap tbody,.tbl-wrap tr,.tbl-wrap td{display:block;width:100%}
      .tbl-wrap tbody tr{border:1px solid var(--border);border-radius:12px;padding:10px;margin-bottom:8px;background:#fff!important;display:grid;grid-template-columns:1fr auto;gap:4px 8px}
      .tbl-wrap tbody td{border:none;padding:0;text-align:right}
      .m-day{grid-column:1;font-weight:800;font-size:.9rem}
      .m-tot{grid-column:2;font-weight:800;color:#047857;text-align:left!important}
      .m-sub{grid-column:1/3;font-size:.78rem;color:var(--sec)}
      .m-note{grid-column:1/3;font-size:.76rem;color:var(--muted);border-top:1px dashed var(--border);padding-top:4px;margin-top:3px}
      .tbl-wrap tfoot tr{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;padding:10px;border-radius:10px;background:#e0f2fe}
      .tbl-wrap tfoot td{border:none;padding:0;background:transparent}
      .sigs{grid-template-columns:1fr}
    }
    @media print{.no-print{display:none!important}body{background:#fff}.wrap{padding:0;max-width:100%}.tbl-wrap table thead{display:table-header-group!important}thead th{background:#f1f5f9!important;color:#0f172a!important;border-bottom:2px solid #334155!important}}
  </style>
</head>
<body>
<div class="wrap">
  <header class="hdr">
    <div>
      <h1>گزارش تجمیعی ماهانه آبدارخانه و تغذیه</h1>
      <div class="proj">${esc(companyName)} — ${esc(projectName)}</div>
    </div>
    <div class="meta-row">
      <div class="pill"><span class="pill-lbl">ماه گزارش</span><span class="pill-val">${esc(monthTitle)}</span></div>
      <div class="pill"><span class="pill-lbl">روزهای دارای آمار</span><span class="pill-val">${toFa(days.length)} روز</span></div>
      <button type="button" class="btn-print no-print" onclick="window.print()">چاپ / PDF</button>
    </div>
  </header>

  <section class="kpi-grid">
    <div class="kpi" style="--accent:#047857">
      <div class="kpi-lbl">جمع کل ناهار / تغذیه ماه</div>
      <div class="kpi-val" style="color:#047857">${toFa(totGrandLunch)} <span style="font-size:.85rem">پرس</span></div>
      <div class="kpi-sub">در ${toFa(days.length)} روز ثبت‌شده</div>
    </div>
    <div class="kpi" style="--accent:#0369a1">
      <div class="kpi-lbl">مجموع حاضرین واحدها (خودکار)</div>
      <div class="kpi-val">${toFa(totAuto)} <span style="font-size:.85rem">پرس</span></div>
      <div class="kpi-sub">دریافتی از حضور و غیاب</div>
    </div>
    <div class="kpi" style="--accent:#d97706">
      <div class="kpi-lbl">مجموع کارفرما، نظارت و مهمان</div>
      <div class="kpi-val">${toFa(totManual)} <span style="font-size:.85rem">پرس</span></div>
      <div class="kpi-sub">نظارت: ${toFa(totSupClient)} · مهمان: ${toFa(totGuests)}</div>
    </div>
    <div class="kpi" style="--accent:#0a1628">
      <div class="kpi-lbl">میانگین روزانه تغذیه</div>
      <div class="kpi-val">${toFa(avgDaily)} <span style="font-size:.85rem">پرس/روز</span></div>
      <div class="kpi-sub">بر اساس روزهای دارای آمار</div>
    </div>
    ${
      dinnerEnabled
        ? `<div class="kpi" style="--accent:#6d28d9"><div class="kpi-lbl">جمع کل شام ماه</div><div class="kpi-val">${toFa(totGrandDinner)} <span style="font-size:.85rem">پرس</span></div></div>`
        : ""
    }
    ${
      breakfastEnabled
        ? `<div class="kpi" style="--accent:#b45309"><div class="kpi-lbl">جمع کل صبحانه ماه</div><div class="kpi-val">${toFa(totGrandBreakfast)} <span style="font-size:.85rem">پرس</span></div></div>`
        : ""
    }
  </section>

  <section class="card">
    <div class="card-title">ریز آمار روزانه — ${esc(monthTitle)}</div>
    ${
      !days.length
        ? `<div class="empty">آماری برای این ماه ثبت نشده است.</div>`
        : `<div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>تاریخ</th>
            <th>حاضرین واحدها</th>
            <th>کارفرما و نظارت</th>
            <th>مهمانان</th>
            <th>جمع کل ناهار</th>
            ${dinnerEnabled ? "<th>جمع کل شام</th>" : ""}
            ${breakfastEnabled ? "<th>جمع کل صبحانه</th>" : ""}
            <th class="r">توضیحات غذا / خوراک</th>
          </tr>
        </thead>
        <tbody>
          ${days
            .map(
              (d) => `<tr>
                <td class="m-day">${esc(d.jalaliLabel)}</td>
                <td class="m-sub">خودکار: ${toFa(d.autoPresent)}</td>
                <td class="m-sub">نظارت/کارفرما: ${toFa(d.supClient)}</td>
                <td class="m-sub">مهمان: ${toFa(d.guests)}</td>
                <td class="m-tot"><strong>${toFa(d.grandLunch)}</strong></td>
                ${dinnerEnabled ? `<td class="m-sub">شام: <strong>${toFa(d.grandDinner)}</strong></td>` : ""}
                ${breakfastEnabled ? `<td class="m-sub">صبحانه: <strong>${toFa(d.grandBreakfast)}</strong></td>` : ""}
                <td class="r m-note">${esc(d.foodNote || "—")}</td>
              </tr>`
            )
            .join("")}
        </tbody>
        <tfoot>
          <tr>
            <td>جمع کل (${toFa(days.length)} روز)</td>
            <td>${toFa(totAuto)}</td>
            <td>${toFa(totSupClient)}</td>
            <td>${toFa(totGuests)}</td>
            <td>${toFa(totGrandLunch)}</td>
            ${dinnerEnabled ? `<td>${toFa(totGrandDinner)}</td>` : ""}
            ${breakfastEnabled ? `<td>${toFa(totGrandBreakfast)}</td>` : ""}
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>`
    }
  </section>

  <div class="sigs">
    <div class="sig">مسئول آبدارخانه</div>
    <div class="sig">${esc(settings?.sigReviewer || "تایید کننده")}</div>
    <div class="sig">${esc(settings?.sigApprover || "تصویب کننده")}</div>
  </div>
</div>
</body>
</html>`;

  const disposition = isInline ? "inline" : "attachment";
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `${disposition}; filename="Pantry-Monthly-${monthKey}.html"`,
    },
  });
}
