import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getVapidPublicKey } from "@/lib/webpush";

export async function GET() {
  const { user, error } = await requireUser();
  if (error || !user) return error!;
  const publicKey = getVapidPublicKey();
  return NextResponse.json({
    enabled: Boolean(publicKey),
    publicKey,
  });
}
