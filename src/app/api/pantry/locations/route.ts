import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import { g2j, monthKeyFrom, pad2 } from "@/lib/jalali";

function getPrevDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) - 86400000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;

  const rawDate = req.nextUrl.searchParams.get("dateKey") || "";
  const unitId = req.nextUrl.searchParams.get("unitId") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    return NextResponse.json({ error: "تاریخ نامعتبر است." }, { status: 400 });
  }

  const isPantry = hasPantryPrivileges(user);
  const isSup = user.role === "SUPERVISOR";
  if (!isPantry && !isSup) {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }
  if (!isPantry && isSup && unitId && unitId !== user.unitId) {
    return NextResponse.json({ error: "فقط مجاز به مشاهده واحد خودتان هستید." }, { status: 403 });
  }

  const effectiveUnitId = !isPantry && isSup ? user.unitId || "" : unitId;
  const rows = await prisma.pantryLocationSplit.findMany({
    where: {
      dateKey: rawDate,
      ...(effectiveUnitId ? { unitId: effectiveUnitId } : {}),
    },
    orderBy: { id: "asc" },
  });

  return NextResponse.json({
    dateKey: rawDate,
    unitId: effectiveUnitId,
    splits: rows.map((r) => ({
      id: r.id,
      unitId: r.unitId,
      location: r.location,
      count: r.count,
      note: r.note,
      updatedBy: r.updatedBy,
    })),
  });
}

const putSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  unitId: z.string().min(1),
  copyFromPrevDay: z.boolean().optional(),
  splits: z
    .array(
      z.object({
        location: z.string().max(120),
        count: z.number().int().min(0).max(2000),
        note: z.string().max(200).optional(),
      })
    )
    .optional(),
});

export async function PUT(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;

  const parsed = putSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "اطلاعات توزیع مکانی نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  const isPantry = hasPantryPrivileges(user);
  const isSup = user.role === "SUPERVISOR";

  if (!isPantry && !(isSup && user.unitId === d.unitId)) {
    return NextResponse.json({ error: "شما مجاز به ویرایش توزیع مکانی این واحد نیستید." }, { status: 403 });
  }

  const [gy, gm, gd] = d.dateKey.split("-").map(Number);
  const [jy, jm, jd] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  let nextSplits: { location: string; count: number; note: string }[] = [];
  if (d.copyFromPrevDay) {
    const prevKey = getPrevDateKey(d.dateKey);
    const prevRows = await prisma.pantryLocationSplit.findMany({
      where: { dateKey: prevKey, unitId: d.unitId },
      orderBy: { id: "asc" },
    });
    if (prevRows.length === 0) {
      return NextResponse.json({ error: "برای روز قبل تفکیک مکانی ثبت نشده است." }, { status: 404 });
    }
    nextSplits = prevRows.map((r) => ({ location: r.location, count: r.count, note: r.note }));
  } else {
    nextSplits = (d.splits || [])
      .map((s) => ({
        location: s.location.trim(),
        count: Math.max(0, Math.round(Number(s.count) || 0)),
        note: (s.note || "").trim(),
      }))
      .filter((s) => s.location.length > 0 && s.count > 0);
  }

  await prisma.$transaction(async (tx) => {
    await tx.pantryLocationSplit.deleteMany({
      where: { dateKey: d.dateKey, unitId: d.unitId },
    });
    if (nextSplits.length > 0) {
      await tx.pantryLocationSplit.createMany({
        data: nextSplits.map((s) => ({
          dateKey: d.dateKey,
          monthKey,
          jYear: jy,
          jMonth: jm,
          jDay: jd,
          unitId: d.unitId,
          location: s.location,
          count: s.count,
          note: s.note,
          updatedBy: user.fullName,
        })),
      });
    }
  });

  const saved = await prisma.pantryLocationSplit.findMany({
    where: { dateKey: d.dateKey, unitId: d.unitId },
    orderBy: { id: "asc" },
  });

  return NextResponse.json({
    ok: true,
    splits: saved.map((r) => ({
      id: r.id,
      unitId: r.unitId,
      location: r.location,
      count: r.count,
      note: r.note,
      updatedBy: r.updatedBy,
    })),
  });
}
