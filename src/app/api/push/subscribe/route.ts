import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const subSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(6).max(500),
  }),
});

export async function GET() {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  const count = await prisma.pushSubscription.count({ where: { userId: user.id } });
  return NextResponse.json({ subscribed: count > 0, deviceCount: count });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;

  const parsed = subSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "اطلاعات اشتراک اعلان نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  const ua = req.headers.get("user-agent")?.slice(0, 250) || "";

  await prisma.pushSubscription.upsert({
    where: { endpoint: d.endpoint },
    update: {
      userId: user.id,
      p256dh: d.keys.p256dh,
      auth: d.keys.auth,
      userAgent: ua,
    },
    create: {
      userId: user.id,
      endpoint: d.endpoint,
      p256dh: d.keys.p256dh,
      auth: d.keys.auth,
      userAgent: ua,
    },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;

  const body = await req.json().catch(() => ({}));
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  if (endpoint) {
    await prisma.pushSubscription.deleteMany({ where: { userId: user.id, endpoint } });
  } else {
    await prisma.pushSubscription.deleteMany({ where: { userId: user.id } });
  }
  return NextResponse.json({ ok: true });
}
