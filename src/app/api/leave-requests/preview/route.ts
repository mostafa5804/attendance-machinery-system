import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { calculateLeaveDetails, type LeaveTypeCode } from "@/lib/leave-fm06";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser(["SUPERVISOR", "SITE_SUPERVISOR", "MANAGER", "ADMIN_HR"]);
  if (error || !user) return error!;

  const sp = req.nextUrl.searchParams;
  const workerId = (sp.get("workerId") || "").trim();
  const fromDate = (sp.get("fromDate") || "").trim();
  const days = Number(sp.get("days") || "0");
  const travelDays = Math.max(0, Math.min(15, Math.round(Number(sp.get("travelDays") || "0") || 0)));
  const leaveType = ((sp.get("leaveType") || "ENTITLEMENT").trim() as LeaveTypeCode) || "ENTITLEMENT";
  const excludeId = (sp.get("excludeId") || "").trim() || undefined;

  if (!workerId || !fromDate || !Number.isFinite(days) || days < 1) {
    return NextResponse.json({ error: "شناسه نیرو، تاریخ شروع و تعداد روز الزامی است." }, { status: 400 });
  }

  const worker = await prisma.worker.findUnique({
    where: { id: workerId },
    select: { id: true, unitId: true },
  });
  if (!worker) {
    return NextResponse.json({ error: "پرسنل یافت نشد." }, { status: 404 });
  }
  if (user.role === "SUPERVISOR" && worker.unitId !== user.unitId) {
    return NextResponse.json({ error: "دسترسی فقط به پرسنل واحد خودتان مجاز است." }, { status: 403 });
  }

  try {
    const calc = await calculateLeaveDetails(prisma, {
      workerId,
      fromDate,
      days,
      travelDays,
      leaveType,
      excludeLeaveRequestId: excludeId,
    });
    return NextResponse.json({ preview: calc });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "خطا در محاسبه بازه مرخصی" },
      { status: 400 }
    );
  }
}
