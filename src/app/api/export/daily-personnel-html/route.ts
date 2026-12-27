import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasHrPrivileges, requireUser } from "@/lib/auth";
import { getVazirmatnFontCss } from "@/lib/report-font";
import { formatJalaliFullFromParts, g2j, pad2, toFa } from "@/lib/jalali";

function esc(s: string | number | null | undefined): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getTehranToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasHrPrivileges(user) && user.role !== "SITE_SUPERVISOR") {
    return NextResponse.json({ error: "شما دسترسی دریافت گزارش روزانه پرسنل را ندارید." }, { status: 403 });
  }

  const rawDate = req.nextUrl.searchParams.get("dateKey") || "";
  const isInline = req.nextUrl.searchParams.get("view") === "inline";
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getTehranToday();
  const [gy, gm, gd] = dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const jDateStr = `${jy}/${pad2(jm)}/${pad2(jd)}`;
  const jFull = formatJalaliFullFromParts(jy, jm, jd);

  const [settings, units, workers, records, submissions, guests, pantryManual, pantrySummary] =
    await Promise.all([
      prisma.systemSetting.findUnique({ where: { id: "default" } }),
      prisma.unit.findMany({ where: { status: "active" }, orderBy: { sortOrder: "asc" } }),
      prisma.worker.findMany({ where: { status: "active" }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
      prisma.attendanceRecord.findMany({ where: { dateKey } }),
      prisma.dailySubmission.findMany({ where: { dateKey } }),
      prisma.guestAssignment.findMany({ where: { dateKey, kind: "worker" } }),
      prisma.pantryManualCount.findMany({ where: { dateKey }, include: { group: true } }),
      prisma.pantryDaySummary.findUnique({ where: { dateKey } }),
    ]);

  const subMap = new Map(submissions.map((s) => [s.unitId, s]));
  const recMap = new Map(records.map((r) => [r.workerId, r]));
  const guestMap = new Map(guests.map((g) => [g.itemId, g.toUnitId]));

  let totWorkers = 0,
    totPresent = 0,
    totLeave = 0,
    totAbsent = 0,
    totMission = 0,
    totUnlogged = 0,
    totOt = 0;
  const nonPresentList: { name: string; role: string; unitName: string; status: string; note: string }[] = [];

  const unitSummaries = units.map((u) => {
    const unitWorkers = workers.filter((w) => {
      const gTo = guestMap.get(w.id);
      if (gTo) return gTo === u.id;
      return w.unitId === u.id;
    });
    let pres = 0,
      lv = 0,
      ab = 0,
      mis = 0,
      unl = 0,
      ot = 0;
    for (const w of unitWorkers) {
      const r = recMap.get(w.id);
      if (!r || r.status === "unlogged") {
        unl++;
      } else if (r.status === "present") {
        pres++;
        ot += Number(r.overtime) || 0;
      } else if (r.status === "leave") {
        lv++;
        nonPresentList.push({ name: w.fullName, role: w.role, unitName: u.name, status: "مرخصی", note: r.note || "" });
      } else if (r.status === "absent") {
        ab++;
        nonPresentList.push({ name: w.fullName, role: w.role, unitName: u.name, status: "غایب", note: r.note || "" });
      } else if (r.status === "mission") {
        mis++;
        ot += Number(r.overtime) || 0;
        nonPresentList.push({ name: w.fullName, role: w.role, unitName: u.name, status: "مأموریت", note: r.note || "" });
      }
    }
    totWorkers += unitWorkers.length;
    totPresent += pres;
    totLeave += lv;
    totAbsent += ab;
    totMission += mis;
    totUnlogged += unl;
    totOt += ot;
    const sub = subMap.get(u.id);
    return {
      name: u.name,
      supervisor: u.supervisorName,
      total: unitWorkers.length,
      pres,
      lv,
      ab,
      mis,
      unl,
      ot,
      submitted: Boolean(sub),
      submittedBy: sub?.submittedBy || "",
    };
  });

  const missingUnits = unitSummaries.filter((u) => !u.submitted);
  const manualFood = pantryManual.reduce((s, m) => s + m.lunchCount, 0);
  const totalFood = totPresent + manualFood;

  const companyName = settings?.companyName || "شرکت نمونه";
  const projectName = settings?.projectName || "پروژه خط انتقال گاز ۵۶ اینچ کارگاه نمونه - تبریز";
  const fontCss = getVazirmatnFontCss();

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>گزارش خلاصه روزانه پرسنل — ${esc(jDateStr)}</title>
  <style>
    ${fontCss}
    :root{--bg:#f1f5f9;--card:#fff;--text:#0f172a;--sec:#475569;--muted:#64748b;--border:#e2e8f0;--ok:#047857;--ok-bg:#ecfdf5;--ok-bd:#a7f3d0;--warn:#b45309;--warn-bg:#fffbeb;--warn-bd:#fde68a;--err:#b91c1c;--err-bg:#fef2f2;--err-bd:#fecaca;--info:#0369a1;--info-bg:#e0f2fe;--info-bd:#7dd3fc}
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Vazirmatn',Tahoma,'Segoe UI',system-ui,sans-serif;background:var(--bg);color:var(--text);font-size:13.5px;line-height:1.6}
    button,input,select{font-family:'Vazirmatn',Tahoma,'Segoe UI',system-ui,sans-serif}
    .wrap{max-width:1100px;margin:0 auto;padding:14px 12px 40px}
    .hdr{background:linear-gradient(135deg,#0a1628 0%,#132a47 100%);border-bottom:3px solid #f59e0b;color:#fff;border-radius:16px;padding:18px 20px;margin-bottom:14px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;box-shadow:0 8px 24px rgba(10,22,40,.14)}
    .hdr h1{font-size:1.22rem;font-weight:800;margin-bottom:3px}
    .hdr .proj{font-size:.86rem;color:#fcd34d}
    .btn-print{background:#f59e0b;color:#0a1628;border:none;border-radius:10px;padding:9px 14px;cursor:pointer;font-weight:800;font-size:.82rem}
    .strip{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:11px 14px;margin-bottom:14px}
    .strip.miss{border-right:4px solid var(--err);background:#fffafa}
    .chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
    .chip{font-size:.75rem;padding:2px 9px;border-radius:999px;font-weight:700;border:1px solid}
    .chip.ok{background:var(--ok-bg);color:var(--ok);border-color:var(--ok-bd)}
    .chip.err{background:var(--err-bg);color:var(--err);border-color:var(--err-bd)}
    .kpi-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:14px}
    @media(min-width:768px){.kpi-grid{grid-template-columns:repeat(4,1fr)}}
    .kpi{background:var(--card);border:1px solid var(--border);border-top:4px solid var(--accent,#0a1628);border-radius:14px;padding:12px 14px}
    .kpi-lbl{font-size:.78rem;color:var(--sec);font-weight:600}
    .kpi-val{font-size:1.45rem;font-weight:800;margin:2px 0}
    .kpi-sub{font-size:.75rem;color:var(--muted)}
    .card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px;margin-bottom:14px}
    .card-title{font-weight:800;font-size:.92rem;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}
    .view-toggle{display:inline-flex;background:#e2e8f0;padding:3px;border-radius:10px;gap:3px}
    .vt-btn{border:none;background:transparent;color:#334155;font-size:.76rem;font-weight:700;padding:5px 11px;border-radius:7px;cursor:pointer;transition:all .15s}
    .vt-btn.active{background:#0a1628;color:#fff;box-shadow:0 1px 3px rgba(10,22,40,.2)}
    .tbl-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--border);border-radius:12px}
    table{width:100%;border-collapse:collapse;font-size:.82rem}
    th,td{padding:8px 9px;border-bottom:1px solid var(--border);text-align:center}
    th.r,td.r{text-align:right}
    thead th{background:#0a1628;color:#f8fafc;border-bottom:2px solid #f59e0b;font-weight:700;white-space:nowrap}
    tbody tr:nth-child(even){background:#f8fafc}
    tbody tr.row-unsub{background:#fff8f8}
    tbody tr.row-unsub td.unit-col{border-right:3px solid var(--err)}
    tfoot td{background:#e0f2fe;color:#0a1628;font-weight:800;border-top:2px solid #0a1628;padding:9px}
    .badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:.72rem;font-weight:700;border:1px solid;white-space:nowrap}
    .b-ok{background:var(--ok-bg);color:var(--ok);border-color:var(--ok-bd)}
    .b-err{background:var(--err-bg);color:var(--err);border-color:var(--err-bd)}
    .b-warn{background:var(--warn-bg);color:var(--warn);border-color:var(--warn-bd)}
    .b-info{background:var(--info-bg);color:var(--info);border-color:var(--info-bd)}
    .dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-left:5px;vertical-align:middle}
    .dot.ok{background:#059669}.dot.err{background:#dc2626}
    .num-ok{color:#047857;font-weight:800}
    .num-warn{color:#b45309;font-weight:800}
    .num-err{color:#b91c1c;font-weight:800}
    .num-zero{color:#94a3b8}
    .unit-cards{display:grid;grid-template-columns:1fr;gap:10px}
    @media(min-width:640px){.unit-cards{grid-template-columns:repeat(2,1fr)}}
    @media(min-width:960px){.unit-cards{grid-template-columns:repeat(3,1fr)}}
    .ucard{border:1px solid var(--border);border-top:3px solid #059669;border-radius:12px;padding:12px;background:#fff;display:flex;flex-direction:column;gap:9px}
    .ucard.unsub{border-top-color:var(--err);background:#fffafa}
    .ucard.total-card{border-top-color:#0a1628;background:linear-gradient(135deg,#f0f9ff 0%,#e0f2fe 100%);border-color:#7dd3fc}
    .ucard-top{display:flex;justify-content:space-between;align-items:flex-start;gap:6px}
    .ucard-grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}
    .m-box{border-radius:8px;padding:5px 4px;text-align:center;border:1px solid #e2e8f0;background:#f8fafc}
    .m-box.ok{background:#ecfdf5;border-color:#a7f3d0;color:#047857}
    .m-box.warn{background:#fffbeb;border-color:#fde68a;color:#b45309}
    .m-box.err{background:#fef2f2;border-color:#fecaca;color:#b91c1c}
    .m-box-lbl{font-size:.66rem;font-weight:600;opacity:.85;display:block}
    .m-box-val{font-size:1.05rem;font-weight:800;line-height:1.25}
    .ucard-foot{font-size:.74rem;color:var(--sec);border-top:1px dashed var(--border);padding-top:6px;display:flex;flex-wrap:wrap;gap:8px}
    .hidden{display:none!important}
    .sigs{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:16px}
    .sig{background:var(--card);border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;text-align:center;font-size:.8rem;font-weight:700;min-height:68px;color:var(--sec)}
    @media(max-width:640px){.sigs{grid-template-columns:1fr}table{font-size:.76rem}th,td{padding:6px 5px}}
    @media print{.no-print{display:none!important}body{background:#fff}.wrap{padding:0;max-width:100%}#unitCompactView{display:block!important}#unitCardsView{display:none!important}thead th{background:#f1f5f9!important;color:#0f172a!important;border-bottom:2px solid #334155!important}tfoot td{background:#e2e8f0!important}}
  </style>
</head>
<body>
<div class="wrap">
  <header class="hdr">
    <div>
      <h1>گزارش خلاصه روزانه حضور و غیاب پرسنل</h1>
      <div class="proj">${esc(companyName)} — ${esc(projectName)}</div>
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <div style="background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.22);border-radius:10px;padding:6px 12px;font-weight:700">${esc(jFull)}</div>
      <button type="button" class="btn-print no-print" onclick="window.print()">چاپ / PDF</button>
    </div>
  </header>

  <section class="strip ${missingUnits.length ? "miss" : ""}">
    <div style="font-weight:700;font-size:.86rem;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
      <span>وضعیت ثبت واحدها (${toFa(unitSummaries.length - missingUnits.length)} از ${toFa(unitSummaries.length)} واحد ثبت نهایی)</span>
      ${missingUnits.length ? `<span style="color:var(--err)">⚠ ${toFa(missingUnits.length)} واحد هنوز ثبت نکرده‌اند (عدم ثبت)</span>` : `<span style="color:var(--ok)">✓ تکمیل‌شده</span>`}
    </div>
    <div class="chips">
      ${unitSummaries.map((u) => `<span class="chip ${u.submitted ? "ok" : "err"}">${esc(u.name)}: ${u.submitted ? "ثبت‌شده ✓" : "عدم ثبت"}</span>`).join("")}
    </div>
  </section>

  <section class="kpi-grid">
    <div class="kpi" style="--accent:#047857">
      <div class="kpi-lbl">حاضر در کارگاه</div>
      <div class="kpi-val" style="color:#047857">${toFa(totPresent)} <span style="font-size:.82rem">نفر</span></div>
      <div class="kpi-sub">از کل ${toFa(totWorkers)} نیروی فعال</div>
    </div>
    <div class="kpi" style="--accent:#d97706">
      <div class="kpi-lbl">مرخصی / غیبت / مأموریت</div>
      <div class="kpi-val">${toFa(totLeave)} / ${toFa(totAbsent)} / ${toFa(totMission)}</div>
      <div class="kpi-sub">ثبت‌نشده: ${toFa(totUnlogged)} نفر</div>
    </div>
    <div class="kpi" style="--accent:#0369a1">
      <div class="kpi-lbl">مجموع اضافه‌کاری روز</div>
      <div class="kpi-val">${toFa(totOt)} <span style="font-size:.82rem">ساعت</span></div>
      <div class="kpi-sub">کل واحدها</div>
    </div>
    <div class="kpi" style="--accent:#7c3aed">
      <div class="kpi-lbl">آمار تغذیه / آبدارخانه</div>
      <div class="kpi-val">${toFa(totalFood)} <span style="font-size:.82rem">نفر</span></div>
      <div class="kpi-sub">پرسنل: ${toFa(totPresent)} + کارفرما/نظارت/مهمان: ${toFa(manualFood)}</div>
    </div>
  </section>

  ${pantrySummary?.foodNote ? `<section class="card" style="border-right:4px solid #7c3aed"><strong>یادداشت آبدارخانه:</strong> ${esc(pantrySummary.foodNote)}</section>` : ""}

  <section class="card">
    <div class="card-title">
      <span>آمار تفکیکی پرسنل واحدها</span>
      <div class="view-toggle no-print">
        <button type="button" id="btnCompact" class="vt-btn active" onclick="setUnitView('compact')">جدول فشرده</button>
        <button type="button" id="btnCards" class="vt-btn" onclick="setUnitView('cards')">نمای کارتی</button>
      </div>
    </div>

    <div id="unitCompactView" class="tbl-scroll">
      <table>
        <thead>
          <tr>
            <th style="width:42px">ردیف</th>
            <th class="r">واحد</th>
            <th class="r">سرپرست</th>
            <th>کل</th>
            <th>حاضر</th>
            <th>مرخصی</th>
            <th>غیبت</th>
            <th class="r">توضیحات</th>
          </tr>
        </thead>
        <tbody>
          ${unitSummaries
            .map((u, idx) => {
              const notes: string[] = [];
              notes.push(u.submitted ? "ثبت‌شده ✓" : "عدم ثبت");
              if (u.mis > 0) notes.push(`مأموریت: ${toFa(u.mis)}`);
              if (u.ot > 0) notes.push(`اضافه: ${toFa(u.ot)} س`);
              if (u.unl > 0) notes.push(`ثبت‌نشده: ${toFa(u.unl)}`);
              return `<tr class="${u.submitted ? "" : "row-unsub"}">
                <td>${toFa(idx + 1)}</td>
                <td class="r unit-col"><span class="dot ${u.submitted ? "ok" : "err"}"></span><strong>${esc(u.name)}</strong></td>
                <td class="r">${esc(u.supervisor || "—")}</td>
                <td><strong>${toFa(u.total)}</strong></td>
                <td class="${u.pres > 0 ? "num-ok" : "num-zero"}">${toFa(u.pres)}</td>
                <td class="${u.lv > 0 ? "num-warn" : "num-zero"}">${toFa(u.lv)}</td>
                <td class="${u.ab > 0 ? "num-err" : "num-zero"}">${toFa(u.ab)}</td>
                <td class="r" style="font-size:.76rem;color:${u.submitted ? "var(--sec)" : "var(--err)"}">${esc(notes.join(" · "))}</td>
              </tr>`;
            })
            .join("")}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="3" class="r">جمع کل (${toFa(unitSummaries.length)} واحد)</td>
            <td>${toFa(totWorkers)}</td>
            <td style="color:#047857">${toFa(totPresent)}</td>
            <td style="color:#b45309">${toFa(totLeave)}</td>
            <td style="color:#b91c1c">${toFa(totAbsent)}</td>
            <td class="r" style="font-size:.76rem">
              ${esc(
                [
                  `ثبت‌شده: ${toFa(unitSummaries.length - missingUnits.length)}/${toFa(unitSummaries.length)}`,
                  totMission > 0 ? `مأموریت: ${toFa(totMission)}` : "",
                  totOt > 0 ? `اضافه‌کاری: ${toFa(totOt)} س` : "",
                  totUnlogged > 0 ? `ثبت‌نشده: ${toFa(totUnlogged)}` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")
              )}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div id="unitCardsView" class="unit-cards hidden">
      ${unitSummaries
        .map((u) => {
          const extras: string[] = [];
          if (u.mis > 0) extras.push(`مأموریت: <strong>${toFa(u.mis)}</strong>`);
          if (u.ot > 0) extras.push(`اضافه‌کاری: <strong>${toFa(u.ot)} س</strong>`);
          if (u.unl > 0) extras.push(`ثبت‌نشده: <strong>${toFa(u.unl)}</strong>`);
          return `<div class="ucard ${u.submitted ? "" : "unsub"}">
            <div class="ucard-top">
              <div>
                <div style="font-weight:800;font-size:.9rem">${esc(u.name)}</div>
                <div style="font-size:.73rem;color:var(--muted)">سرپرست: ${esc(u.supervisor || "—")}</div>
              </div>
              <span class="badge ${u.submitted ? "b-ok" : "b-err"}">${u.submitted ? "ثبت‌شده ✓" : "عدم ثبت"}</span>
            </div>
            <div class="ucard-grid4">
              <div class="m-box"><span class="m-box-lbl">کل</span><span class="m-box-val">${toFa(u.total)}</span></div>
              <div class="m-box ok"><span class="m-box-lbl">حاضر</span><span class="m-box-val">${toFa(u.pres)}</span></div>
              <div class="m-box ${u.lv > 0 ? "warn" : ""}"><span class="m-box-lbl">مرخصی</span><span class="m-box-val">${toFa(u.lv)}</span></div>
              <div class="m-box ${u.ab > 0 ? "err" : ""}"><span class="m-box-lbl">غیبت</span><span class="m-box-val">${toFa(u.ab)}</span></div>
            </div>
            ${extras.length ? `<div class="ucard-foot">${extras.map((e) => `<span>${e}</span>`).join("")}</div>` : ""}
          </div>`;
        })
        .join("")}
      <div class="ucard total-card">
        <div class="ucard-top">
          <div>
            <div style="font-weight:800;font-size:.92rem;color:#0a1628">جمع کل (${toFa(unitSummaries.length)} واحد)</div>
            <div style="font-size:.73rem;color:#334155">ثبت‌شده: ${toFa(unitSummaries.length - missingUnits.length)} از ${toFa(unitSummaries.length)}</div>
          </div>
          <span class="badge b-info">جمع کل</span>
        </div>
        <div class="ucard-grid4">
          <div class="m-box"><span class="m-box-lbl">کل</span><span class="m-box-val">${toFa(totWorkers)}</span></div>
          <div class="m-box ok"><span class="m-box-lbl">حاضر</span><span class="m-box-val">${toFa(totPresent)}</span></div>
          <div class="m-box warn"><span class="m-box-lbl">مرخصی</span><span class="m-box-val">${toFa(totLeave)}</span></div>
          <div class="m-box err"><span class="m-box-lbl">غیبت</span><span class="m-box-val">${toFa(totAbsent)}</span></div>
        </div>
        <div class="ucard-foot">
          ${totMission > 0 ? `<span>مأموریت: <strong>${toFa(totMission)}</strong></span>` : ""}
          <span>اضافه‌کاری: <strong>${toFa(totOt)} س</strong></span>
          ${totUnlogged > 0 ? `<span>ثبت‌نشده: <strong>${toFa(totUnlogged)}</strong></span>` : ""}
        </div>
      </div>
    </div>
  </section>

  ${
    nonPresentList.length > 0
      ? `<section class="card">
    <div class="card-title">خلاصه مرخصی، غیبت و مأموریت امروز (${toFa(nonPresentList.length)} نفر)</div>
    <table>
      <thead><tr><th>نام و نام خانوادگی</th><th>سمت</th><th>واحد</th><th>وضعیت</th><th>توضیح</th></tr></thead>
      <tbody>
        ${nonPresentList
          .map(
            (n) => `<tr>
              <td><strong>${esc(n.name)}</strong></td>
              <td>${esc(n.role)}</td>
              <td>${esc(n.unitName)}</td>
              <td><span class="badge ${n.status === "غایب" ? "b-err" : n.status === "مأموریت" ? "b-info" : "b-warn"}">${esc(n.status)}</span></td>
              <td>${esc(n.note || "—")}</td>
            </tr>`
          )
          .join("")}
      </tbody>
    </table>
  </section>`
      : ""
  }

  <div class="sigs">
    <div class="sig">${esc(settings?.sigPreparer || "تهیه کننده")}</div>
    <div class="sig">${esc(settings?.sigReviewer || "تایید کننده")}</div>
    <div class="sig">${esc(settings?.sigApprover || "تصویب کننده")}</div>
  </div>
</div>
<script>
function setUnitView(mode){
  var compact=document.getElementById('unitCompactView');
  var cards=document.getElementById('unitCardsView');
  var b1=document.getElementById('btnCompact');
  var b2=document.getElementById('btnCards');
  if(mode==='cards'){
    compact.classList.add('hidden');
    cards.classList.remove('hidden');
    b1.classList.remove('active');
    b2.classList.add('active');
  } else {
    cards.classList.add('hidden');
    compact.classList.remove('hidden');
    b2.classList.remove('active');
    b1.classList.add('active');
  }
}
</script>
</body>
</html>`;

  const disposition = isInline ? "inline" : "attachment";
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `${disposition}; filename="Personnel-Summary-${jy}-${pad2(jm)}-${pad2(jd)}-Daily.html"`,
    },
  });
}
