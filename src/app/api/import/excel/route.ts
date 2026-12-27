import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getDaysInJalaliMonth, jalaliToDateKey, normalizePersian, parseMonthKey } from "@/lib/jalali";

function compactKey(s: string | null | undefined): string {
  return normalizePersian(s).replace(/\s+/g, "").toLowerCase();
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "فرم آپلود نامعتبر است." }, { status: 400 });

  const file = form.get("file") as File | null;
  const mode = String(form.get("mode") || "personnel_monthly");
  const monthKey = String(form.get("monthKey") || "");

  if (!file || !/^\d{4}-\d{2}$/.test(monthKey)) {
    return NextResponse.json({ error: "فایل اکسل و ماه مقصد الزامی هستند." }, { status: 400 });
  }
  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: "حجم فایل نباید بیشتر از ۱۰ مگابایت باشد." }, { status: 400 });
  }

  const ms = await prisma.monthState.findUnique({ where: { monthKey } });
  const wasLocked = Boolean(ms?.isLocked);
  // MANAGER has zero locks — allowed to import even into locked months (logged below)
  void wasLocked;

  const buf = Buffer.from(await file.arrayBuffer());
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "buffer" });
  } catch {
    return NextResponse.json({ error: "خطا در خواندن فایل اکسل." }, { status: 400 });
  }

  const { jy, jm } = parseMonthKey(monthKey);
  const daysInM = getDaysInJalaliMonth(jy, jm);
  await prisma.monthState.upsert({
    where: { monthKey },
    update: {},
    create: { monthKey, jYear: jy, jMonth: jm, daysInMonth: daysInM, isLocked: false },
  });

  const unmatchedNames: string[] = [];
  let matched = 0;
  let recordsUpserted = 0;

  if (mode === "personnel_monthly") {
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null });
    const workers = await prisma.worker.findMany();
    const byCode = new Map(workers.map((w) => [String(w.code).trim(), w]));
    const byName = new Map<string, (typeof workers)[number]>();
    for (const w of workers) {
      byName.set(compactKey(w.fullName), w);
      byName.set(compactKey(`${w.lastName}${w.firstName}`), w);
    }

    for (let r = 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const firstCell = String(row[0] ?? "").trim();
      const secondCell = String(row[1] ?? "").trim();
      if (!firstCell && !secondCell) continue;
      if (firstCell.includes("ردیف") || secondCell.includes("نام")) continue;

      // STRICT RULE: Skip machinery rows even if mixed in uploaded Excel!
      const typeGuess = String(row[1] ?? row[2] ?? "").trim();
      if (typeGuess === "استیجاری" || typeGuess === "دستگاه") continue;

      let w = byCode.get(firstCell) || byName.get(compactKey(secondCell)) || byName.get(compactKey(firstCell));
      if (!w) {
        const candidateName = secondCell || firstCell;
        if (candidateName && candidateName.length >= 3 && !/^\d+$/.test(candidateName)) {
          unmatchedNames.push(candidateName);
          await prisma.importMismatchReport.create({
            data: {
              sourceFile: file.name,
              sourceName: candidateName,
              matchedWorkerId: null,
              matchedWorkerName: null,
              mismatchType: "UNMATCHED",
              detail: `آپلود ماهانه ${monthKey} — ردیف ${r + 1} تطبیق نیافت.`,
            },
          });
        }
        continue;
      }

      matched++;
      const dayColStart = byCode.has(firstCell) ? 3 : 2;
      for (let d = 1; d <= daysInM; d++) {
        const raw = row[dayColStart + (d - 1)];
        if (raw == null || String(raw).trim() === "" || String(raw).trim() === ".") continue;
        const sv = String(raw).trim();
        const dateKey = jalaliToDateKey(jy, jm, d);
        let status = "present";
        let baseHours = 10;
        let overtime = 0;
        let totalHours = 10;
        let note = "";

        if (sv === "غ") {
          status = "absent"; baseHours = 0; totalHours = 0; note = "غیبت";
        } else if (sv === "م") {
          status = "leave"; baseHours = 0; totalHours = 0; note = "مرخصی کارگاهی (م)";
        } else if (sv === "تسویه") {
          status = "settled"; baseHours = 0; totalHours = 0; note = "تسویه";
        } else {
          const num = Number(sv);
          if (!Number.isFinite(num)) continue;
          if (num === 0) {
            status = "leave"; baseHours = 0; totalHours = 0; note = "مرخصی کارگاهی (م)";
          } else {
            const hrs = num === 1 ? 10 : num;
            baseHours = Math.min(10, hrs);
            overtime = Math.max(0, hrs - 10);
            totalHours = hrs;
          }
        }

        await prisma.attendanceRecord.upsert({
          where: { workerId_monthKey_jDay: { workerId: w.id, monthKey, jDay: d } },
          update: { status, baseHours, overtime, totalHours, note, dateKey, updatedById: user.id },
          create: { workerId: w.id, monthKey, jYear: jy, jMonth: jm, jDay: d, dateKey, status, baseHours, overtime, totalHours, note, updatedById: user.id },
        });
        recordsUpserted++;
      }
    }
  } else {
    const category = mode === "machinery_heavy" ? "HEAVY" : "LIGHT";
    const coverWs = wb.Sheets["روکش"] || wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(coverWs, { header: 1, defval: null });
    const machines = await prisma.machine.findMany({ where: { category } });

    for (let r = 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const r0 = String(row[0] ?? "").trim();
      if (r0.includes("جمع")) break;
      const owner = String(row[1] ?? "").trim();
      if (!owner || owner.includes("نام مالک")) continue;

      const ck = compactKey(owner);
      const mach =
        machines.find((m) => m.code === r0) ||
        machines.find((m) => compactKey(m.ownerName) === ck || (ck.length >= 4 && compactKey(m.ownerName).includes(ck)));
      if (!mach) {
        unmatchedNames.push(owner);
        continue;
      }
      matched++;
      const unitRate = Number(row[37]);
      const deduction = Number(row[38]);
      const note = String(row[40] ?? "").trim();
      if (Number.isFinite(unitRate) || Number.isFinite(deduction) || note) {
        await prisma.machineMonthlyMeta.upsert({
          where: { machineId_monthKey: { machineId: mach.id, monthKey } },
          update: {
            unitRate: Number.isFinite(unitRate) && unitRate > 0 ? Math.round(unitRate) : undefined,
            deduction: Number.isFinite(deduction) ? Math.round(deduction) : 0,
            note,
          },
          create: {
            machineId: mach.id,
            monthKey,
            unitRate: Number.isFinite(unitRate) && unitRate > 0 ? Math.round(unitRate) : null,
            deduction: Number.isFinite(deduction) ? Math.round(deduction) : 0,
            note,
          },
        });
      }

      for (let d = 1; d <= daysInM; d++) {
        const raw = row[2 + d];
        if (raw == null || String(raw).trim() === "") continue;
        const hrs = Number(raw) || 0;
        const dateKey = jalaliToDateKey(jy, jm, d);
        await prisma.machineLog.upsert({
          where: { machineId_monthKey_jDay: { machineId: mach.id, monthKey, jDay: d } },
          update: { status: hrs > 0 ? "active" : "standby", hours: hrs, dateKey, updatedById: user.id },
          create: { machineId: mach.id, monthKey, jYear: jy, jMonth: jm, jDay: d, dateKey, status: hrs > 0 ? "active" : "standby", hours: hrs, updatedById: user.id },
        });
        recordsUpserted++;
      }
    }
  }

  await prisma.auditLog.create({
    data: {
      type: "import",
      actor: user.fullName,
      detail: `آپلود اکسل (${file.name}) برای ${monthKey}: ${matched} تطبیق، ${recordsUpserted} رکورد، ${unmatchedNames.length} مورد تطبیق‌نیافته.`,
    },
  });

  return NextResponse.json({
    ok: true,
    matched,
    recordsUpserted,
    unmatchedNames: unmatchedNames.slice(0, 30),
  });
}
