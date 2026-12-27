import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const createSchema = z.object({
  name: z.string().min(1),
  supervisorName: z.string().optional(),
  supervisorWorkerId: z.string().optional(),
  code: z.string().min(1),
  phone: z.string().optional(),
  location: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات واحد نامعتبر است." }, { status: 400 });
  const d = parsed.data;
  let supName = (d.supervisorName || "").trim();
  const supWid = d.supervisorWorkerId?.trim() || null;
  if (supWid) {
    const w = await prisma.worker.findUnique({ where: { id: supWid }, select: { fullName: true } });
    if (w) supName = w.fullName;
  }
  if (!supName) return NextResponse.json({ error: "انتخاب سرپرست واحد الزامی است." }, { status: 400 });
  const maxOrder = await prisma.unit.count();
  try {
    const unit = await prisma.unit.create({
      data: {
        id: `u_${crypto.randomUUID()}`,
        code: d.code.trim().toUpperCase(),
        name: d.name.trim(),
        supervisorName: supName,
        supervisorWorkerId: supWid,
        phone: d.phone?.trim() || "",
        location: d.location?.trim() || "",
        status: "active",
        sortOrder: maxOrder + 1,
      },
    });
    await prisma.auditLog.create({
      data: { type: "settings", actor: user.fullName, detail: `افزودن واحد جدید: ${unit.name} (${unit.supervisorName}).` },
    });
    return NextResponse.json({ ok: true, unit });
  } catch {
    return NextResponse.json({ error: "کد واحد تکراری است." }, { status: 409 });
  }
}
