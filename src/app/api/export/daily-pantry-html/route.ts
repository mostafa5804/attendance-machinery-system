import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import { getVazirmatnFontCss } from "@/lib/report-font";
import { formatJalaliFullFromParts, g2j, pad2, toFa } from "@/lib/jalali";
import { normalizeFaName } from "@/app/api/pantry/daily/route";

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
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "شما دسترسی دریافت گزارش آبدارخانه را ندارید." }, { status: 403 });
  }

  const rawDate = req.nextUrl.searchParams.get("dateKey") || "";
  const isInline = req.nextUrl.searchParams.get("view") === "inline";
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getTehranToday();
  const [gy, gm, gd] = dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const jDateStr = `${jy}/${pad2(jm)}/${pad2(jd)}`;
  const jFull = formatJalaliFullFromParts(jy, jm, jd);

  const [
    settings,
    units,
    allWorkers,
    attRecords,
    submissions,
    guests,
    rentedMachines,
    machineLogs,
    daySummary,
    locationSplits,
    optOuts,
    manualEntries,
  ] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.unit.findMany({ where: { status: "active" }, orderBy: { sortOrder: "asc" } }),
    prisma.worker.findMany({ select: { id: true, fullName: true, unitId: true, status: true } }),
    prisma.attendanceRecord.findMany({ where: { dateKey }, select: { workerId: true, status: true, recordedUnitId: true } }),
    prisma.dailySubmission.findMany({ where: { dateKey } }),
    prisma.guestAssignment.findMany({ where: { dateKey, kind: "worker" } }),
    prisma.machine.findMany({
      where: { ownershipType: "RENTED", status: "active" },
      select: { id: true, code: true, type: true, ownerName: true, operatorName: true, unitId: true },
    }),
    prisma.machineLog.findMany({ where: { dateKey }, select: { machineId: true, status: true, recordedUnitId: true } }),
    prisma.pantryDaySummary.findUnique({ where: { dateKey } }),
    prisma.pantryLocationSplit.findMany({ where: { dateKey }, orderBy: { id: "asc" } }),
    prisma.pantryLunchOptOut.findMany({ where: { dateKey } }),
    prisma.pantryManualEntry.findMany({ where: { dateKey }, orderBy: { createdAt: "asc" } }),
  ]);

  const unitMap = new Map(units.map((u) => [u.id, u]));
  const workerMap = new Map(allWorkers.map((w) => [w.id, w]));
  const guestToUnit = new Map(guests.map((g) => [g.itemId, g.toUnitId]));
  const subMap = new Map(submissions.map((s) => [s.unitId, s]));
  const optOutSet = new Set(optOuts.filter((o) => o.optedOut).map((o) => o.personKey));

  const presentByUnit = new Map<string, Set<string>>();
  const anyLogByUnit = new Map<string, number>();
  const personnelNormNames = new Set<string>();

  for (const rec of attRecords) {
    if (rec.status === "unlogged") continue;
    const w = workerMap.get(rec.workerId);
    const uId = rec.recordedUnitId || guestToUnit.get(rec.workerId) || w?.unitId;
    if (!uId) continue;
    anyLogByUnit.set(uId, (anyLogByUnit.get(uId) || 0) + 1);
    if (rec.status === "present") {
      const set = presentByUnit.get(uId) || new Set<string>();
      set.add(rec.workerId);
      presentByUnit.set(uId, set);
      if (w?.fullName) personnelNormNames.add(normalizeFaName(w.fullName));
    }
  }

  let personnelLunch = 0;
  const unitRows = units.map((u) => {
    const sub = subMap.get(u.id);
    const pIds = Array.from(presentByUnit.get(u.id) || []);
    const lunchCount = pIds.filter((wid) => !optOutSet.has(`w:${wid}`)).length;
    personnelLunch += lunchCount;
    const hasDraft = (anyLogByUnit.get(u.id) || 0) > 0;
    const submissionStatus = sub ? "submitted" : hasDraft ? "draft" : "pending";
    const uSplits = locationSplits.filter((s) => s.unitId === u.id);
    return {
      unitName: u.name,
      supervisorName: u.supervisorName,
      presentCount: pIds.length,
      lunchCount,
      locationSplits: uSplits,
      submissionStatus,
    };
  });

  // Section 2: Rented machinery drivers (deduped)
  const machLogMap = new Map(machineLogs.map((l) => [l.machineId, l]));
  const rentedByNorm = new Map<string, { displayName: string; machines: string[]; included: boolean }>();
  for (const m of rentedMachines) {
    const log = machLogMap.get(m.id);
    if (!log || log.status !== "active") continue;
    const rawName = (m.operatorName && m.operatorName !== "—" && m.operatorName !== "-" ? m.operatorName : m.ownerName || "").trim();
    if (!rawName || rawName === "-" || rawName === "—") continue;
    const norm = normalizeFaName(rawName);
    if (!norm || personnelNormNames.has(norm)) continue;
    const ex = rentedByNorm.get(norm);
    const lbl = `${m.type} (${m.code})`;
    if (ex) {
      if (!ex.machines.includes(lbl)) ex.machines.push(lbl);
    } else {
      rentedByNorm.set(norm, { displayName: rawName, machines: [lbl], included: !optOutSet.has(`m:${norm}`) });
    }
  }
  const rentedRows = Array.from(rentedByNorm.values()).filter((r) => r.included);
  const rentedLunch = rentedRows.length;

  // Sections 3 & 4: Client & Guest
  const clientEntries = manualEntries.filter((e) => e.section === "client");
  const guestEntries = manualEntries.filter((e) => e.section === "guest");
  const clientLunch = clientEntries.reduce((s, e) => s + e.count, 0);
  const guestLunch = guestEntries.reduce((s, e) => s + e.count, 0);
  const grandLunch = personnelLunch + rentedLunch + clientLunch + guestLunch;

  const submittedUnits = unitRows.filter((u) => u.submissionStatus === "submitted").length;
  const companyName = settings?.companyName || "شرکت نمونه";
  const projectName = settings?.projectName || "پروژه خط انتقال گاز ۵۶ اینچ کارگاه نمونه - تبریز";
  const fontCss = getVazirmatnFontCss();

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>گزارش روزانه آبدارخانه (۴ بخش) — ${esc(jDateStr)}</title>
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
    @media(min-width:768px){.kpi-grid{grid-template-columns:repeat(5,1fr)}}
    .kpi{background:var(--card);border:1px solid var(--border);border-top:4px solid var(--accent,#0a1628);border-radius:14px;padding:10px 12px}
    .kpi-lbl{font-size:.75rem;color:var(--sec);font-weight:700}
    .kpi-val{font-size:1.45rem;font-weight:900;margin-top:2px}
    .card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px;margin-bottom:14px}
    .card-title{font-weight:800;font-size:.9rem;margin-bottom:8px}
    table{width:100%;border-collapse:collapse;font-size:.82rem}
    th,td{padding:7px 9px;border-bottom:1px solid var(--border);text-align:center}
    th:first-child,td:first-child{text-align:right}
    thead th{background:#0a1628;color:#fff;border-bottom:2px solid #f59e0b}
    tfoot td{background:#e0f2fe;font-weight:800}
    .btn-print{background:#f59e0b;color:#0a1628;border:none;border-radius:10px;padding:8px 14px;cursor:pointer;font-weight:800}
    @media print{.no-print{display:none!important}body{background:#fff}thead th{background:#f1f5f9!important;color:#000!important}}
  </style>
</head>
<body>
<div class="wrap">
  <header class="hdr">
    <div>
      <h1>گزارش روزانه آبدارخانه و ناهار (تفکیک ۴ بخش)</h1>
      <div class="proj">${esc(companyName)} — ${esc(projectName)} · ${esc(jFull)}</div>
    </div>
    <button type="button" class="btn-print no-print" onclick="window.print()">چاپ / PDF</button>
  </header>

  <section class="kpi-grid">
    <div class="kpi" style="--accent:#0369a1"><div class="kpi-lbl">۱. پرسنل</div><div class="kpi-val">${toFa(personnelLunch)}</div></div>
    <div class="kpi" style="--accent:#d97706"><div class="kpi-lbl">۲. استیجاری (بدون تکرار)</div><div class="kpi-val">${toFa(rentedLunch)}</div></div>
    <div class="kpi" style="--accent:#7c3aed"><div class="kpi-lbl">۳. کارفرما</div><div class="kpi-val">${toFa(clientLunch)}</div></div>
    <div class="kpi" style="--accent:#0891b2"><div class="kpi-lbl">۴. مهمان</div><div class="kpi-val">${toFa(guestLunch)}</div></div>
    <div class="kpi" style="--accent:#047857"><div class="kpi-lbl">جمع کل ناهار</div><div class="kpi-val" style="color:#047857">${toFa(grandLunch)}</div></div>
  </section>

  ${daySummary?.foodNote ? `<div class="card" style="background:#fffbeb;border-right:4px solid #f59e0b"><strong>توضیحات غذای روز:</strong> ${esc(daySummary.foodNote)}</div>` : ""}

  <section class="card">
    <div class="card-title">۱. پرسنل به تفکیک واحد (${toFa(submittedUnits)}/${toFa(unitRows.length)} ثبت نهایی)</div>
    <table>
      <thead><tr><th>واحد</th><th>سرپرست</th><th>حاضر</th><th>پرس ناهار</th></tr></thead>
      <tbody>
        ${unitRows.map((u) => `<tr><td><strong>${esc(u.unitName)}</strong></td><td>${esc(u.supervisorName)}</td><td>${toFa(u.presentCount)}</td><td><strong>${toFa(u.lunchCount)}</strong></td></tr>`).join("")}
      </tbody>
      <tfoot><tr><td colspan="3">جمع پرسنل</td><td>${toFa(personnelLunch)} پرس</td></tr></tfoot>
    </table>
  </section>

  <section class="card">
    <div class="card-title">۲. استیجاری — رانندگان ماشین‌آلات استیجاری فعال (${toFa(rentedLunch)} پرس)</div>
    ${
      rentedRows.length === 0
        ? `<div style="color:var(--muted)">مورد استیجاری فعالی ثبت نشده است.</div>`
        : `<table><thead><tr><th>نام راننده / موجر</th><th>دستگاه(ها)</th><th>تعداد پرس</th></tr></thead><tbody>${rentedRows
            .map((r) => `<tr><td><strong>${esc(r.displayName)}</strong></td><td>${esc(r.machines.join("، "))}</td><td>۱</td></tr>`)
            .join("")}</tbody></table>`
    }
  </section>

  <section class="card">
    <div class="card-title">۳. کارفرما (${toFa(clientLunch)} پرس) و ۴. مهمان (${toFa(guestLunch)} پرس)</div>
    <table>
      <thead><tr><th>بخش</th><th>نام</th><th>واحد میزبان</th><th>تعداد</th><th>توضیح</th></tr></thead>
      <tbody>
        ${[...clientEntries, ...guestEntries]
          .map(
            (e) =>
              `<tr><td>${e.section === "client" ? "کارفرما" : "مهمان"}</td><td><strong>${esc(e.fullName)}</strong></td><td>${esc(e.hostUnitId ? unitMap.get(e.hostUnitId)?.name || "—" : "عمومی کارگاه")}</td><td><strong>${toFa(e.count)}</strong></td><td>${esc(e.note || "—")}</td></tr>`
          )
          .join("") || `<tr><td colspan="5">موردی ثبت نشده است.</td></tr>`}
      </tbody>
    </table>
  </section>
</div>
</body>
</html>`;

  const disposition = isInline ? "inline" : "attachment";
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `${disposition}; filename="Pantry-Daily-${jy}-${pad2(jm)}-${pad2(jd)}.html"`,
    },
  });
}
