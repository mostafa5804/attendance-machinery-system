import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";

export const COOKIE_NAME = "karkard_session";

function getJwtSecretKey(): Uint8Array {
  const raw = process.env.JWT_SECRET;
  if (!raw && process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET environment variable must be set in production.");
  }
  return new TextEncoder().encode(raw || "attendance-dev-only-secret-change-me");
}

export type UserRole = "SUPERVISOR" | "SITE_SUPERVISOR" | "MANAGER" | "ADMIN_HR" | "PANTRY";

export interface SessionPayload {
  userId: string;
  role: UserRole;
  unitId: string | null;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signSessionToken(
  payload: SessionPayload,
  rememberMe = true
): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(rememberMe ? "30d" : "24h")
    .sign(getJwtSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey());
    if (
      typeof payload.userId === "string" &&
      (payload.role === "SUPERVISOR" ||
        payload.role === "SITE_SUPERVISOR" ||
        payload.role === "MANAGER" ||
        payload.role === "ADMIN_HR" ||
        payload.role === "PANTRY")
    ) {
      return {
        userId: payload.userId,
        role: payload.role,
        unitId: typeof payload.unitId === "string" ? payload.unitId : null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
      unitId: true,
      workerId: true,
      hasHrAccess: true,
      hasPantryAccess: true,
      muteReminders: true,
      isActive: true,
      mustChangePassword: true,
      unit: {
        select: { id: true, code: true, name: true, supervisorName: true, status: true },
      },
    },
  });

  if (!user || !user.isActive) return null;
  return user as {
    id: string;
    username: string;
    fullName: string;
    role: UserRole;
    unitId: string | null;
    workerId: string | null;
    hasHrAccess: boolean;
    hasPantryAccess: boolean;
    muteReminders: boolean;
    isActive: boolean;
    mustChangePassword: boolean;
    unit: { id: string; code: string; name: string; supervisorName: string; status: string } | null;
  };
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export function hasHrPrivileges(user: { role: UserRole; hasHrAccess?: boolean | null }): boolean {
  return (
    user.role === "MANAGER" ||
    user.role === "SITE_SUPERVISOR" ||
    user.role === "ADMIN_HR" ||
    (user.role === "SUPERVISOR" && Boolean(user.hasHrAccess))
  );
}

export function hasPantryPrivileges(user: { role: UserRole; hasPantryAccess?: boolean | null }): boolean {
  return (
    user.role === "MANAGER" ||
    user.role === "SITE_SUPERVISOR" ||
    user.role === "PANTRY" ||
    Boolean(user.hasPantryAccess)
  );
}

export async function setSessionCookie(
  token: string,
  opts: { rememberMe?: boolean; isHttps?: boolean } = {}
) {
  const cookieStore = await cookies();
  const remember = opts.rememberMe !== false;
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: Boolean(opts.isHttps),
    path: "/",
    ...(remember ? { maxAge: 60 * 60 * 24 * 30 } : {}),
  });
}

export async function clearSessionCookie(isHttps = false) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: Boolean(isHttps || process.env.NODE_ENV === "production"),
    path: "/",
    maxAge: 0,
  });
}

export async function requireUser(allowedRoles?: UserRole[]) {
  const user = await getCurrentUser();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json({ error: "لطفاً ابتدا وارد سامانه شوید." }, { status: 401 }),
    };
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      user: null,
      error: NextResponse.json(
        { error: "شما دسترسی انجام این عملیات را ندارید." },
        { status: 403 }
      ),
    };
  }
  return { user, error: null };
}
