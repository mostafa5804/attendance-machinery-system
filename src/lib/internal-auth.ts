import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export function verifyInternalKey(req: NextRequest): NextResponse | null {
  const expected = process.env.INTERNAL_SYNC_KEY?.trim();
  if (!expected) {
    return NextResponse.json(
      { error: "کلید همگام‌سازی داخلی در سرور پیکربندی نشده است." },
      { status: 503 }
    );
  }
  const provided = (req.headers.get("x-internal-key") || "").trim();
  if (!provided) {
    return NextResponse.json({ error: "دسترسی غیرمجاز (کلید داخلی ارسال نشده)." }, { status: 401 });
  }
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "کلید داخلی نامعتبر است." }, { status: 401 });
  }
  return null;
}
