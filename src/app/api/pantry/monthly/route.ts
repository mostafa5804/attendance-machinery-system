import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import {
  formatJalaliFullFromParts,
  getDaysInJalaliMonth,
  getMonthTitleFa,
  jalaliToDateKey,
  parseMonthKey,
} from "@/lib/jalali";
import { ensureDefaultPantryGroups } from "../daily/route";

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "شما دسترسی مشاهده گزارش آبدارخانه را ندارید." }, { status: 403 });
  }

  await ensureDefaultPantryGroups();

  const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const rawMk = req.nextUrl.searchParams.get("monthKey") || "";
  const monthKey = /^\d{4}-\d{2}$/.test(rawMk) ? rawMk : settings?.activeMonthKey || "1405-10";
  const { jy, jm } = parseMonthKey(monthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);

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

  const days = [];
  let totAuto = 0, totSupClient = 0, totGuests = 0, totGrandLunch = 0, totGrandDinner = 0, totGrandBreakfast = 0;

  for (let d = 1; d <= daysInM; d++) {
    const autoPresent = presentByDay.get(d)?.size || 0;
    const mcs = manualByDay.get(d) || [];
    let supClient = 0, guests = 0, dinnerMan = 0, breakfastMan = 0;
    for (const mc of mcs) {
      const code = groupCodeById.get(mc.groupId) || "";
      if (code === "supervision_client") supClient += mc.lunchCount;
      else if (code === "guests") guests += mc.lunchCount;
      else continue; // Ignore deactivated groups (pantry_staff)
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

  return NextResponse.json({
    monthKey,
    monthTitle: getMonthTitleFa(monthKey),
    dinnerEnabled: Boolean(settings?.pantryDinnerEnabled),
    breakfastEnabled: Boolean(settings?.pantryBreakfastEnabled),
    days,
    totals: {
      autoPresent: totAuto,
      supClient: totSupClient,
      guests: totGuests,
      grandLunch: totGrandLunch,
      grandDinner: totGrandDinner,
      grandBreakfast: totGrandBreakfast,
    },
  });
}
