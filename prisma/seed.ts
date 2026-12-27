import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const units = [
    { id: "unit-eng", code: "ENG", name: "واحد فنی و مهندسی", supervisorName: "سرپرست نمونه ۱", sortOrder: 1 },
    { id: "unit-ops", code: "OPS", name: "واحد اجرایی و عملیات", supervisorName: "سرپرست نمونه ۲", sortOrder: 2 },
    { id: "unit-mec", code: "MEC", name: "واحد ماشین‌آلات", supervisorName: "سرپرست نمونه ۳", sortOrder: 3 },
  ];

  for (const u of units) {
    await prisma.unit.upsert({
      where: { code: u.code },
      update: { name: u.name, supervisorName: u.supervisorName },
      create: u,
    });
  }

  const defaultPass = await bcrypt.hash("ChangeMe123!", 10);

  await prisma.user.upsert({
    where: { username: "admin" },
    update: {},
    create: {
      username: "admin",
      passwordHash: defaultPass,
      fullName: "مدیر سیستم",
      role: "MANAGER",
      hasHrAccess: true,
      hasPantryAccess: true,
      isActive: true,
    },
  });

  await prisma.user.upsert({
    where: { username: "sup1" },
    update: {},
    create: {
      username: "sup1",
      passwordHash: defaultPass,
      fullName: "سرپرست نمونه ۱",
      role: "SUPERVISOR",
      unitId: "unit-eng",
      isActive: true,
    },
  });

  const sampleWorkers = [
    { id: "w-101", code: "1001", firstName: "علی", lastName: "نمونه", fullName: "علی نمونه", role: "کارشناس فنی", empType: "پرسنل", unitId: "unit-eng" },
    { id: "w-102", code: "1002", firstName: "رضا", lastName: "آزمایشی", fullName: "رضا آزمایشی", role: "تکنسین اجرا", empType: "پرسنل", unitId: "unit-ops" },
  ];
  for (const w of sampleWorkers) {
    await prisma.worker.upsert({
      where: { code: w.code },
      update: {},
      create: w,
    });
  }

  const sampleMachines = [
    { id: "m-201", code: "L-01", type: "خودرو سواری / وانت", ownershipType: "RENTED", category: "LIGHT", ownerName: "مالک نمونه ۱", operatorName: "راننده نمونه ۱", unitId: "unit-eng" },
    { id: "m-202", code: "H-01", type: "بیل مکانیکی", ownershipType: "COMPANY", category: "HEAVY", ownerName: "شرکت نمونه", operatorName: "اپراتور نمونه ۱", unitId: "unit-mec" },
  ];
  for (const m of sampleMachines) {
    await prisma.machine.upsert({
      where: { code: m.code },
      update: {},
      create: m,
    });
  }

  console.log("Seed completed. Default login -> username: admin | password: ChangeMe123!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
