import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import { formatJalaliFullFromParts, g2j, monthKeyFrom } from "@/lib/jalali";

const DEFAULT_PANTRY_GROUPS = [
  { code: "supervision_client", name: "کارفرما و نظارت", sortOrder: 1 },
  { code: "guests", name: "مهمانان", sortOrder: 2 },
];

export async function ensureDefaultPantryGroups() {
  for (const g of DEFAULT_PANTRY_GROUPS) {
    await prisma.pantryGroup.upsert({
      where: { code: g.code },
      update: { isActive: true, name: g.name, sortOrder: g.sortOrder },
      create: g,
    });
  }
  await prisma.pantryGroup.updateMany({
    where: { code: "pantry_staff" },
    data: { isActive: false },
  });
}

export function normalizeFaName(raw: string): string {
  return (raw || "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u200c\u200f\u200e]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function getTehranTodayDateKey(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "شما دسترسی مشاهده پنل آبدارخانه را ندارید." }, { status: 403 });
  }

  await ensureDefaultPantryGroups();

  const rawDateKey = req.nextUrl.searchParams.get("dateKey") || "";
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDateKey) ? rawDateKey : getTehranTodayDateKey();
  const [gy, gm, gd] = dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  const [
    settings,
    units,
    allWorkers,
    attRecords,
    submissions,
    guests,
    allRentedMachines,
    machineLogs,
    daySummary,
    deliveries,
    locationSplits,
    optOuts,
    manualEntries,
  ] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.unit.findMany({ where: { status: "active" }, orderBy: { sortOrder: "asc" } }),
    // STRICT ZERO SENSITIVE PII
    prisma.worker.findMany({
      select: { id: true, fullName: true, role: true, unitId: true, status: true },
    }),
    prisma.attendanceRecord.findMany({
      where: { dateKey },
      select: { workerId: true, status: true, recordedUnitId: true },
    }),
    prisma.dailySubmission.findMany({ where: { dateKey } }),
    prisma.guestAssignment.findMany({ where: { dateKey, kind: "worker" } }),
    // STRICT RULE: ONLY RENTED machines WITH driver (NEVER COMPANY machines and NEVER key-handover / سوئیچ تحویل!)
    prisma.machine.findMany({
      where: { ownershipType: "RENTED", status: "active", isKeyHandover: false },
      select: { id: true, code: true, type: true, ownerName: true, operatorName: true, unitId: true },
    }),
    prisma.machineLog.findMany({
      where: { dateKey },
      select: { machineId: true, status: true, recordedUnitId: true },
    }),
    prisma.pantryDaySummary.findUnique({ where: { dateKey } }),
    prisma.pantryMealDelivery.findMany({ where: { dateKey } }),
    prisma.pantryLocationSplit.findMany({ where: { dateKey }, orderBy: { id: "asc" } }),
    prisma.pantryLunchOptOut.findMany({ where: { dateKey } }),
    prisma.pantryManualEntry.findMany({ where: { dateKey }, orderBy: { createdAt: "asc" } }),
  ]);

  const unitMap = new Map(units.map((u) => [u.id, u]));
  const workerMap = new Map(allWorkers.map((w) => [w.id, w]));
  const guestToUnit = new Map(guests.map((g) => [g.itemId, g.toUnitId]));
  const subMap = new Map(submissions.map((s) => [s.unitId, s]));
  const delivMap = new Map(deliveries.map((d) => [d.workerId, d]));
  const optOutSet = new Set(optOuts.filter((o) => o.optedOut).map((o) => o.personKey));

  const unitActiveCount = new Map<string, number>();
  for (const w of allWorkers) {
    if (w.status !== "active") continue;
    unitActiveCount.set(w.unitId, (unitActiveCount.get(w.unitId) || 0) + 1);
  }

  // ===== SECTION 1: PERSONNEL (Auto from present workers) =====
  const presentByUnit = new Map<string, Set<string>>();
  const anyLogByUnit = new Map<string, number>();
  const personnelNormalizedNames = new Set<string>();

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
      if (w?.fullName) personnelNormalizedNames.add(normalizeFaName(w.fullName));
    }
  }

  const splitsByUnit = new Map<string, { id: string; location: string; count: number; note: string }[]>();
  for (const sp of locationSplits) {
    const arr = splitsByUnit.get(sp.unitId) || [];
    arr.push({ id: sp.id, location: sp.location, count: sp.count, note: sp.note });
    splitsByUnit.set(sp.unitId, arr);
  }

  const locAgg = new Map<string, { count: number; units: { unitName: string; count: number }[] }>();
  const addLocAgg = (location: string, unitName: string, count: number) => {
    if (count <= 0) return;
    const key = location.trim() || "کارگاه (پیش‌فرض)";
    const cur = locAgg.get(key) || { count: 0, units: [] };
    cur.count += count;
    const ex = cur.units.find((x) => x.unitName === unitName);
    if (ex) ex.count += count;
    else cur.units.push({ unitName, count });
    locAgg.set(key, cur);
  };

  let totalDelivered = 0;
  let personnelLunchCount = 0;
  let supervisionLunchCount = 0;

  const isSupervisionUnit = (u: { code: string; name: string }) =>
    u.code === "supervision" || u.code === "u_supervision" || u.name.includes("نظارت");

  const supervisionWorkers: {
    workerId: string;
    personKey: string;
    fullName: string;
    role: string;
    unitId: string;
    unitName: string;
    included: boolean;
    delivered: boolean;
    deliveredAt: string | null;
    deliveredBy: string;
  }[] = [];

  const unitRows = units
    .filter((u) => {
      if (!isSupervisionUnit(u)) return true;
      // Move Supervision unit present workers into Section 3 (کارفرما و نظارت) instead of Section 1 (پرسنل)
      const pIds = Array.from(presentByUnit.get(u.id) || []);
      for (const wid of pIds) {
        const w = workerMap.get(wid);
        const deliv = delivMap.get(wid);
        const personKey = `w:${wid}`;
        const included = !optOutSet.has(personKey);
        const delivered = Boolean(deliv?.delivered);
        if (included) supervisionLunchCount++;
        if (included && delivered) totalDelivered++;
        supervisionWorkers.push({
          workerId: wid,
          personKey,
          fullName: w?.fullName || "—",
          role: w?.role || "",
          unitId: u.id,
          unitName: u.name,
          included,
          delivered,
          deliveredAt: deliv?.deliveredAt ? deliv.deliveredAt.toISOString() : null,
          deliveredBy: deliv?.deliveredBy || "",
        });
      }
      return false;
    })
    .map((u) => {
    const sub = subMap.get(u.id);
    const pIds = Array.from(presentByUnit.get(u.id) || []);
    const presentWorkers = pIds
      .map((wid) => {
        const w = workerMap.get(wid);
        const deliv = delivMap.get(wid);
        const personKey = `w:${wid}`;
        const included = !optOutSet.has(personKey);
        if (included) personnelLunchCount++;
        return {
          workerId: wid,
          personKey,
          fullName: w?.fullName || "—",
          role: w?.role || "",
          included,
          delivered: Boolean(deliv?.delivered),
          deliveredAt: deliv?.deliveredAt ? deliv.deliveredAt.toISOString() : null,
          deliveredBy: deliv?.deliveredBy || "",
        };
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, "fa"));

    const deliveredCount = presentWorkers.filter((pw) => pw.delivered && pw.included).length;
    totalDelivered += deliveredCount;
    const presentCount = presentWorkers.length;
    const lunchCount = presentWorkers.filter((pw) => pw.included).length;
    const hasDraft = (anyLogByUnit.get(u.id) || 0) > 0;
    const submissionStatus = sub ? "submitted" : hasDraft ? "draft" : "pending";

    const uSplits = splitsByUnit.get(u.id) || [];
    let splitSum = 0;
    for (const sp of uSplits) {
      splitSum += sp.count;
      addLocAgg(sp.location, u.name, sp.count);
    }
    const unassigned = Math.max(0, lunchCount - splitSum);
    if (unassigned > 0) addLocAgg("کارگاه (پیش‌فرض)", u.name, unassigned);

    return {
      unitId: u.id,
      unitCode: u.code,
      unitName: u.name,
      supervisorName: u.supervisorName,
      totalActiveWorkers: unitActiveCount.get(u.id) || 0,
      presentCount,
      lunchCount,
      deliveredCount,
      presentWorkers,
      locationSplits: uSplits,
      submissionStatus,
      submittedBy: sub?.submittedBy || "",
      submittedAt: sub?.submittedAt ? sub.submittedAt.toISOString() : null,
    };
  });

  // ===== SECTION 2: RENTED MACHINERY DRIVERS/OWNERS (Auto + Strict Deduplication!) =====
  // Only include RENTED machines logged as `active` today (NOT standby, breakdown, or leave!)
  const machLogMap = new Map(machineLogs.map((l) => [l.machineId, l]));
  const rentedByNormName = new Map<
    string,
    {
      personKey: string;
      displayName: string;
      machines: string[];
      unitName: string;
      included: boolean;
      delivered: boolean;
      deliveredAt: string | null;
      deliveredBy: string;
    }
  >();
  let dedupedWithPersonnel = 0;

  for (const m of allRentedMachines) {
    const log = machLogMap.get(m.id);
    if (!log || log.status !== "active") continue;
    const rawName = (m.operatorName && m.operatorName !== "—" && m.operatorName !== "-" ? m.operatorName : m.ownerName || "").trim();
    if (!rawName || rawName === "-" || rawName === "—") continue;
    const norm = normalizeFaName(rawName);
    if (!norm) continue;

    // DEDUP RULE 1: If person is already in `personnel` present list -> skip here (priority to personnel!)
    if (personnelNormalizedNames.has(norm)) {
      dedupedWithPersonnel++;
      continue;
    }

    // DEDUP RULE 2: If same owner/driver has 2+ active rented machines -> merge into 1 lunch portion!
    const existing = rentedByNormName.get(norm);
    const machLabel = `${m.type} (${m.code})`;
    if (existing) {
      if (!existing.machines.includes(machLabel)) existing.machines.push(machLabel);
    } else {
      const personKey = `m:${norm}`;
      const uName = unitMap.get(log.recordedUnitId || m.unitId)?.name || "ماشین‌آلات";
      const deliv = delivMap.get(personKey);
      const included = !optOutSet.has(personKey);
      const delivered = Boolean(deliv?.delivered);
      if (included && delivered) totalDelivered++;
      rentedByNormName.set(norm, {
        personKey,
        displayName: rawName,
        machines: [machLabel],
        unitName: uName,
        included,
        delivered,
        deliveredAt: deliv?.deliveredAt ? deliv.deliveredAt.toISOString() : null,
        deliveredBy: deliv?.deliveredBy || "",
      });
    }
  }

  const rentedList = Array.from(rentedByNormName.values()).sort((a, b) =>
    a.displayName.localeCompare(b.displayName, "fa")
  );
  const rentedLunchCount = rentedList.filter((r) => r.included).length;

  // ===== SECTIONS 3 & 4: CLIENT & GUEST (Manual Entries: name, count, hostUnit) =====
  const clientEntries = manualEntries
    .filter((e) => e.section === "client")
    .map((e) => ({
      id: e.id,
      section: "client" as const,
      fullName: e.fullName,
      count: e.count,
      hostUnitId: e.hostUnitId || "",
      hostUnitName: e.hostUnitId ? unitMap.get(e.hostUnitId)?.name || "—" : "عمومی کارگاه",
      note: e.note,
      createdBy: e.createdBy,
    }));
  const guestEntries = manualEntries
    .filter((e) => e.section === "guest")
    .map((e) => ({
      id: e.id,
      section: "guest" as const,
      fullName: e.fullName,
      count: e.count,
      hostUnitId: e.hostUnitId || "",
      hostUnitName: e.hostUnitId ? unitMap.get(e.hostUnitId)?.name || "—" : "عمومی کارگاه",
      note: e.note,
      createdBy: e.createdBy,
    }));

  supervisionWorkers.sort((a, b) => a.fullName.localeCompare(b.fullName, "fa"));
  const clientManualLunchCount = clientEntries.reduce((s, e) => s + e.count, 0);
  const clientLunchCount = supervisionLunchCount + clientManualLunchCount;
  const guestLunchCount = guestEntries.reduce((s, e) => s + e.count, 0);
  const grandLunch = personnelLunchCount + rentedLunchCount + clientLunchCount + guestLunchCount;

  const locationSummary = Array.from(locAgg.entries())
    .map(([location, info]) => ({ location, count: info.count, units: info.units }))
    .sort((a, b) => {
      if (a.location === "کارگاه (پیش‌فرض)") return -1;
      if (b.location === "کارگاه (پیش‌فرض)") return 1;
      return b.count - a.count;
    });

  const autoPresent = unitRows.reduce((s, r) => s + r.presentCount, 0);
  const submittedUnits = unitRows.filter((u) => u.submissionStatus === "submitted").length;

  return NextResponse.json({
    dateKey,
    monthKey,
    jalaliLabel: formatJalaliFullFromParts(jy, jm, jd),
    dinnerEnabled: Boolean(settings?.pantryDinnerEnabled),
    breakfastEnabled: Boolean(settings?.pantryBreakfastEnabled),
    daySummary: {
      status: daySummary?.status || "open",
      foodNote: daySummary?.foodNote || "",
      finalizedBy: daySummary?.finalizedBy || "",
      finalizedAt: daySummary?.finalizedAt ? daySummary.finalizedAt.toISOString() : null,
    },
    units: unitRows,
    supervisionWorkers,
    rentedList,
    dedupedWithPersonnel,
    clientEntries,
    guestEntries,
    locationSummary,
    totals: {
      autoPresent,
      personnelLunch: personnelLunchCount,
      rentedLunch: rentedLunchCount,
      supervisionLunch: supervisionLunchCount,
      clientLunch: clientLunchCount,
      guestLunch: guestLunchCount,
      grandLunch,
      totalDelivered,
      submittedUnits,
      totalUnits: unitRows.length,
    },
  });
}

const putSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  foodNote: z.string().max(1000).optional(),
  status: z.enum(["open", "finalized"]).optional(),
});

export async function PUT(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "شما دسترسی ثبت در پنل آبدارخانه را ندارید." }, { status: 403 });
  }

  const parsed = putSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "اطلاعات ارسالی نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  const [gy, gm, gd] = d.dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  const existingSummary = await prisma.pantryDaySummary.findUnique({ where: { dateKey: d.dateKey } });
  if (existingSummary?.status === "finalized" && !isFullAccess) {
    return NextResponse.json({ error: "آمار این روز نهایی شده است." }, { status: 423 });
  }
  if (d.status === "open" && existingSummary?.status === "finalized" && !isFullAccess) {
    return NextResponse.json({ error: "فقط مدیر سایت یا سرپرست کارگاه مجاز به بازگشایی است." }, { status: 403 });
  }

  const nextStatus = d.status ?? existingSummary?.status ?? "open";
  const keepFinalized = existingSummary?.status === "finalized" && nextStatus === "finalized";
  await prisma.pantryDaySummary.upsert({
    where: { dateKey: d.dateKey },
    update: {
      status: nextStatus,
      foodNote: d.foodNote !== undefined ? d.foodNote.trim() : existingSummary?.foodNote ?? "",
      finalizedBy: nextStatus === "finalized" ? (keepFinalized ? existingSummary?.finalizedBy || user.fullName : user.fullName) : "",
      finalizedAt: nextStatus === "finalized" ? (keepFinalized ? existingSummary?.finalizedAt || new Date() : new Date()) : null,
    },
    create: {
      dateKey: d.dateKey,
      monthKey,
      jYear: jy,
      jMonth: jm,
      jDay: jd,
      status: nextStatus,
      foodNote: d.foodNote?.trim() || "",
      finalizedBy: nextStatus === "finalized" ? user.fullName : "",
      finalizedAt: nextStatus === "finalized" ? new Date() : null,
    },
  });

  return NextResponse.json({ ok: true });
}
