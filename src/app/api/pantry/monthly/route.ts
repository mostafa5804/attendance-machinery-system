import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import { getPantryDailyData } from "@/lib/pantry";
import { getDaysInJalaliMonth, getMonthTitleFa, jalaliToDateKey, parseMonthKey } from "@/lib/jalali";

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "شما دسترسی مشاهده گزارش ماهانه آبدارخانه را ندارید." }, { status: 403 });
  }

  const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const rawMonth = req.nextUrl.searchParams.get("monthKey") || settings?.activeMonthKey || "1405-10";
  const monthKey = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : settings?.activeMonthKey || "1405-10";
  const { jy, jm } = parseMonthKey(monthKey);
  const daysInMonth = getDaysInJalaliMonth(jy, jm);

  const dayDataList = await Promise.all(
    Array.from({ length: daysInMonth }, (_, i) => getPantryDailyData(jalaliToDateKey(jy, jm, i + 1)))
  );

  const days = dayDataList.map((d, idx) => ({
    jDay: idx + 1,
    dateKey: d.dateKey,
    jalaliLabel: d.jalaliLabel,
    autoPresent: d.totals.personnelLunch,
    rented: d.totals.rentedLunch,
    supClient: d.totals.clientLunch,
    guests: d.totals.guestLunch,
    grandLunch: d.totals.grandLunch,
    foodNote: d.daySummary.foodNote || "",
  }));

  const totals = days.reduce(
    (acc, d) => ({
      autoPresent: acc.autoPresent + d.autoPresent,
      rented: acc.rented + d.rented,
      supClient: acc.supClient + d.supClient,
      guests: acc.guests + d.guests,
      grandLunch: acc.grandLunch + d.grandLunch,
    }),
    { autoPresent: 0, rented: 0, supClient: 0, guests: 0, grandLunch: 0 }
  );

  return NextResponse.json({
    monthKey,
    monthTitle: getMonthTitleFa(monthKey),
    days,
    totals,
  });
}
