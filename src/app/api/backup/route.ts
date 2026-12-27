import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

export async function GET() {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;

  const [
    settings,
    units,
    workers,
    machines,
    machineMonthlyMeta,
    monthStates,
    customHolidays,
    attendanceRecords,
    machineLogs,
    transfers,
    bundles,
    workerAssignmentHistory,
    workerMonthlyPayroll,
    workerRateHistory,
    machineRateHistory,
    dailySubmissions,
    slotUnlocks,
    unlockRequests,
    guestAssignments,
    alertFollowUps,
    pantryGroups,
    pantryManualCounts,
    pantryDaySummaries,
    importMismatchReports,
    users,
    auditLogs,
  ] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.unit.findMany(),
    prisma.worker.findMany(),
    prisma.machine.findMany(),
    prisma.machineMonthlyMeta.findMany(),
    prisma.monthState.findMany(),
    prisma.customHoliday.findMany(),
    prisma.attendanceRecord.findMany(),
    prisma.machineLog.findMany(),
    prisma.transferRequest.findMany(),
    prisma.crewBundle.findMany(),
    prisma.workerAssignmentHistory.findMany(),
    prisma.workerMonthlyPayroll.findMany(),
    prisma.workerRateHistory.findMany(),
    prisma.machineRateHistory.findMany(),
    prisma.dailySubmission.findMany(),
    prisma.slotUnlock.findMany(),
    prisma.unlockRequest.findMany(),
    prisma.guestAssignment.findMany(),
    prisma.alertFollowUp.findMany(),
    prisma.pantryGroup.findMany(),
    prisma.pantryManualCount.findMany(),
    prisma.pantryDaySummary.findMany(),
    prisma.importMismatchReport.findMany(),
    prisma.user.findMany({
      select: {
        id: true,
        username: true,
        passwordHash: true,
        fullName: true,
        role: true,
        unitId: true,
        workerId: true,
        hasHrAccess: true,
        hasPantryAccess: true,
        isActive: true,
        mustChangePassword: true,
      },
    }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 300 }),
  ]);

  const payload = {
    version: 8,
    exportedAt: new Date().toISOString(),
    settings,
    units,
    workers,
    machines,
    machineMonthlyMeta,
    monthStates,
    customHolidays,
    attendanceRecords,
    machineLogs,
    transfers,
    bundles,
    workerAssignmentHistory,
    workerMonthlyPayroll,
    workerRateHistory,
    machineRateHistory,
    dailySubmissions,
    slotUnlocks,
    unlockRequests,
    guestAssignments,
    alertFollowUps,
    pantryGroups,
    pantryManualCounts,
    pantryDaySummaries,
    importMismatchReports,
    users,
    auditLogs,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="Karkard_Backup_${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}

const restoreSchema = z.object({
  settings: z.record(z.string(), z.unknown()).nullable().optional(),
  units: z.array(z.record(z.string(), z.unknown())).min(1),
  workers: z.array(z.record(z.string(), z.unknown())),
  machines: z.array(z.record(z.string(), z.unknown())),
  machineMonthlyMeta: z.array(z.record(z.string(), z.unknown())).optional(),
  monthStates: z.array(z.record(z.string(), z.unknown())).optional(),
  customHolidays: z.array(z.record(z.string(), z.unknown())).optional(),
  attendanceRecords: z.array(z.record(z.string(), z.unknown())).optional(),
  machineLogs: z.array(z.record(z.string(), z.unknown())).optional(),
  transfers: z.array(z.record(z.string(), z.unknown())).optional(),
  bundles: z.array(z.record(z.string(), z.unknown())).optional(),
  workerAssignmentHistory: z.array(z.record(z.string(), z.unknown())).optional(),
  workerMonthlyPayroll: z.array(z.record(z.string(), z.unknown())).optional(),
  workerRateHistory: z.array(z.record(z.string(), z.unknown())).optional(),
  machineRateHistory: z.array(z.record(z.string(), z.unknown())).optional(),
  dailySubmissions: z.array(z.record(z.string(), z.unknown())).optional(),
  slotUnlocks: z.array(z.record(z.string(), z.unknown())).optional(),
  unlockRequests: z.array(z.record(z.string(), z.unknown())).optional(),
  guestAssignments: z.array(z.record(z.string(), z.unknown())).optional(),
  alertFollowUps: z.array(z.record(z.string(), z.unknown())).optional(),
  pantryGroups: z.array(z.record(z.string(), z.unknown())).optional(),
  pantryManualCounts: z.array(z.record(z.string(), z.unknown())).optional(),
  pantryDaySummaries: z.array(z.record(z.string(), z.unknown())).optional(),
  importMismatchReports: z.array(z.record(z.string(), z.unknown())).optional(),
  users: z.array(z.record(z.string(), z.unknown())).optional(),
});

function toDateOrNull(v: unknown): Date | null {
  if (!v) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;

  const rawBody = await req.json().catch(() => null);
  const parsed = restoreSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "فایل پشتیبان JSON معتبر نیست." }, { status: 400 });
  }
  const body = parsed.data;

  try {
    await prisma.$transaction(
      async (tx) => {
        if (body.settings && typeof body.settings === "object") {
          const s = body.settings;
          const cleanSettings = {
            projectName: typeof s.projectName === "string" ? s.projectName : undefined,
            companyName: typeof s.companyName === "string" ? s.companyName : undefined,
            subdomainLabel: typeof s.subdomainLabel === "string" ? s.subdomainLabel : undefined,
            standardShiftHours: typeof s.standardShiftHours === "number" ? s.standardShiftHours : undefined,
            lockHours: typeof s.lockHours === "number" ? s.lockHours : undefined,
            activeMonthKey: typeof s.activeMonthKey === "string" ? s.activeMonthKey : undefined,
            transferPolicy: typeof s.transferPolicy === "string" ? s.transferPolicy : undefined,
            logoDataUrl: typeof s.logoDataUrl === "string" ? s.logoDataUrl : undefined,
            maxLeaveDays: typeof s.maxLeaveDays === "number" ? s.maxLeaveDays : undefined,
            maxAbsentDays: typeof s.maxAbsentDays === "number" ? s.maxAbsentDays : undefined,
            maxDailyOt: typeof s.maxDailyOt === "number" ? s.maxDailyOt : undefined,
            maxMonthlyOt: typeof s.maxMonthlyOt === "number" ? s.maxMonthlyOt : undefined,
            maxBreakdownDays: typeof s.maxBreakdownDays === "number" ? s.maxBreakdownDays : undefined,
            maxStandbyDays: typeof s.maxStandbyDays === "number" ? s.maxStandbyDays : undefined,
            sigPreparer: typeof s.sigPreparer === "string" ? s.sigPreparer : undefined,
            sigReviewer: typeof s.sigReviewer === "string" ? s.sigReviewer : undefined,
            sigApprover: typeof s.sigApprover === "string" ? s.sigApprover : undefined,
            payrollFormulaMode: typeof s.payrollFormulaMode === "string" ? s.payrollFormulaMode : undefined,
            includeOvertimePay: typeof s.includeOvertimePay === "boolean" ? s.includeOvertimePay : undefined,
            overtimeCoeff: typeof s.overtimeCoeff === "number" ? s.overtimeCoeff : undefined,
            defaultUnlockMinutes: typeof s.defaultUnlockMinutes === "number" ? s.defaultUnlockMinutes : undefined,
            pantryDinnerEnabled: typeof s.pantryDinnerEnabled === "boolean" ? s.pantryDinnerEnabled : undefined,
            pantryBreakfastEnabled: typeof s.pantryBreakfastEnabled === "boolean" ? s.pantryBreakfastEnabled : undefined,
          };
          await tx.systemSetting.upsert({
            where: { id: "default" },
            update: cleanSettings,
            create: { id: "default", ...cleanSettings },
          });
        }

        for (const u of body.units) {
          const uData = {
            id: String(u.id),
            code: String(u.code),
            name: String(u.name),
            supervisorName: String(u.supervisorName || ""),
            phone: String(u.phone || ""),
            location: String(u.location || ""),
            status: String(u.status || "active"),
            sortOrder: Number(u.sortOrder) || 0,
          };
          await tx.unit.upsert({ where: { id: uData.id }, update: uData, create: uData });
        }

        if (body.monthStates) {
          for (const ms of body.monthStates) {
            const msData = {
              monthKey: String(ms.monthKey),
              jYear: Number(ms.jYear),
              jMonth: Number(ms.jMonth),
              daysInMonth: Number(ms.daysInMonth),
              isLocked: Boolean(ms.isLocked),
              lockedBy: ms.lockedBy ? String(ms.lockedBy) : null,
              lockedAt: toDateOrNull(ms.lockedAt),
              lockReason: String(ms.lockReason || ""),
            };
            await tx.monthState.upsert({
              where: { monthKey: msData.monthKey },
              update: msData,
              create: msData,
            });
          }
        }

        if (body.customHolidays) {
          await tx.customHoliday.deleteMany({});
          if (body.customHolidays.length) {
            await tx.customHoliday.createMany({
              data: body.customHolidays.map((h) => ({
                monthKey: String(h.monthKey),
                jYear: Number(h.jYear),
                jMonth: Number(h.jMonth),
                jDay: Number(h.jDay),
                title: String(h.title || ""),
              })),
            });
          }
        }

        for (const w of body.workers) {
          const wData = {
            id: String(w.id),
            code: String(w.code),
            firstName: String(w.firstName || ""),
            lastName: String(w.lastName || ""),
            fullName: String(w.fullName || ""),
            role: String(w.role || ""),
            empType: String(w.empType || "پرسنل"),
            unitId: String(w.unitId),
            status: String(w.status || "active"),
            phone: String(w.phone || ""),
            nationalId: String(w.nationalId || ""),
            birthDate: String(w.birthDate || ""),
            bankName: String(w.bankName || ""),
            iban: String(w.iban || ""),
            baseSalary24Days: w.baseSalary24Days != null ? Number(w.baseSalary24Days) : null,
            startDate: String(w.startDate || ""),
            exitDate: String(w.exitDate || ""),
            exitReason: String(w.exitReason || ""),
            monthNote: String(w.monthNote || ""),
          };
          await tx.worker.upsert({ where: { id: wData.id }, update: wData, create: wData });
        }

        for (const m of body.machines) {
          const mData = {
            id: String(m.id),
            code: String(m.code),
            type: String(m.type || ""),
            ownershipType: String(m.ownershipType || "RENTED"),
            category: String(m.category || "LIGHT"),
            ownerName: String(m.ownerName || ""),
            operatorName: String(m.operatorName || "—"),
            unitId: String(m.unitId),
            unitRate: Number(m.unitRate) || 0,
            deduction: Number(m.deduction) || 0,
            status: String(m.status || "active"),
            startDate: String(m.startDate || ""),
            exitDate: String(m.exitDate || ""),
            monthNote: String(m.monthNote || ""),
            bankName: String(m.bankName || ""),
            iban: String(m.iban || ""),
          };
          await tx.machine.upsert({ where: { id: mData.id }, update: mData, create: mData });
        }

        if (body.machineMonthlyMeta) {
          await tx.machineMonthlyMeta.deleteMany({});
          if (body.machineMonthlyMeta.length) {
            await tx.machineMonthlyMeta.createMany({
              data: body.machineMonthlyMeta.map((mm) => ({
                machineId: String(mm.machineId),
                monthKey: String(mm.monthKey),
                unitRate: mm.unitRate != null ? Number(mm.unitRate) : null,
                deduction: Number(mm.deduction) || 0,
                note: String(mm.note || ""),
              })),
            });
          }
        }

        if (body.workerMonthlyPayroll) {
          await tx.workerMonthlyPayroll.deleteMany({});
          if (body.workerMonthlyPayroll.length) {
            await tx.workerMonthlyPayroll.createMany({
              data: body.workerMonthlyPayroll.map((p) => ({
                workerId: String(p.workerId),
                monthKey: String(p.monthKey),
                entitledLeave: Number(p.entitledLeave) || 0,
                sickLeave: Number(p.sickLeave) || 0,
                advanceDeduction: Number(p.advanceDeduction) || 0,
                bonus: Number(p.bonus) || 0,
                note: String(p.note || ""),
              })),
            });
          }
        }

        if (body.workerRateHistory) {
          await tx.workerRateHistory.deleteMany({});
          if (body.workerRateHistory.length) {
            await tx.workerRateHistory.createMany({
              data: body.workerRateHistory.map((r) => ({
                workerId: String(r.workerId),
                effectiveFromDate: String(r.effectiveFromDate),
                effectiveFromMonth: String(r.effectiveFromMonth),
                baseSalary24Days: Number(r.baseSalary24Days) || 0,
                reason: String(r.reason || ""),
                createdBy: String(r.createdBy || ""),
              })),
            });
          }
        }

        if (body.machineRateHistory) {
          await tx.machineRateHistory.deleteMany({});
          if (body.machineRateHistory.length) {
            await tx.machineRateHistory.createMany({
              data: body.machineRateHistory.map((r) => ({
                machineId: String(r.machineId),
                effectiveFromDate: String(r.effectiveFromDate),
                effectiveFromMonth: String(r.effectiveFromMonth),
                unitRate: Number(r.unitRate) || 0,
                reason: String(r.reason || ""),
                createdBy: String(r.createdBy || ""),
              })),
            });
          }
        }

        if (body.attendanceRecords) {
          await tx.attendanceRecord.deleteMany({});
          for (let i = 0; i < body.attendanceRecords.length; i += 400) {
            const chunk = body.attendanceRecords.slice(i, i + 400).map((r) => ({
              workerId: String(r.workerId),
              monthKey: String(r.monthKey),
              jYear: Number(r.jYear),
              jMonth: Number(r.jMonth),
              jDay: Number(r.jDay),
              dateKey: String(r.dateKey),
              status: String(r.status),
              baseHours: Number(r.baseHours) || 0,
              overtime: Number(r.overtime) || 0,
              totalHours: Number(r.totalHours) || 0,
              note: String(r.note || ""),
              recordedUnitId: r.recordedUnitId ? String(r.recordedUnitId) : null,
              updatedById: r.updatedById ? String(r.updatedById) : null,
            }));
            await tx.attendanceRecord.createMany({ data: chunk });
          }
        }

        if (body.machineLogs) {
          await tx.machineLog.deleteMany({});
          for (let i = 0; i < body.machineLogs.length; i += 400) {
            const chunk = body.machineLogs.slice(i, i + 400).map((l) => ({
              machineId: String(l.machineId),
              monthKey: String(l.monthKey),
              jYear: Number(l.jYear),
              jMonth: Number(l.jMonth),
              jDay: Number(l.jDay),
              dateKey: String(l.dateKey),
              status: String(l.status),
              hours: Number(l.hours) || 0,
              stopNoWork: Boolean(l.stopNoWork),
              stopUnavailable: Boolean(l.stopUnavailable),
              stopRepair: Boolean(l.stopRepair),
              stopWeather: Boolean(l.stopWeather),
              note: String(l.note || ""),
              recordedUnitId: l.recordedUnitId ? String(l.recordedUnitId) : null,
              updatedById: l.updatedById ? String(l.updatedById) : null,
            }));
            await tx.machineLog.createMany({ data: chunk });
          }
        }

        if (body.transfers) {
          await tx.transferRequest.deleteMany({});
          if (body.transfers.length) {
            await tx.transferRequest.createMany({
              data: body.transfers.map((t) => ({
                id: String(t.id),
                kind: String(t.kind),
                itemIdsJson: String(t.itemIdsJson || "[]"),
                fromUnitId: String(t.fromUnitId),
                toUnitId: String(t.toUnitId),
                mode: String(t.mode || "temp"),
                startDate: String(t.startDate || ""),
                endDate: String(t.endDate || ""),
                reason: String(t.reason || ""),
                status: String(t.status || "pending_counterpart"),
                requestedBy: String(t.requestedBy || ""),
                requestedByUnitId: String(t.requestedByUnitId || ""),
              })),
            });
          }
        }

        if (body.bundles) {
          await tx.crewBundle.deleteMany({});
          if (body.bundles.length) {
            await tx.crewBundle.createMany({
              data: body.bundles.map((b) => ({
                id: String(b.id),
                name: String(b.name),
                unitId: String(b.unitId),
                workerIdsJson: String(b.workerIdsJson || "[]"),
                machineIdsJson: String(b.machineIdsJson || "[]"),
              })),
            });
          }
        }

        if (body.workerAssignmentHistory) {
          await tx.workerAssignmentHistory.deleteMany({});
          for (let i = 0; i < body.workerAssignmentHistory.length; i += 400) {
            const chunk = body.workerAssignmentHistory.slice(i, i + 400).map((h) => ({
              workerId: String(h.workerId),
              unitId: String(h.unitId),
              fromDate: String(h.fromDate),
              toDate: String(h.toDate),
              note: String(h.note || ""),
              kind: String(h.kind || "current"),
            }));
            await tx.workerAssignmentHistory.createMany({ data: chunk });
          }
        }

        if (body.dailySubmissions) {
          await tx.dailySubmission.deleteMany({});
          if (body.dailySubmissions.length) {
            await tx.dailySubmission.createMany({
              data: body.dailySubmissions.map((s) => ({
                unitId: String(s.unitId),
                dateKey: String(s.dateKey),
                monthKey: String(s.monthKey),
                jDay: Number(s.jDay),
                submittedBy: String(s.submittedBy || ""),
                submittedAt: toDateOrNull(s.submittedAt) || new Date(),
              })),
            });
          }
        }

        if (body.slotUnlocks) {
          await tx.slotUnlock.deleteMany({});
          if (body.slotUnlocks.length) {
            await tx.slotUnlock.createMany({
              data: body.slotUnlocks.map((u) => ({
                unitId: String(u.unitId),
                dateKey: String(u.dateKey),
                reason: String(u.reason || ""),
                unlockedBy: String(u.unlockedBy || ""),
                unlockedAt: toDateOrNull(u.unlockedAt) || new Date(),
                expiresAt: toDateOrNull(u.expiresAt),
              })),
            });
          }
        }

        if (body.unlockRequests) {
          await tx.unlockRequest.deleteMany({});
          if (body.unlockRequests.length) {
            await tx.unlockRequest.createMany({
              data: body.unlockRequests.map((r) => ({
                id: String(r.id),
                unitId: String(r.unitId),
                dateKey: String(r.dateKey),
                monthKey: String(r.monthKey),
                jDay: Number(r.jDay),
                scope: String(r.scope || "attendance"),
                targetAudience: String(r.targetAudience || "manager"),
                requestMode: String(r.requestMode || "direct_apply"),
                requestedMinutes: Number(r.requestedMinutes) || 0,
                reason: String(r.reason || ""),
                proposedJson: String(r.proposedJson || "[]"),
                status: String(r.status || "pending"),
                requestedById: String(r.requestedById || ""),
                requestedByName: String(r.requestedByName || ""),
                reviewedByName: String(r.reviewedByName || ""),
                reviewNote: String(r.reviewNote || ""),
                grantedMinutes: r.grantedMinutes != null ? Number(r.grantedMinutes) : null,
                expiresAt: toDateOrNull(r.expiresAt),
                reviewedAt: toDateOrNull(r.reviewedAt),
              })),
            });
          }
        }

        if (body.guestAssignments) {
          await tx.guestAssignment.deleteMany({});
          if (body.guestAssignments.length) {
            await tx.guestAssignment.createMany({
              data: body.guestAssignments.map((g) => ({
                dateKey: String(g.dateKey),
                kind: String(g.kind),
                itemId: String(g.itemId),
                fromUnitId: String(g.fromUnitId),
                toUnitId: String(g.toUnitId),
                createdBy: String(g.createdBy || ""),
              })),
            });
          }
        }

        if (body.alertFollowUps) {
          await tx.alertFollowUp.deleteMany({});
          if (body.alertFollowUps.length) {
            await tx.alertFollowUp.createMany({
              data: body.alertFollowUps.map((a) => ({
                alertId: String(a.alertId),
                status: String(a.status || "new"),
                note: String(a.note || ""),
                updatedBy: String(a.updatedBy || ""),
              })),
            });
          }
        }

        if (body.pantryGroups) {
          for (const g of body.pantryGroups) {
            const gData = {
              id: String(g.id),
              code: String(g.code),
              name: String(g.name),
              sortOrder: Number(g.sortOrder) || 0,
              isActive: Boolean(g.isActive ?? true),
            };
            await tx.pantryGroup.upsert({
              where: { code: gData.code },
              update: { name: gData.name, sortOrder: gData.sortOrder, isActive: gData.isActive },
              create: gData,
            });
          }
        }

        if (body.pantryManualCounts) {
          await tx.pantryManualCount.deleteMany({});
          if (body.pantryManualCounts.length) {
            await tx.pantryManualCount.createMany({
              data: body.pantryManualCounts.map((mc) => ({
                dateKey: String(mc.dateKey),
                monthKey: String(mc.monthKey),
                jYear: Number(mc.jYear),
                jMonth: Number(mc.jMonth),
                jDay: Number(mc.jDay),
                groupId: String(mc.groupId),
                lunchCount: Number(mc.lunchCount) || 0,
                dinnerCount: Number(mc.dinnerCount) || 0,
                breakfastCount: Number(mc.breakfastCount) || 0,
                isVerified: Boolean(mc.isVerified),
                verifiedBy: String(mc.verifiedBy || ""),
                verifiedAt: toDateOrNull(mc.verifiedAt),
                note: String(mc.note || ""),
                updatedById: mc.updatedById ? String(mc.updatedById) : null,
              })),
            });
          }
        }

        if (body.pantryDaySummaries) {
          await tx.pantryDaySummary.deleteMany({});
          if (body.pantryDaySummaries.length) {
            await tx.pantryDaySummary.createMany({
              data: body.pantryDaySummaries.map((s) => ({
                dateKey: String(s.dateKey),
                monthKey: String(s.monthKey),
                jYear: Number(s.jYear),
                jMonth: Number(s.jMonth),
                jDay: Number(s.jDay),
                status: String(s.status || "open"),
                foodNote: String(s.foodNote || ""),
                finalizedBy: String(s.finalizedBy || ""),
                finalizedAt: toDateOrNull(s.finalizedAt),
              })),
            });
          }
        }

        if (body.importMismatchReports) {
          await tx.importMismatchReport.deleteMany({});
          if (body.importMismatchReports.length) {
            await tx.importMismatchReport.createMany({
              data: body.importMismatchReports.map((im) => ({
                sourceFile: String(im.sourceFile || ""),
                sourceName: String(im.sourceName || ""),
                matchedWorkerId: im.matchedWorkerId ? String(im.matchedWorkerId) : null,
                matchedWorkerName: im.matchedWorkerName ? String(im.matchedWorkerName) : null,
                mismatchType: String(im.mismatchType || "UNMATCHED"),
                detail: String(im.detail || ""),
              })),
            });
          }
        }

        // Restore non-conflicting users while preserving the currently logged-in MANAGER!
        if (body.users) {
          for (const usr of body.users) {
            const uname = String(usr.username || "");
            if (!uname || uname === user.username) continue;
            const exists = await tx.user.findUnique({ where: { username: uname } });
            if (exists) continue;
            await tx.user.create({
              data: {
                username: uname,
                passwordHash: String(usr.passwordHash || ""),
                fullName: String(usr.fullName || uname),
                role: String(usr.role || "SUPERVISOR"),
                unitId: usr.unitId ? String(usr.unitId) : null,
                workerId: usr.workerId ? String(usr.workerId) : null,
                hasHrAccess: Boolean(usr.hasHrAccess),
                hasPantryAccess: Boolean(usr.hasPantryAccess),
                isActive: Boolean(usr.isActive ?? true),
                mustChangePassword: Boolean(usr.mustChangePassword),
              },
            });
          }
        }

        await tx.auditLog.create({
          data: {
            type: "settings",
            actor: user.fullName,
            detail: `بازیابی کامل نسخه پشتیبان JSON (${body.workers.length} نیرو، ${body.machines.length} دستگاه).`,
          },
        });
      },
      { timeout: 60000, maxWait: 10000 }
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Backup restore failed:", err);
    return NextResponse.json({ error: "خطا در بازیابی فایل پشتیبان." }, { status: 500 });
  }
}
