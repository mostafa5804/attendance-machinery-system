import fs from "fs";
import fsp from "fs/promises";
import os from "os";
import path from "path";
import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

export async function GET() {
  const { user, error } = await requireUser(["MANAGER", "SITE_SUPERVISOR"]);
  if (error || !user) return error!;

  const tmpName = `karkard_snap_${crypto.randomBytes(8).toString("hex")}.db`;
  const tmpPath = path.join(os.tmpdir(), tmpName);
  const safeSqlPath = tmpPath.replace(/\\/g, "/").replace(/'/g, "''");

  try {
    await prisma.$executeRawUnsafe(`VACUUM INTO '${safeSqlPath}'`);
    const stat = await fsp.stat(tmpPath);
    const nodeStream = fs.createReadStream(tmpPath);
    const webStream = new ReadableStream<Uint8Array>({
      start(controller) {
        nodeStream.on("data", (chunk) => {
          controller.enqueue(
            typeof chunk === "string" ? Buffer.from(chunk) : new Uint8Array(chunk)
          );
        });
        nodeStream.on("end", () => {
          controller.close();
          fsp.unlink(tmpPath).catch(() => null);
        });
        nodeStream.on("error", (err) => {
          controller.error(err);
          fsp.unlink(tmpPath).catch(() => null);
        });
      },
      cancel() {
        nodeStream.destroy();
        fsp.unlink(tmpPath).catch(() => null);
      },
    });

    return new NextResponse(webStream, {
      headers: {
        "Content-Type": "application/x-sqlite3",
        "Content-Length": String(stat.size),
        "Content-Disposition": `attachment; filename="karkard_db_${new Date().toISOString().slice(0, 10)}.db"`,
      },
    });
  } catch (err) {
    console.error("SQLite backup error:", err);
    await fsp.unlink(tmpPath).catch(() => null);
    return NextResponse.json({ error: "خطا در تهیه نسخه پشتیبان SQLite." }, { status: 500 });
  }
}
