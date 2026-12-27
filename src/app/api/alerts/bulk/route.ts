import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const schema = z.object({
  alertIds: z.array(z.string().min(1)).min(1).max(200),
  status: z.enum(["review", "progress", "done"]).default("done"),
  note: z.string().max(300).optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "لیست هشدارها نامعتبر است." }, { status: 400 });
  }

  const { alertIds, status, note } = parsed.data;
  const filteredIds = alertIds.filter((id) => {
    if (user.role === "ADMIN_HR" && (id.startsWith("brk_") || id.startsWith("std_"))) return false;
    return true;
  });

  if (filteredIds.length === 0) {
    return NextResponse.json({ ok: true, count: 0 });
  }

  await prisma.$transaction(
    filteredIds.map((alertId) =>
      prisma.alertFollowUp.upsert({
        where: { alertId },
        update: { status, note: note?.trim() || "خوانده شد", updatedBy: user.fullName },
        create: { alertId, status, note: note?.trim() || "خوانده شد", updatedBy: user.fullName },
      })
    )
  );

  await prisma.auditLog.create({
    data: {
      type: "alert",
      actor: user.fullName,
      detail: `${filteredIds.length} هشدار به‌صورت یکجا خوانده و بسته شد.`,
    },
  });

  return NextResponse.json({ ok: true, count: filteredIds.length });
}
