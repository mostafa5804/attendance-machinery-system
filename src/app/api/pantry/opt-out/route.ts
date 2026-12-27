import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasPantryPrivileges, requireUser } from "@/lib/auth";
import { g2j, monthKeyFrom } from "@/lib/jalali";

const schema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  personKey: z.string().min(2).max(160),
  section: z.enum(["personnel", "rented"]),
  displayName: z.string().max(120).optional(),
  included: z.boolean(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  if (!hasPantryPrivileges(user)) {
    return NextResponse.json({ error: "فقط آبدارخانه و مدیر مجاز به تغییر تیک ناهار هستند." }, { status: 403 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "اطلاعات ارسالی نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  const isFullAccess = user.role === "MANAGER" || user.role === "SITE_SUPERVISOR";
  const summary = await prisma.pantryDaySummary.findUnique({ where: { dateKey: d.dateKey } });
  if (summary?.status === "finalized" && !isFullAccess) {
    return NextResponse.json({ error: "آمار این روز نهایی شده است." }, { status: 423 });
  }

  const [gy, gm, gd] = d.dateKey.split("-").map(Number);
  const [jy, jm] = g2j(gy, gm, gd);
  const monthKey = monthKeyFrom(jy, jm);

  await prisma.pantryLunchOptOut.upsert({
    where: { dateKey_personKey: { dateKey: d.dateKey, personKey: d.personKey } },
    update: {
      optedOut: !d.included,
      displayName: d.displayName || "",
      updatedBy: user.fullName,
    },
    create: {
      dateKey: d.dateKey,
      monthKey,
      personKey: d.personKey,
      section: d.section,
      displayName: d.displayName || "",
      optedOut: !d.included,
      updatedBy: user.fullName,
    },
  });

  return NextResponse.json({ ok: true, included: d.included });
}
