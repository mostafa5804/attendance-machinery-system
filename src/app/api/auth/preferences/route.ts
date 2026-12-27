import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const schema = z.object({
  muteReminders: z.boolean(),
});

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "تنظیمات نامعتبر است." }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { muteReminders: parsed.data.muteReminders },
  });

  return NextResponse.json({ ok: true, muteReminders: parsed.data.muteReminders });
}
