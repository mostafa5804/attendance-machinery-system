import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const [workers, machines, units, rented, company] = await Promise.all([
      prisma.worker.count(),
      prisma.machine.count(),
      prisma.unit.count(),
      prisma.machine.count({ where: { ownershipType: "RENTED" } }),
      prisma.machine.count({ where: { ownershipType: "COMPANY" } }),
    ]);
    return NextResponse.json({
      ok: true,
      service: "karkard-site",
      workers,
      machines,
      rentedMachines: rented,
      companyMachines: company,
      units,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Health check error:", err);
    return NextResponse.json({ ok: false, error: "DB error" }, { status: 500 });
  }
}
