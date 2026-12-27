import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const { id } = await context.params;

  const existing = await prisma.importMismatchReport.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "مورد مغایرت یافت نشد." }, { status: 404 });

  await prisma.importMismatchReport.delete({ where: { id } });
  await prisma.auditLog.create({
    data: {
      type: "import",
      actor: user.fullName,
      detail: `برطرف شدن مغایرت املایی: ${existing.sourceName} (${existing.sourceFile}).`,
    },
  });
  return NextResponse.json({ ok: true });
}
