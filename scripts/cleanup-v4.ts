import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const sampleBundleNames = ["اکیپ اجرایی و خط ۱", "اکیپ نقشه‌برداری ۱"];
  const deleted = await prisma.crewBundle.deleteMany({
    where: { name: { in: sampleBundleNames } },
  });
  console.log(`v4 cleanup: removed ${deleted.count} sample crew bundles.`);
}

main()
  .catch((e) => {
    console.error("cleanup-v4 error:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
