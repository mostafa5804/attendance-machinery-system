import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;
  const { id } = await context.params;
  const existing = await prisma.crewBundle.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ ok: true });
  if (user.role === "SUPERVISOR" && existing.unitId !== user.unitId) {
    return NextResponse.json({ error: "شما مجاز به حذف اکیپ واحد دیگر نیستید." }, { status: 403 });
  }
  await prisma.crewBundle.delete({ where: { id } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
