import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const schema = z.object({
  machineIds: z.array(z.string().min(1)).min(1),
  targetUnitId: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "لیست ماشین‌آلات یا واحد مقصد نامعتبر است." }, { status: 400 });
  }
  const { machineIds, targetUnitId } = parsed.data;

  const dest = await prisma.unit.findUnique({ where: { id: targetUnitId } });
  if (!dest) {
    return NextResponse.json({ error: "واحد مقصد یافت نشد." }, { status: 404 });
  }

  let movedCount = 0;
  await prisma.$transaction(async (tx) => {
    const res = await tx.machine.updateMany({
      where: { id: { in: machineIds }, unitId: { not: targetUnitId } },
      data: { unitId: targetUnitId },
    });
    movedCount = res.count;
    await tx.auditLog.create({
      data: {
        type: "reassign",
        actor: user.fullName,
        detail: `انتقال گروهی ${movedCount} دستگاه به واحد «${dest.name}».`,
      },
    });
  });

  return NextResponse.json({ ok: true, count: movedCount });
}
