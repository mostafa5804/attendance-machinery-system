import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="#0F2942"/><path d="M8 28h10l4-10 6 16 5-12 3 6h4" stroke="#F59E0B" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/><rect x="8" y="11" width="32" height="3.5" rx="1.75" fill="#E2E8F0"/><rect x="8" y="34" width="32" height="3.5" rx="1.75" fill="#64748B"/></svg>`;

const ALLOWED_FAVICON_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

export async function GET() {
  try {
    const s = await prisma.systemSetting.findUnique({
      where: { id: "default" },
      select: { appIconDataUrl: true, logoDataUrl: true },
    });
    const url = s?.appIconDataUrl || s?.logoDataUrl || "";
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(url);
    if (match && ALLOWED_FAVICON_MIMES.has(match[1].toLowerCase())) {
      const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
      const buf = Buffer.from(match[2], "base64");
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": mime,
          "Cache-Control": "no-cache, max-age=0",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        },
      });
    }
  } catch {
    // fallback to default SVG
  }
  return new NextResponse(FALLBACK_SVG, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "no-cache, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
