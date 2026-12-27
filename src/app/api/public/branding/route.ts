import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await prisma.systemSetting.findUnique({
    where: { id: "default" },
    select: { companyName: true, projectName: true, logoDataUrl: true },
  });
  return NextResponse.json(
    {
      companyName: s?.companyName || "شرکت نمونه",
      projectName: s?.projectName || "پروژه خط انتقال گاز ۵۶ اینچ کارگاه نمونه - تبریز",
      logoDataUrl: s?.logoDataUrl || "",
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
