import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import { getPantryDailyData } from "@/lib/pantry";
import { getVazirmatnFontCss } from "@/lib/report-font";
import {
  getDaysInJalaliMonth,
  getMonthTitleFa,
  jalaliToDateKey,
  pad2,
  parseMonthKey,
  toFa,
} from "@/lib/jalali";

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

  const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const rawMonth = req.nextUrl.searchParams.get("monthKey") || settings?.activeMonthKey || "1405-10";
  const monthKey = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : settings?.activeMonthKey || "1405-10";
  const isInline = req.nextUrl.searchParams.get("view") === "inline";
  const { jy, jm } = parseMonthKey(monthKey);
  const daysInMonth = getDaysInJalaliMonth(jy, jm);
  const monthTitle = getMonthTitleFa(monthKey);

  // Single Source of Truth: call getPantryDailyData(dateKey) for every day of the month!
  const dayDataList = await Promise.all(
    Array.from({ length: daysInMonth }, (_, i) => getPantryDailyData(jalaliToDateKey(jy, jm, i + 1)))
  );

  let totPersonnel = 0;
  let totRented = 0;
  let totClientSup = 0;
  let totGuests = 0;
  let totGrand = 0;
  let activeDays = 0;

  const days = dayDataList.map((d, idx) => {
    const jDay = idx + 1;
    const personnel = d.totals.personnelLunch;
    const rented = d.totals.rentedLunch;
    const clientSup = d.totals.clientLunch;
    const guests = d.totals.guestLunch;
    const grand = d.totals.grandLunch;

    totPersonnel += personnel;
    totRented += rented;
    totClientSup += clientSup;
    totGuests += guests;
    totGrand += grand;
    if (grand > 0) activeDays++;

    return {
      jDay,
      dateKey: d.dateKey,
      jDateShort: `${toFa(jy)}/${toFa(pad2(jm))}/${toFa(pad2(jDay))}`,
      jalaliLabel: d.jalaliLabel,
      personnel,
      rented,
      clientSup,
      guests,
      grand,
      foodNote: d.daySummary.foodNote || "",
    };
  });

  const avgDaily = activeDays > 0 ? Math.round(totGrand / activeDays) : 0;
  const companyName = settings?.companyName || "شرکت نمونه صنعتی";
  const projectName = settings?.projectName || "پروژه اجرایی نمونه";
  const fontCss = getVazirmatnFontCss();

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>گزارش ماهانه آبدارخانه — ${esc(monthTitle)}</title>
  <style>
    ${fontCss}
    :root{--bg:#f1f5f9;--card:#fff;--text:#0f172a;--sec:#475569;--muted:#64748b;--border:#e2e8f0}
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Vazirmatn',Tahoma,sans-serif;background:var(--bg);color:var(--text);font-size:13px;line-height:1.55}
    .wrap{max-width:1120px;margin:0 auto;padding:14px 12px 40px}
    .hdr{background:linear-gradient(135deg,#0a1628 0%,#132a47 100%);border-bottom:3px solid #f59e0b;color:#fff;border-radius:16px;padding:16px 20px;margin-bottom:14px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px}
    .hdr h1{font-size:1.15rem;font-weight:800}
    .hdr .proj{font-size:.82rem;color:#fcd34d}
    .btn-print{background:#f59e0b;color:#0a1628;border:none;border-radius:10px;padding:8px 14px;cursor:pointer;font-weight:800}
    .kpi-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:14px}
    @media(min-width:768px){.kpi-grid{grid-template-columns:repeat(6,1fr)}}
    .kpi{background:var(--card);border:1px solid var(--border);border-top:4px solid var(--accent,#0a1628);border-radius:14px;padding:10px 12px}
    .kpi-lbl{font-size:.73rem;color:var(--sec);font-weight:700}
    .kpi-val{font-size:1.35rem;font-weight:900;margin-top:2px}
    .card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px;margin-bottom:14px}
    .tbl-scroll{overflow-x:auto}
    table{width:100%;border-collapse:collapse;font-size:.82rem}
    th,td{padding:7px 8px;border-bottom:1px solid var(--border);text-align:center}
    th:first-child,td:first-child,th:last-child,td:last-child{text-align:right}
    thead th{background:#0a1628;color:#fff;border-bottom:2px solid #f59e0b;white-space:nowrap}
    tbody tr:nth-child(even){background:#f8fafc}
    tfoot td{background:#e0f2fe;font-weight:800;border-top:2px solid #0a1628}
    .sigs{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}
    .sig{background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:10px;text-align:center;font-weight:700;min-height:62px;color:#475569}
    @media print{
      @page{size:A4 portrait;margin:8mm}
      .no-print{display:none!important}
      body{background:#fff;font-size:10.5px}
      .wrap{padding:0;max-width:100%}
      thead{display:table-header-group}
      tr{break-inside:avoid}
      thead th{background:#f1f5f9!important;color:#000!important}
      .sigs{break-inside:avoid}
    }
  </style>
</head>
<body>
<div class="wrap">
  <header class="hdr">
    <div>
      <h1>گزارش ماهانه آبدارخانه و تغذیه — ${esc(monthTitle)}</h1>
      <div class="proj">${esc(companyName)} — ${esc(projectName)}</div>
    </div>
    <button type="button" class="btn-print no-print" onclick="window.print()">چاپ / PDF</button>
  </header>

  <section class="kpi-grid">
    <div class="kpi" style="--accent:#0369a1"><div class="kpi-lbl">پرسنل</div><div class="kpi-val">${toFa(totPersonnel)}</div></div>
    <div class="kpi" style="--accent:#d97706"><div class="kpi-lbl">استیجاری</div><div class="kpi-val">${toFa(totRented)}</div></div>
    <div class="kpi" style="--accent:#7c3aed"><div class="kpi-lbl">کارفرما و نظارت</div><div class="kpi-val">${toFa(totClientSup)}</div></div>
    <div class="kpi" style="--accent:#0891b2"><div class="kpi-lbl">مهمانان</div><div class="kpi-val">${toFa(totGuests)}</div></div>
    <div class="kpi" style="--accent:#047857"><div class="kpi-lbl">جمع کل ماه</div><div class="kpi-val" style="color:#047857">${toFa(totGrand)}</div></div>
    <div class="kpi" style="--accent:#0a1628"><div class="kpi-lbl">میانگین روزانه</div><div class="kpi-val">${toFa(avgDaily)}</div></div>
  </section>

  <section class="card">
    <div class="tbl-scroll">
      <table>
        <thead>
          <tr>
            <th>تاریخ</th>
            <th>پرسنل</th>
            <th>استیجاری</th>
            <th>کارفرما و نظارت</th>
            <th>مهمانان</th>
            <th>جمع کل ناهار</th>
            <th>توضیحات</th>
          </tr>
        </thead>
        <tbody>
          ${days
            .map(
              (d) => `<tr data-date="${esc(d.dateKey)}">
                <td style="white-space:nowrap"><strong>${esc(d.jDateShort)}</strong> <span style="color:var(--muted);font-size:.75rem">(${esc(d.jalaliLabel)})</span></td>
                <td>${toFa(d.personnel)}</td>
                <td>${toFa(d.rented)}</td>
                <td>${toFa(d.clientSup)}</td>
                <td>${toFa(d.guests)}</td>
                <td><strong style="color:#047857">${toFa(d.grand)}</strong></td>
                <td>${esc(d.foodNote || "—")}</td>
              </tr>`
            )
            .join("")}
        </tbody>
        <tfoot>
          <tr>
            <td>جمع کل ${esc(monthTitle)} (${toFa(activeDays)} روز فعال)</td>
            <td>${toFa(totPersonnel)}</td>
            <td>${toFa(totRented)}</td>
            <td>${toFa(totClientSup)}</td>
            <td>${toFa(totGuests)}</td>
            <td>${toFa(totGrand)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>
  </section>

  <div class="sigs">
    <div class="sig">${esc(settings?.sigPreparer || "تهیه کننده")}</div>
    <div class="sig">${esc(settings?.sigReviewer || "تایید کننده")}</div>
    <div class="sig">${esc(settings?.sigApprover || "تصویب کننده")}</div>
  </div>
</div>
</body>
</html>`;

  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      ...(isInline ? {} : { "Content-Disposition": `attachment; filename="Pantry-Monthly-${monthKey}.html"` }),
    },
  });
}
