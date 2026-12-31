import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import {
  computeNextCodeForPrefix,
  resolveMachinePrefixFromConfig,
  resolveWorkerPrefixFromConfig,
} from "@/lib/domain";

export async function GET(req: NextRequest) {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR", "ADMIN_HR", "SUPERVISOR"]);
  if (error || !user) return error!;

  const settings = await prisma.systemSetting.findUnique({
    where: { id: "default" },
    select: { workerCategoriesJson: true, machineCategoriesJson: true },
  });

  const kind = req.nextUrl.searchParams.get("kind");
  if (kind === "worker") {
    const empType = req.nextUrl.searchParams.get("empType") || "پرسنل";
    const prefix = resolveWorkerPrefixFromConfig(empType, settings?.workerCategoriesJson);
    const workers = await prisma.worker.findMany({ select: { code: true } });
    const nextCode = computeNextCodeForPrefix(
      workers.map((w) => w.code),
      prefix
    );
    return NextResponse.json({ prefix, nextCode });
  }

  if (kind === "machine") {
    const category = req.nextUrl.searchParams.get("category") === "HEAVY" ? "HEAVY" : "LIGHT";
    const ownershipType = req.nextUrl.searchParams.get("ownershipType") === "COMPANY" ? "COMPANY" : "RENTED";
    const prefix = resolveMachinePrefixFromConfig(category, ownershipType, settings?.machineCategoriesJson);
    const machines = await prisma.machine.findMany({ select: { code: true } });
    const nextCode = computeNextCodeForPrefix(
      machines.map((m) => m.code),
      prefix
    );
    return NextResponse.json({ prefix, nextCode });
  }

  return NextResponse.json({ error: "نوع کد نامعتبر است." }, { status: 400 });
}
