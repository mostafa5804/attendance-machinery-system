import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ size: string }> }
) {
  const { size } = await context.params;
  const dim = size === "192" ? "192" : "512";

  // Prefer custom uploaded exact-dimension PNG written to disk by /api/settings, fallback to built-in PNG
  const customPath = path.join(process.cwd(), "public", "icons", `custom-${dim}.png`);
  const defaultPath = path.join(process.cwd(), "public", "icons", `icon-${dim}.png`);
  const filePath = fs.existsSync(customPath) ? customPath : defaultPath;

  const buf = fs.readFileSync(filePath);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
