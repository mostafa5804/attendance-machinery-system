import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getMachineGroupKey, getMachineGroupLabel, sortMachinesByEntryDate } from "@/lib/domain";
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
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;

  const rawDate = req.nextUrl.searchParams.get("dateKey") || "";
  const isInline = req.nextUrl.searchParams.get("view") === "inline";
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getTehranToday();
  const [gy, gm, gd] = dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const jDateStr = `${jy}/${pad2(jm)}/${pad2(jd)}`;
  const jDateFa = `${toFa(jy)}/${toFa(pad2(jm))}/${toFa(pad2(jd))}`;
  const jFull = formatJalaliFullFromParts(jy, jm, jd);

  const [settings, units, machinesRaw, logs, guests] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.unit.findMany({ where: { status: "active" }, orderBy: { sortOrder: "asc" } }),
    prisma.machine.findMany({
      where: { status: "active" },
    }),
    prisma.machineLog.findMany({ where: { dateKey } }),
    prisma.guestAssignment.findMany({ where: { dateKey, kind: "machine" } }),
  ]);
  const machines = sortMachinesByEntryDate(machinesRaw);

  const unitMap = new Map(units.map((u) => [u.id, u]));
  const logMap = new Map(logs.map((l) => [l.machineId, l]));
  const guestMap = new Map(guests.map((g) => [g.itemId, g.toUnitId]));
  const machineUnitMap = new Map(machines.map((m) => [m.id, m.unitId]));

  // Check which units have logged at least one machine on this date
  const loggedUnitIds = new Set<string>();
  for (const l of logs) {
    if (l.status !== "unlogged") {
      const uId = l.recordedUnitId || guestMap.get(l.machineId) || machineUnitMap.get(l.machineId);
      if (uId) loggedUnitIds.add(uId);
    }
  }
  const unitsWithMachines = units.filter((u) =>
    machines.some((m) => (guestMap.get(m.id) || m.unitId) === u.id)
  );
  const unitStatusList = unitsWithMachines.map((u) => ({
    name: u.name,
    supervisor: u.supervisorName,
    logged: loggedUnitIds.has(u.id),
  }));
  const missingUnits = unitStatusList.filter((u) => !u.logged);

  let heavyTotal = 0,
    lightTotal = 0;
  let heavyHrs = 0,
    lightHrs = 0;
  let heavyActive = 0,
    lightActive = 0;
  let heavyStopped = 0,
    lightStopped = 0;

  const groupCounters = new Map<string, number>();
  const rows = machines.map((m, idx) => {
    const gk = getMachineGroupKey(m.category, m.ownershipType);
    const groupIdx = (groupCounters.get(gk) || 0) + 1;
    groupCounters.set(gk, groupIdx);
    const l = logMap.get(m.id);
    const st = l?.status || "unlogged";
    const hrs = st === "active" ? Number(l?.hours) || 0 : 0;
    const isHeavy = m.category === "HEAVY";
    if (isHeavy) {
      heavyTotal++;
      heavyHrs += hrs;
      if (hrs > 0) heavyActive++;
      else heavyStopped++;
    } else {
      lightTotal++;
      lightHrs += hrs;
      if (hrs > 0) lightActive++;
      else lightStopped++;
    }

    const owner = (
      m.ownerName ||
      m.operatorName ||
      (m.ownershipType === "COMPANY" ? "شرکتی" : "نامشخص")
    ).trim();

    const stopReasons: string[] = [];
    if (l?.stopNoWork) stopReasons.push("نبود کار");
    if (l?.stopUnavailable) stopReasons.push("نبود دستگاه");
    if (l?.stopRepair) stopReasons.push("تعمیرات");
    if (l?.stopWeather) stopReasons.push("شرایط جوی");

    const effUnitId = l?.recordedUnitId || guestMap.get(m.id) || m.unitId;
    const uName = unitMap.get(effUnitId)?.name || effUnitId;
    const stLabel =
      st === "active" && hrs > 0
        ? "فعال"
        : st === "standby"
        ? "استندبای"
        : st === "leave"
        ? "مرخصی"
        : st === "breakdown"
        ? "خراب / متوقف"
        : "عدم ثبت";

    return {
      idx: idx + 1,
      groupIdx,
      groupLabel: getMachineGroupLabel(m.category, m.ownershipType),
      startDate: m.startDate || "—",
      code: m.code,
      type: m.type,
      category: m.category,
      ownership:
        m.ownershipType === "RENTED"
          ? m.isKeyHandover
            ? "استیجاری (سوئیچ تحویل)"
            : "استیجاری"
          : "شرکتی",
      owner,
      unitName: uName,
      status: st,
      stLabel,
      hours: hrs,
      desc: [...stopReasons, l?.note || ""].filter(Boolean).join(" — ") || "—",
    };
  });

  const totalMachines = heavyTotal + lightTotal;
  const totalHours = heavyHrs + lightHrs;
  const activeCount = heavyActive + lightActive;
  const stoppedCount = heavyStopped + lightStopped;
  const activePct = totalMachines > 0 ? Math.round((activeCount / totalMachines) * 100) : 0;
  const stoppedPct = totalMachines > 0 ? 100 - activePct : 0;
  const heavyPct = heavyTotal > 0 ? Math.round((heavyActive / heavyTotal) * 100) : 0;
  const lightPct = lightTotal > 0 ? Math.round((lightActive / lightTotal) * 100) : 0;

  const companyName = settings?.companyName || "شرکت نمونه صنعتی";
  const projectName = settings?.projectName || "پروژه اجرایی نمونه";
  const fontCss = getVazirmatnFontCss();

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>گزارش روزانه کارکرد ماشین‌آلات — ${esc(jDateStr)}</title>
  <style>
    ${fontCss}
    :root {
      --bg:#f1f5f9; --card:#ffffff; --sub:#f8fafc; --text:#0f172a; --sec:#475569; --muted:#64748b;
      --border:#e2e8f0; --primary:#0a1628; --amber:#f59e0b; --ok:#047857; --ok-bg:#ecfdf5; --ok-bd:#a7f3d0;
      --warn:#b45309; --warn-bg:#fffbeb; --warn-bd:#fde68a; --err:#b91c1c; --err-bg:#fef2f2; --err-bd:#fecaca;
    }
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Vazirmatn',Tahoma,'Segoe UI',system-ui,sans-serif;background:var(--bg);color:var(--text);font-size:13.5px;line-height:1.55}
    button,input,select{font-family:'Vazirmatn',Tahoma,'Segoe UI',system-ui,sans-serif}
    .wrap{max-width:1200px;margin:0 auto;padding:12px 10px 36px}
    .hdr{background:linear-gradient(135deg,#0a1628 0%,#132a47 100%);border-bottom:3px solid #f59e0b;color:#fff;border-radius:16px;padding:16px 18px;margin-bottom:12px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;box-shadow:0 8px 24px rgba(10,22,40,.14)}
    .hdr h1{font-size:1.18rem;font-weight:800;margin-bottom:2px}
    .hdr .proj{font-size:.82rem;color:#fcd34d}
    .meta-row{display:flex;flex-wrap:wrap;gap:7px;align-items:center}
    .pill{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.22);border-radius:10px;padding:5px 10px}
    .pill-lbl{font-size:.66rem;color:rgba(255,255,255,.72);display:block}
    .pill-val{font-size:.84rem;font-weight:700}
    .btn-print{background:#f59e0b;color:#0a1628;border:none;border-radius:10px;padding:8px 13px;cursor:pointer;font-weight:800;font-size:.8rem}
    .status-strip{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:10px 12px;margin-bottom:12px}
    .status-strip.has-missing{border-right:4px solid var(--err);background:#fffafa}
    .status-title{font-weight:700;font-size:.84rem;margin-bottom:6px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px}
    .unit-chips{display:flex;flex-wrap:wrap;gap:5px}
    .uchip{font-size:.73rem;padding:2px 8px;border-radius:999px;font-weight:700;border:1px solid}
    .uchip.ok{background:var(--ok-bg);color:var(--ok);border-color:var(--ok-bd)}
    .uchip.miss{background:var(--err-bg);color:var(--err);border-color:var(--err-bd)}
    .kpi-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:12px}
    @media(min-width:768px){.kpi-grid{grid-template-columns:repeat(4,1fr);gap:10px}}
    .kpi{background:var(--card);border:1px solid var(--border);border-top:4px solid var(--accent,#0a1628);border-radius:12px;padding:10px 12px}
    .kpi-lbl{font-size:.74rem;color:var(--sec);font-weight:600}
    .kpi-val{font-size:1.35rem;font-weight:800;margin:2px 0}
    .kpi-sub{font-size:.72rem;color:var(--muted);display:flex;gap:8px;flex-wrap:wrap}
    .charts{display:grid;grid-template-columns:1fr;gap:10px;margin-bottom:12px}
    .card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:12px}
    .card-title{font-weight:800;font-size:.9rem;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}
    .view-toggle{display:inline-flex;background:#e2e8f0;padding:3px;border-radius:9px;gap:2px}
    .vt-btn{border:none;background:transparent;color:#334155;font-size:.74rem;font-weight:700;padding:4px 10px;border-radius:6px;cursor:pointer;transition:all .15s}
    .vt-btn.active{background:#0a1628;color:#fff;box-shadow:0 1px 3px rgba(10,22,40,.2)}
    .bar-row{margin-bottom:9px}
    .bar-row:last-child{margin-bottom:0}
    .bar-hdr{display:flex;justify-content:space-between;font-size:.8rem;margin-bottom:3px}
    .bar-track{background:#e2e8f0;border-radius:7px;overflow:hidden;height:11px}
    .filters{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
    .filters input,.filters select{padding:7px 9px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;font-size:.8rem}
    .filters input{flex:1;min-width:150px}

    /* Ultra-compact 2-line rows for mobile & quick scan (DEFAULT) */
    .m-compact-list{display:flex;flex-direction:column;border:1px solid var(--border);border-radius:12px;overflow:hidden}
    .m-compact-row{padding:7px 10px;border-bottom:1px solid var(--border);border-right:3px solid #94a3b8;background:#fff;display:flex;flex-direction:column;gap:2px}
    .m-compact-row:last-child{border-bottom:none}
    .m-compact-row:nth-child(even){background:#f8fafc}
    .m-compact-row.st-row-active{border-right-color:#059669}
    .m-compact-row.st-row-standby{border-right-color:#d97706}
    .m-compact-row.st-row-breakdown,.m-compact-row.st-row-unlogged{border-right-color:#dc2626}
    .mcr-top{display:flex;justify-content:space-between;align-items:center;gap:6px}
    .mcr-left{display:flex;align-items:center;gap:5px;min-width:0;flex:1}
    .mcr-idx{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:18px;padding:0 4px;border-radius:5px;background:#e2e8f0;color:#334155;font-size:.66rem;font-weight:700;flex-shrink:0}
    .mcr-title{font-weight:700;font-size:.82rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#0f172a}
    .mcr-code{font-weight:400;font-size:.7rem;color:var(--muted)}
    .mcr-right{display:flex;align-items:center;gap:5px;flex-shrink:0}
    .mcr-hrs{font-weight:800;font-size:.8rem;color:#0a1628;min-width:34px;text-align:left}
    .mcr-sub{font-size:.7rem;color:var(--sec);display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding-right:25px}
    .mcr-reason{color:var(--err);font-weight:600}
    .mcr-reason.is-standby{color:var(--warn)}
    .m-compact-foot{background:#e0f2fe;color:#0a1628;border:1px solid #7dd3fc;border-radius:10px;padding:7px 11px;margin-top:8px;font-size:.78rem;font-weight:700;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}

    /* Clean scrollable full table (never bulky stacked cards!) */
    .tbl-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--border);border-radius:12px}
    table{width:100%;border-collapse:collapse;font-size:.8rem;min-width:680px}
    th,td{padding:7px 8px;border-bottom:1px solid var(--border);text-align:right;white-space:nowrap}
    td.desc-col{white-space:normal;min-width:120px}
    thead th{background:#0a1628;color:#f8fafc;border-bottom:2px solid #f59e0b;font-weight:700}
    tbody tr:nth-child(even){background:#f8fafc}
    tfoot td{background:#e0f2fe;color:#0a1628;font-weight:800;border-top:2px solid #0a1628}

    .st{display:inline-block;padding:1px 7px;border-radius:999px;font-size:.68rem;font-weight:700;border:1px solid;white-space:nowrap}
    .st-active{background:var(--ok-bg);color:var(--ok);border-color:var(--ok-bd)}
    .st-standby{background:var(--warn-bg);color:var(--warn);border-color:var(--warn-bd)}
    .st-breakdown,.st-unlogged{background:var(--err-bg);color:var(--err);border-color:var(--err-bd)}
    .cat-tag{font-size:.64rem;padding:1px 5px;border-radius:5px;background:#e0e7ff;color:#1e3a8a;font-weight:700;flex-shrink:0}
    .cat-tag.light{background:#e0f2fe;color:#0369a1}
    .hidden{display:none!important}
    .sigs{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}
    .sig{background:var(--card);border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;text-align:center;font-size:.8rem;font-weight:700;min-height:66px;color:var(--sec)}
    @media(max-width:640px){.sigs{grid-template-columns:1fr}}
    @media print{@page{size:A4 landscape;margin:7mm}.no-print{display:none!important}body{background:#fff}.wrap{padding:0;max-width:100%}#machCompactWrap{display:none!important}#machTableWrap{display:block!important}.tbl-scroll{overflow:visible!important;border:none!important}table{min-width:0!important;width:100%!important;font-size:.72rem}thead{display:table-header-group}tr{break-inside:avoid}thead th{background:#f1f5f9!important;color:#0f172a!important;border-bottom:2px solid #334155!important}tfoot td{background:#e2e8f0!important}}
  </style>
</head>
<body>
<div class="wrap">
  <header class="hdr">
    <div>
      <h1>گزارش روزانه کارکرد ماشین‌آلات</h1>
      <div class="proj">${esc(companyName)} — ${esc(projectName)}</div>
    </div>
    <div class="meta-row">
      <div class="pill"><span class="pill-lbl">تاریخ گزارش</span><span class="pill-val">${esc(jFull)}</span></div>
      <div class="pill"><span class="pill-lbl">شماره گزارش</span><span class="pill-val">${esc(jDateFa)}</span></div>
      <button type="button" class="btn-print no-print" onclick="window.print()">چاپ / PDF</button>
    </div>
  </header>

  <section class="status-strip ${missingUnits.length ? "has-missing" : ""}">
    <div class="status-title">
      <span>وضعیت ثبت واحدها (${toFa(unitStatusList.length - missingUnits.length)} از ${toFa(unitStatusList.length)} واحد ثبت‌شده)</span>
      ${missingUnits.length ? `<span style="color:var(--err)">⚠ ${toFa(missingUnits.length)} واحد هنوز ثبت نکرده‌اند (عدم ثبت)</span>` : `<span style="color:var(--ok)">✓ همه واحدها ثبت شده‌اند</span>`}
    </div>
    <div class="unit-chips">
      ${unitStatusList
        .map(
          (u) =>
            `<span class="uchip ${u.logged ? "ok" : "miss"}">${esc(u.name)}: ${u.logged ? "ثبت‌شده ✓" : "عدم ثبت"}</span>`
        )
        .join("")}
    </div>
  </section>

  <section class="kpi-grid">
    <div class="kpi" style="--accent:#0a1628">
      <div class="kpi-lbl">کل ماشین‌آلات فعال</div>
      <div class="kpi-val">${toFa(totalMachines)} <span style="font-size:.82rem;font-weight:500">دستگاه</span></div>
      <div class="kpi-sub"><span>سنگین: <strong>${toFa(heavyTotal)}</strong></span><span>سبک: <strong>${toFa(lightTotal)}</strong></span></div>
    </div>
    <div class="kpi" style="--accent:#0369a1">
      <div class="kpi-lbl">مجموع ساعت کارکرد روز</div>
      <div class="kpi-val">${toFa(totalHours)} <span style="font-size:.82rem;font-weight:500">ساعت</span></div>
      <div class="kpi-sub"><span>سنگین: <strong>${toFa(heavyHrs)} س</strong></span><span>سبک: <strong>${toFa(lightHrs)} س</strong></span></div>
    </div>
    <div class="kpi" style="--accent:#10b981">
      <div class="kpi-lbl">دارای کارکرد امروز</div>
      <div class="kpi-val">${toFa(activeCount)} <span style="font-size:.82rem;color:#047857">(${toFa(activePct)}٪)</span></div>
      <div class="kpi-sub"><span>سنگین: <strong>${toFa(heavyActive)}</strong></span><span>سبک: <strong>${toFa(lightActive)}</strong></span></div>
    </div>
    <div class="kpi" style="--accent:#dc2626">
      <div class="kpi-lbl">بدون کارکرد / متوقف / عدم ثبت</div>
      <div class="kpi-val">${toFa(stoppedCount)} <span style="font-size:.82rem;color:#b91c1c">(${toFa(stoppedPct)}٪)</span></div>
      <div class="kpi-sub"><span>سنگین: <strong>${toFa(heavyStopped)}</strong></span><span>سبک: <strong>${toFa(lightStopped)}</strong></span></div>
    </div>
  </section>

  <section class="charts">
    <div class="card">
      <div class="card-title"><span>خلاصه کارکرد به تفکیک رده</span></div>
      <div class="bar-row">
        <div class="bar-hdr"><span><strong>ماشین‌آلات سنگین</strong> (${toFa(heavyActive)} از ${toFa(heavyTotal)} فعال — ${toFa(heavyPct)}٪)</span><strong>${toFa(heavyHrs)} ساعت</strong></div>
        <div class="bar-track"><svg viewBox="0 0 100 10" preserveAspectRatio="none" width="100%" height="11"><rect width="${heavyPct}" height="10" fill="#10b981"/></svg></div>
      </div>
      <div class="bar-row">
        <div class="bar-hdr"><span><strong>ماشین‌آلات سبک</strong> (${toFa(lightActive)} از ${toFa(lightTotal)} فعال — ${toFa(lightPct)}٪)</span><strong>${toFa(lightHrs)} ساعت</strong></div>
        <div class="bar-track"><svg viewBox="0 0 100 10" preserveAspectRatio="none" width="100%" height="11"><rect width="${lightPct}" height="10" fill="#0369a1"/></svg></div>
      </div>
    </div>
  </section>

  <section class="card">
    <div class="card-title">
      <span>لیست کامل ماشین‌آلات (${toFa(rows.length)} دستگاه)</span>
      <div class="view-toggle no-print">
        <button type="button" id="btnMachCompact" class="vt-btn active" onclick="setMachView('compact')">فشرده</button>
        <button type="button" id="btnMachTable" class="vt-btn" onclick="setMachView('table')">جدول کامل</button>
      </div>
    </div>

    <div class="filters no-print">
      <input id="q" type="text" placeholder="جستجو نوع، کد، مالک یا واحد..." oninput="filterRows()" />
      <select id="fCat" onchange="filterRows()"><option value="all">همه رده‌ها</option><option value="HEAVY">فقط سنگین</option><option value="LIGHT">فقط سبک</option></select>
      <select id="fSt" onchange="filterRows()"><option value="all">همه وضعیت‌ها</option><option value="active">فعال</option><option value="standby">استندبای</option><option value="breakdown">خراب</option><option value="unlogged">عدم ثبت</option></select>
    </div>

    <!-- Default: Ultra-compact 2-line mobile-friendly list -->
    <div id="machCompactWrap">
      <div id="machCompactList" class="m-compact-list">
        ${rows
          .map(
            (r) => `<div class="m-compact-row st-row-${r.status}" data-cat="${r.category}" data-st="${r.status}" data-hrs="${r.hours}" data-hay="${esc(`${r.type} ${r.code} ${r.owner} ${r.unitName} ${r.ownership}`).toLowerCase()}">
              <div class="mcr-top">
                <div class="mcr-left">
                  <span class="mcr-idx">${toFa(r.idx)}</span>
                  <span class="mcr-title">${esc(r.type)} <span class="mcr-code">(${esc(r.code)})</span></span>
                  <span class="cat-tag ${r.category === "LIGHT" ? "light" : ""}">${r.category === "HEAVY" ? "سنگین" : "سبک"}</span>
                </div>
                <div class="mcr-right">
                  <span class="st st-${r.status}">${esc(r.stLabel)}</span>
                  <span class="mcr-hrs">${toFa(r.hours)} س</span>
                </div>
              </div>
              <div class="mcr-sub">
                <span>${esc(r.groupLabel)} (#${toFa(r.groupIdx)})</span>
                <span>·</span>
                <span>ورود: ${esc(r.startDate)}</span>
                <span>·</span>
                <span>${esc(r.unitName)}</span>
                <span>·</span>
                <span>${esc(r.owner)}</span>
                <span>·</span>
                <span>${esc(r.ownership)}</span>
                ${r.desc !== "—" ? `<span>·</span><span class="mcr-reason ${r.status === "standby" ? "is-standby" : ""}">${esc(r.desc)}</span>` : ""}
              </div>
            </div>`
          )
          .join("")}
      </div>
    </div>

    <!-- Optional: Clean horizontally scrollable full table (also used for print) -->
    <div id="machTableWrap" class="tbl-scroll hidden">
      <table id="mTable">
        <thead>
          <tr><th>ردیف</th><th>نوع و کد دستگاه</th><th>رده / مالکیت</th><th>مالک</th><th>واحد</th><th>وضعیت</th><th>ساعت</th><th>توضیحات / علت توقف</th></tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `<tr data-cat="${r.category}" data-st="${r.status}" data-hrs="${r.hours}" data-hay="${esc(`${r.type} ${r.code} ${r.owner} ${r.unitName} ${r.ownership}`).toLowerCase()}">
                <td>${toFa(r.idx)}</td>
                <td><strong>${esc(r.type)}</strong> <span style="color:var(--muted)">(${esc(r.code)})</span></td>
                <td><span class="cat-tag ${r.category === "LIGHT" ? "light" : ""}">${r.category === "HEAVY" ? "سنگین" : "سبک"}</span> · ${esc(r.ownership)}</td>
                <td>${esc(r.owner)}</td>
                <td>${esc(r.unitName)}</td>
                <td><span class="st st-${r.status}">${esc(r.stLabel)}</span></td>
                <td><strong>${toFa(r.hours)} س</strong></td>
                <td class="desc-col">${esc(r.desc)}</td>
              </tr>`
            )
            .join("")}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="6">جمع کل (${toFa(rows.length)} دستگاه)</td>
            <td>${toFa(totalHours)} س</td>
            <td>فعال: ${toFa(activeCount)} · متوقف/عدم ثبت: ${toFa(stoppedCount)}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div class="m-compact-foot no-print">
      <span>جمع کل نمایش‌داده‌شده: <strong id="visCount">${toFa(rows.length)}</strong> دستگاه</span>
      <span>مجموع ساعت: <strong id="visHrs">${toFa(totalHours)}</strong> ساعت</span>
    </div>
  </section>

  <div class="sigs">
    <div class="sig">${esc(settings?.sigPreparer || "تهیه کننده")}</div>
    <div class="sig">${esc(settings?.sigReviewer || "تایید کننده")}</div>
    <div class="sig">${esc(settings?.sigApprover || "تصویب کننده")}</div>
  </div>
</div>
<script>
var faDigits=['۰','۱','۲','۳','۴','۵','۶','۷','۸','۹'];
function toFaNum(n){return String(n).replace(/[0-9]/g,function(d){return faDigits[+d];});}
function setMachView(mode){
  var cw=document.getElementById('machCompactWrap');
  var tw=document.getElementById('machTableWrap');
  var b1=document.getElementById('btnMachCompact');
  var b2=document.getElementById('btnMachTable');
  if(mode==='table'){
    cw.classList.add('hidden');
    tw.classList.remove('hidden');
    b1.classList.remove('active');
    b2.classList.add('active');
  } else {
    tw.classList.add('hidden');
    cw.classList.remove('hidden');
    b2.classList.remove('active');
    b1.classList.add('active');
  }
}
function filterRows(){
  var q=(document.getElementById('q').value||'').trim().toLowerCase();
  var cat=document.getElementById('fCat').value;
  var st=document.getElementById('fSt').value;
  var cnt=0, hrs=0;
  document.querySelectorAll('#machCompactList .m-compact-row').forEach(function(el){
    var ok=(cat==='all'||el.dataset.cat===cat)&&(st==='all'||el.dataset.st===st)&&(!q||el.dataset.hay.indexOf(q)!==-1);
    el.style.display=ok?'':'none';
    if(ok){cnt++; hrs+=Number(el.dataset.hrs)||0;}
  });
  document.querySelectorAll('#mTable tbody tr').forEach(function(tr){
    var ok=(cat==='all'||tr.dataset.cat===cat)&&(st==='all'||tr.dataset.st===st)&&(!q||tr.dataset.hay.indexOf(q)!==-1);
    tr.style.display=ok?'':'none';
  });
  document.getElementById('visCount').textContent=toFaNum(cnt);
  document.getElementById('visHrs').textContent=toFaNum(Math.round(hrs*100)/100);
}
</script>
</body>
</html>`;

  const disposition = isInline ? "inline" : "attachment";
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `${disposition}; filename="Machinery-Report-${jy}-${pad2(jm)}-${pad2(jd)}-Daily.html"`,
    },
  });
}
