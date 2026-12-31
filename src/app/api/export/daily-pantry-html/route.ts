import { NextRequest, NextResponse } from "next/server";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import { getPantryDailyData } from "@/lib/pantry";
import { getVazirmatnFontCss } from "@/lib/report-font";
import { pad2, toFa } from "@/lib/jalali";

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
    return NextResponse.json({ error: "شما دسترسی دریافت گزارش آبدارخانه را ندارید." }, { status: 403 });
  }

  const rawDate = req.nextUrl.searchParams.get("dateKey") || "";
  const isInline = req.nextUrl.searchParams.get("view") === "inline";
  // 100% SINGLE SOURCE OF TRUTH with live Pantry UI!
  const d = await getPantryDailyData(rawDate);
  const jDateStr = `${d.jy}/${pad2(d.jm)}/${pad2(d.jd)}`;
  const companyName = d.settings?.companyName || "شرکت نمونه صنعتی";
  const projectName = d.settings?.projectName || "پروژه اجرایی نمونه";
  const fontCss = getVazirmatnFontCss();

  const includedRented = d.rentedList.filter((r) => r.included);
  const includedSup = d.supervisionWorkers.filter((w) => w.included);

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>گزارش روزانه آبدارخانه — ${esc(jDateStr)}</title>
  <style>
    ${fontCss}
    :root{--bg:#f1f5f9;--card:#fff;--text:#0f172a;--sec:#475569;--muted:#64748b;--border:#e2e8f0}
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Vazirmatn',Tahoma,sans-serif;background:var(--bg);color:var(--text);font-size:13px;line-height:1.6}
    .wrap{max-width:1040px;margin:0 auto;padding:14px 12px 40px}
    .hdr{background:linear-gradient(135deg,#0a1628 0%,#132a47 100%);border-bottom:3px solid #f59e0b;color:#fff;border-radius:16px;padding:16px 20px;margin-bottom:14px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px}
    .hdr h1{font-size:1.15rem;font-weight:800}
    .hdr .proj{font-size:.82rem;color:#fcd34d}
    .kpi-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:14px}
    @media(min-width:768px){.kpi-grid{grid-template-columns:repeat(6,1fr)}}
    .kpi{background:var(--card);border:1px solid var(--border);border-top:4px solid var(--accent,#0a1628);border-radius:14px;padding:10px 12px}
    .kpi-lbl{font-size:.73rem;color:var(--sec);font-weight:700}
    .kpi-val{font-size:1.4rem;font-weight:900;margin-top:2px}
    .kpi-sub{font-size:.68rem;color:var(--muted)}
    .card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px;margin-bottom:14px}
    .card-title{font-weight:800;font-size:.9rem;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
    table{width:100%;border-collapse:collapse;font-size:.82rem}
    th,td{padding:7px 9px;border-bottom:1px solid var(--border);text-align:center}
    th:first-child,td:first-child{text-align:right}
    thead th{background:#0a1628;color:#fff;border-bottom:2px solid #f59e0b}
    tfoot td{background:#e0f2fe;font-weight:800}
    .badge{display:inline-block;padding:1px 7px;border-radius:999px;font-size:.72rem;font-weight:700}
    .b-ok{background:#ecfdf5;color:#047857;border:1px solid #a7f3d0}
    .b-warn{background:#fffbeb;color:#b45309;border:1px solid #fde68a}
    .btn-print{background:#f59e0b;color:#0a1628;border:none;border-radius:10px;padding:8px 14px;cursor:pointer;font-weight:800}
    .sigs{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}
    .sig{background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:10px;text-align:center;font-weight:700;min-height:62px;color:#475569}
    @media print{
      @page{size:A4 portrait;margin:9mm}
      .no-print{display:none!important}
      body{background:#fff;font-size:11px}
      .wrap{padding:0;max-width:100%}
      .card{break-inside:avoid}
      thead{display:table-header-group}
      thead th{background:#f1f5f9!important;color:#000!important}
      .sigs{break-inside:avoid}
    }
  </style>
</head>
<body>
<div class="wrap">
  <header class="hdr">
    <div>
      <h1>گزارش روزانه آبدارخانه و ناهار (تفکیک ۴ بخش)</h1>
      <div class="proj">${esc(companyName)} — ${esc(projectName)} · ${esc(d.jalaliLabel)}</div>
    </div>
    <button type="button" class="btn-print no-print" onclick="window.print()">چاپ / PDF</button>
  </header>

  <section class="kpi-grid">
    <div class="kpi" style="--accent:#0369a1"><div class="kpi-lbl">۱. پرسنل</div><div class="kpi-val">${toFa(d.totals.personnelLunch)}</div></div>
    <div class="kpi" style="--accent:#d97706"><div class="kpi-lbl">۲. استیجاری</div><div class="kpi-val">${toFa(d.totals.rentedLunch)}</div><div class="kpi-sub">بدون سوئیچ تحویل</div></div>
    <div class="kpi" style="--accent:#7c3aed"><div class="kpi-lbl">۳. کارفرما و نظارت</div><div class="kpi-val">${toFa(d.totals.clientLunch)}</div><div class="kpi-sub">${toFa(d.totals.supervisionLunch)} نظارت + ${toFa(d.totals.clientManualLunch)} دستی</div></div>
    <div class="kpi" style="--accent:#0891b2"><div class="kpi-lbl">۴. مهمانان</div><div class="kpi-val">${toFa(d.totals.guestLunch)}</div></div>
    <div class="kpi" style="--accent:#047857"><div class="kpi-lbl">جمع کل ناهار</div><div class="kpi-val" style="color:#047857">${toFa(d.totals.grandLunch)}</div></div>
    <div class="kpi" style="--accent:#0f766e"><div class="kpi-lbl">تعداد تحویلی</div><div class="kpi-val" style="color:#0f766e">${toFa(d.totals.totalDelivered)}</div><div class="kpi-sub">شامل مهمانان و کارفرما</div></div>
  </section>

  ${d.daySummary.foodNote ? `<div class="card" style="background:#fffbeb;border-right:4px solid #f59e0b"><strong>توضیحات غذای روز:</strong> ${esc(d.daySummary.foodNote)}</div>` : ""}

  <section class="card">
    <div class="card-title">
      <span>۱. پرسنل به تفکیک واحد (${toFa(d.totals.submittedUnits)} از ${toFa(d.totals.totalUnits)} ثبت نهایی)</span>
      <span class="badge b-ok">${toFa(d.totals.personnelLunch)} پرس</span>
    </div>
    <table>
      <thead><tr><th>واحد سازمانی</th><th>سرپرست</th><th>حاضر</th><th>سهمیه ناهار</th><th>تحویل‌شده</th><th>وضعیت ثبت</th><th>توزیع مکانی</th></tr></thead>
      <tbody>
        ${d.units
          .map(
            (u) => `<tr>
              <td><strong>${esc(u.unitName)}</strong></td>
              <td>${esc(u.supervisorName)}</td>
              <td>${toFa(u.presentCount)}</td>
              <td><strong>${toFa(u.lunchCount)}</strong></td>
              <td>${toFa(u.deliveredCount)}</td>
              <td><span class="badge ${u.submissionStatus === "submitted" ? "b-ok" : "b-warn"}">${u.submissionStatus === "submitted" ? "ثبت‌شده" : "در انتظار"}</span></td>
              <td>${u.locationSplits.length ? u.locationSplits.map((s) => `${esc(s.location)}: ${toFa(s.count)}`).join(" | ") : "کارگاه"}</td>
            </tr>`
          )
          .join("")}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="2">جمع بخش پرسنل</td>
          <td>${toFa(d.totals.autoPresent)}</td>
          <td>${toFa(d.totals.personnelLunch)}</td>
          <td>${toFa(d.units.reduce((s, u) => s + u.deliveredCount, 0))}</td>
          <td colspan="2"></td>
        </tr>
      </tfoot>
    </table>
  </section>

  <section class="card">
    <div class="card-title">
      <span>۲. رانندگان/موجرین ماشین‌آلات استیجاری (بدون سوئیچ تحویل و ضدتکرار)</span>
      <span class="badge b-warn">${toFa(d.totals.rentedLunch)} پرس</span>
    </div>
    ${
      includedRented.length === 0
        ? `<div style="color:var(--muted);font-size:.82rem">موردی ثبت نشده است.</div>`
        : `<table>
            <thead><tr><th>ردیف</th><th>نام راننده / مالک</th><th>دستگاه(ها)</th><th>واحد</th><th>وضعیت تحویل</th></tr></thead>
            <tbody>
              ${includedRented
                .map(
                  (r, i) => `<tr>
                    <td>${toFa(i + 1)}</td>
                    <td><strong>${esc(r.displayName)}</strong></td>
                    <td>${esc(r.machines.join("، "))}</td>
                    <td>${esc(r.unitName)}</td>
                    <td>${r.delivered ? "تحویل شد ✓" : "در انتظار"}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>`
    }
  </section>

  <section class="card">
    <div class="card-title">
      <span>۳. کارفرما و نظارت (نفرات واحد نظارت + موارد دستی)</span>
      <span class="badge b-ok">${toFa(d.totals.clientLunch)} پرس</span>
    </div>
    ${
      includedSup.length === 0 && d.clientEntries.length === 0
        ? `<div style="color:var(--muted);font-size:.82rem">موردی ثبت نشده است.</div>`
        : `<table>
            <thead><tr><th>ردیف</th><th>نام و نام خانوادگی</th><th>نوع</th><th>تعداد پرس</th><th>واحد میزبان / توضیحات</th></tr></thead>
            <tbody>
              ${includedSup
                .map(
                  (w, i) => `<tr>
                    <td>${toFa(i + 1)}</td>
                    <td><strong>${esc(w.fullName)}</strong></td>
                    <td>واحد نظارت (${w.delivered ? "تحویل شد ✓" : "در انتظار"})</td>
                    <td>${toFa(1)}</td>
                    <td>${esc(w.role || "نظارت")}</td>
                  </tr>`
                )
                .join("")}
              ${d.clientEntries
                .map(
                  (e, i) => `<tr>
                    <td>${toFa(includedSup.length + i + 1)}</td>
                    <td><strong>${esc(e.fullName)}</strong></td>
                    <td>ثبت دستی کارفرما/نظارت</td>
                    <td>${toFa(e.count)}</td>
                    <td>${esc(e.hostUnitName)}${e.note ? ` · ${esc(e.note)}` : ""}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>`
    }
  </section>

  <section class="card">
    <div class="card-title">
      <span>۴. مهمانان</span>
      <span class="badge b-ok">${toFa(d.totals.guestLunch)} پرس</span>
    </div>
    ${
      d.guestEntries.length === 0
        ? `<div style="color:var(--muted);font-size:.82rem">مهمانی ثبت نشده است.</div>`
        : `<table>
            <thead><tr><th>ردیف</th><th>نام مهمان</th><th>تعداد پرس</th><th>واحد میزبان</th><th>توضیحات</th></tr></thead>
            <tbody>
              ${d.guestEntries
                .map(
                  (e, i) => `<tr>
                    <td>${toFa(i + 1)}</td>
                    <td><strong>${esc(e.fullName)}</strong></td>
                    <td>${toFa(e.count)}</td>
                    <td>${esc(e.hostUnitName)}</td>
                    <td>${esc(e.note || "—")}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>`
    }
  </section>

  <div class="sigs">
    <div class="sig">${esc(d.settings?.sigPreparer || "تهیه کننده")}</div>
    <div class="sig">${esc(d.settings?.sigReviewer || "تایید کننده")}</div>
    <div class="sig">${esc(d.settings?.sigApprover || "تصویب کننده")}</div>
  </div>
</div>
</body>
</html>`;

  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      ...(isInline ? {} : { "Content-Disposition": `attachment; filename="Pantry-Report-${d.dateKey}.html"` }),
    },
  });
}
