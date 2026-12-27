import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function normFa(s: string): string {
  return (s || "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\u200c/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

async function main() {
  const [units, workers] = await Promise.all([
    prisma.unit.findMany(),
    prisma.worker.findMany({ select: { id: true, fullName: true, firstName: true, lastName: true, status: true } }),
  ]);

  let matched = 0;
  for (const u of units) {
    if (u.supervisorWorkerId) continue;
    const target = normFa(u.supervisorName);
    if (!target) continue;
    const found =
      workers.find((w) => normFa(w.fullName) === target) ||
      workers.find((w) => normFa(`${w.lastName} ${w.firstName}`) === target) ||
      workers.find((w) => normFa(w.fullName).includes(target) || target.includes(normFa(w.fullName)));
    if (found) {
      await prisma.unit.update({
        where: { id: u.id },
        data: { supervisorWorkerId: found.id },
      });
      console.log(`Linked Unit "${u.name}" (${u.supervisorName}) -> Worker ${found.id} (${found.fullName})`);
      matched++;
    } else {
      console.log(`Unmatched Unit "${u.name}" supervisorName="${u.supervisorName}" (kept as-is)`);
    }
  }
  console.log(`Done. Linked ${matched} units.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
