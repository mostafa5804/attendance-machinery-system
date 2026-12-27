import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const createSchema = z.object({
  name: z.string().min(1),
  unitId: z.string().min(1),
  workerIds: z.array(z.string()).default([]),
  machineIds: z.array(z.string()).default([]),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات اکیپ نامعتبر است." }, { status: 400 });
  const d = parsed.data;
  if (user.role === "SUPERVISOR" && user.unitId !== d.unitId) {
    return NextResponse.json({ error: "فقط می‌توانید برای واحد خود اکیپ تعریف کنید." }, { status: 403 });
  }
  const bundle = await prisma.crewBundle.create({
    data: {
      name: d.name.trim(),
      unitId: d.unitId,
      workerIdsJson: JSON.stringify(d.workerIds),
      machineIdsJson: JSON.stringify(d.machineIds),
    },
  });
  await prisma.auditLog.create({
    data: { type: "transfer", actor: user.fullName, detail: `تعریف اکیپ جدید: ${bundle.name}.` },
  });
  return NextResponse.json({ ok: true, bundle });
}
