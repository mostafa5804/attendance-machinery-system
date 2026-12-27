import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const ALLOWED_MIMES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);

export async function GET() {
  try {
    const s = await prisma.systemSetting.findUnique({
      where: { id: "default" },
      select: { appIconDataUrl: true, logoDataUrl: true },
    });
    const url = s?.appIconDataUrl || s?.logoDataUrl || "";
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(url);
    if (match && ALLOWED_MIMES.has(match[1].toLowerCase())) {
      const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
      const buf = Buffer.from(match[2], "base64");
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": mime,
          "Cache-Control": "no-cache, max-age=0",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
  } catch {
    // fallback to static PNG
  }

  const fallbackPath = path.join(process.cwd(), "public", "icons", "icon-512.png");
  const buf = fs.readFileSync(fallbackPath);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-cache, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
