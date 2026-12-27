import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { setSessionCookie, signSessionToken, verifyPassword, type UserRole } from "@/lib/auth";
import { checkLoginRateLimit, clearLoginFailure, recordLoginFailure } from "@/lib/rate-limit";

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "نام کاربری و رمز عبور الزامی است." }, { status: 400 });
    }
    const { username, password, rememberMe } = parsed.data;
    const uname = username.trim().toLowerCase();
    const ip =
      req.headers.get("x-real-ip")?.trim() ||
      req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
      "local";
    const rlKey = `${ip}::${uname}`;

    const rl = checkLoginRateLimit(rlKey);
    if (rl.blocked) {
      const mins = Math.max(1, Math.ceil(rl.retryAfterSec / 60));
      return NextResponse.json(
        { error: `تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً ${mins} دقیقه دیگر تلاش کنید.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username: uname },
      include: { unit: { select: { id: true, code: true, name: true, supervisorName: true, status: true } } },
    });
    if (!user || !user.isActive) {
      const fail = recordLoginFailure(rlKey);
      if (fail.blocked) {
        await prisma.auditLog.create({
          data: { type: "auth", actor: uname, detail: `محدودیت موقت ورود به دلیل تلاش‌های ناموفق از ${ip}.` },
        });
      }
      return NextResponse.json({ error: "نام کاربری یا رمز عبور اشتباه است." }, { status: 401 });
    }
    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      const fail = recordLoginFailure(rlKey);
      if (fail.blocked) {
        await prisma.auditLog.create({
          data: { type: "auth", actor: uname, detail: `محدودیت موقت ورود به دلیل رمز اشتباه مکرر از ${ip}.` },
        });
      }
      return NextResponse.json({ error: "نام کاربری یا رمز عبور اشتباه است." }, { status: 401 });
    }

    clearLoginFailure(rlKey);

    const token = await signSessionToken(
      { userId: user.id, role: user.role as UserRole, unitId: user.unitId },
      rememberMe !== false
    );
    const isHttps =
      process.env.USE_HTTPS === "true" ||
      req.headers.get("x-forwarded-proto") === "https";
    await setSessionCookie(token, { rememberMe: rememberMe !== false, isHttps });

    const mustChange = Boolean(user.mustChangePassword || (user.username === "manager" && password === "123456"));
    await prisma.auditLog.create({
      data: { type: "auth", actor: user.fullName, detail: `ورود موفق به سامانه (${user.username} — IP: ${ip}).` },
    });

    return NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        unitId: user.unitId,
        hasHrAccess: Boolean(user.hasHrAccess),
        hasPantryAccess: Boolean(user.hasPantryAccess),
        isActive: user.isActive,
        mustChangePassword: mustChange,
        unit: user.unit,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "خطای داخلی سرور" }, { status: 500 });
  }
}
