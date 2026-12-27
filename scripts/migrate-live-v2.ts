import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const UNUSED_SEED_USERNAMES = [
  "hr",
  "sup_exec",
  "sup_support",
  "sup_tech",
  "sup_technical",
  "sup_admin",
  "sup_finance",
  "sup_survey",
  "sup_hse",
  "sup_machinery",
  "sup_supervision",
];

async function main() {
  // 1. Remove pre-seeded unused accounts ONLY
  const deleted = await prisma.user.deleteMany({
    where: { username: { in: UNUSED_SEED_USERNAMES } },
  });
  console.log(`Removed unused pre-seeded accounts: ${deleted.count}`);

  // 2. Ensure manager exists, is active, and flag mustChangePassword if still on "123456"
  let manager = await prisma.user.findUnique({ where: { username: "manager" } });
  if (!manager) {
    const hash = await bcrypt.hash("123456", 10);
    manager = await prisma.user.create({
      data: {
        username: "manager",
        fullName: "مدیر سایت پروژه",
        role: "MANAGER",
        unitId: null,
        passwordHash: hash,
        isActive: true,
        mustChangePassword: true,
      },
    });
    console.log("Created default manager account with mustChangePassword=true");
  } else {
    const stillDefault = await bcrypt.compare("123456", manager.passwordHash);
    if (!manager.isActive || manager.mustChangePassword !== stillDefault && stillDefault) {
      await prisma.user.update({
        where: { id: manager.id },
        data: {
          isActive: true,
          role: "MANAGER",
          mustChangePassword: stillDefault,
        },
      });
    } else if (stillDefault) {
      await prisma.user.update({
        where: { id: manager.id },
        data: { mustChangePassword: true },
      });
    }
    console.log(`Manager account ready (stillDefaultPassword=${stillDefault})`);
  }

  // 3. Backfill MachineMonthlyMeta for 1405-08 without overwriting existing rows
  const machines = await prisma.machine.findMany();
  let backfilled = 0;
  for (const m of machines) {
    if (m.deduction > 0 || (m.monthNote && m.monthNote.trim() !== "") || m.unitRate > 0) {
      const existing = await prisma.machineMonthlyMeta.findUnique({
        where: { machineId_monthKey: { machineId: m.id, monthKey: "1405-08" } },
      });
      if (!existing) {
        await prisma.machineMonthlyMeta.create({
          data: {
            machineId: m.id,
            monthKey: "1405-08",
            unitRate: m.unitRate > 0 ? m.unitRate : null,
            deduction: m.deduction || 0,
            note: m.monthNote || "",
          },
        });
        backfilled++;
      }
    }
  }
  console.log(`Backfilled MachineMonthlyMeta (1405-08): ${backfilled}`);

  // 4. Print verified counts
  const [users, workers, rented, company, units, monthlyMeta] = await Promise.all([
    prisma.user.findMany({ select: { username: true, role: true, isActive: true, mustChangePassword: true } }),
    prisma.worker.count(),
    prisma.machine.count({ where: { ownershipType: "RENTED" } }),
    prisma.machine.count({ where: { ownershipType: "COMPANY" } }),
    prisma.unit.count(),
    prisma.machineMonthlyMeta.count(),
  ]);

  console.log("=== Migration v2 Summary ===");
  console.log({
    workers,
    machines: rented + company,
    rentedMachines: rented,
    companyMachines: company,
    units,
    monthlyMeta,
    users,
  });
}

main()
  .catch((e) => {
    console.error("MIGRATION FAILED:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
