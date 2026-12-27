import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const createSchema = z.object({
  kind: z.enum(["worker", "machine", "bundle"]),
  itemIds: z.array(z.string().min(1)).min(1),
  fromUnitId: z.string().min(1),
  toUnitId: z.string().min(1),
  mode: z.enum(["temp", "perm"]).default("temp"),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  reason: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER"]);
  if (error || !user) return error!;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "درخواست جابه‌جایی نامعتبر است." }, { status: 400 });
  const d = parsed.data;
  if (d.fromUnitId === d.toUnitId) {
    return NextResponse.json({ error: "واحد مبدا و مقصد نباید یکی باشند." }, { status: 400 });
  }
  if (user.role === "SUPERVISOR" && user.unitId !== d.fromUnitId && user.unitId !== d.toUnitId) {
    return NextResponse.json(
      { error: "سرپرست فقط مجاز به ثبت جابه‌جایی مرتبط با واحد خود است." },
      { status: 403 }
    );
  }

  const tr = await prisma.transferRequest.create({
    data: {
      kind: d.kind,
      itemIdsJson: JSON.stringify(d.itemIds),
      fromUnitId: d.fromUnitId,
      toUnitId: d.toUnitId,
      mode: d.mode,
      startDate: d.startDate || "",
      endDate: d.endDate || "",
      reason: d.reason?.trim() || "",
      status: "pending_counterpart",
      requestedBy: user.fullName,
      requestedByUnitId: user.unitId || "",
    },
  });

  await prisma.auditLog.create({
    data: {
      type: "transfer",
      actor: user.fullName,
      detail: `ثبت درخواست جابه‌جایی ${d.kind === "machine" ? "ماشین‌آلات" : d.kind === "bundle" ? "اکیپ" : "نیروی انسانی"} (${d.itemIds.length} مورد).`,
    },
  });
  return NextResponse.json({ ok: true, transfer: tr });
}
