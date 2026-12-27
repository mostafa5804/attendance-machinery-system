import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, requireUser } from "@/lib/auth";

export async function GET() {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const users = await prisma.user.findMany({
    orderBy: [{ role: "asc" }, { username: "asc" }],
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
      unitId: true,
      workerId: true,
      hasHrAccess: true,
      hasPantryAccess: true,
      isActive: true,
      unit: { select: { id: true, code: true, name: true, supervisorName: true, status: true } },
    },
  });
  return NextResponse.json({ users });
}

const createSchema = z.object({
  username: z.string().min(2),
  password: z.string().min(4),
  fullName: z.string().min(1),
  role: z.enum(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER", "ADMIN_HR", "PANTRY"]),
  unitId: z.string().nullable().optional(),
  workerId: z.string().nullable().optional(),
  hasHrAccess: z.boolean().optional(),
  hasPantryAccess: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات کاربر نامعتبر است." }, { status: 400 });
  const d = parsed.data;
  try {
    const created = await prisma.user.create({
      data: {
        username: d.username.trim().toLowerCase(),
        passwordHash: await hashPassword(d.password),
        fullName: d.fullName.trim(),
        role: d.role,
        unitId: d.role === "SUPERVISOR" ? d.unitId || null : null,
        workerId: d.workerId || null,
        hasHrAccess: d.role === "SUPERVISOR" || d.role === "SITE_SUPERVISOR" ? Boolean(d.hasHrAccess) : false,
        hasPantryAccess: d.role === "PANTRY" ? true : Boolean(d.hasPantryAccess),
        isActive: true,
      },
      select: { id: true, username: true, fullName: true, role: true, unitId: true, workerId: true, hasHrAccess: true, hasPantryAccess: true, isActive: true },
    });
    await prisma.auditLog.create({
      data: { type: "settings", actor: user.fullName, detail: `ایجاد حساب کاربری: ${created.username} (${created.role}).` },
    });
    return NextResponse.json({ ok: true, user: created });
  } catch {
    return NextResponse.json({ error: "نام کاربری تکراری است." }, { status: 409 });
  }
}
