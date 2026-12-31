import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyInternalKey } from "@/lib/internal-auth";
import { g2j, monthKeyFrom, normalizePersian, toAsciiDigits } from "@/lib/jalali";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authErr = verifyInternalKey(req);
  if (authErr) return authErr;

  const qRaw = req.nextUrl.searchParams.get("q") || "";
  const qNorm = normalizePersian(toAsciiDigits(qRaw)).toLowerCase();

  const [settings, workers] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" }, select: { activeMonthKey: true } }),
    prisma.worker.findMany({
      where: { status: "active" },
      select: {
        id: true,
        code: true,
        firstName: true,
        lastName: true,
        fullName: true,
        role: true,
        nationalId: true,
        iban: true,
        bankName: true,
        unit: { select: { name: true } },
      },
      orderBy: [{ fullName: "asc" }],
    }),
  ]);

  const now = new Date();
  const [jy, jm] = g2j(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const currentMonthKey = settings?.activeMonthKey || monthKeyFrom(jy, jm);

  const filtered = workers
    .filter((w) => {
      if (!qNorm) return true;
      const hay = normalizePersian(
        toAsciiDigits(`${w.code} ${w.fullName} ${w.firstName} ${w.lastName} ${w.unit?.name || ""}`)
      ).toLowerCase();
      return hay.includes(qNorm);
    })
    .slice(0, 25);

  const workerIds = filtered.map((w) => w.id);
  const advanceCounts = workerIds.length
    ? await prisma.externalAdvanceSync.groupBy({
        by: ["workerId"],
        where: {
          workerId: { in: workerIds },
          monthKey: currentMonthKey,
          status: "ACTIVE",
        },
        _count: { _all: true },
      })
    : [];

  const countMap = new Map(advanceCounts.map((c) => [c.workerId, c._count._all]));

  // Internal-only (X-Internal-Key on 127.0.0.1) for FM12 Advance auto-fill; NEVER include salary/wage
  const result = filtered.map((w) => ({
    workerCode: w.code,
    fullName: w.fullName,
    unitName: w.unit?.name || "",
    jobTitle: w.role || "",
    nationalId: (w.nationalId || "").trim(),
    iban: (w.iban || "").trim(),
    bankName: (w.bankName || "").trim(),
    accountNo: "",
    currentMonthAdvanceCount: countMap.get(w.id) || 0,
  }));

  return NextResponse.json({
    workers: result,
    currentMonthKey,
  });
}
