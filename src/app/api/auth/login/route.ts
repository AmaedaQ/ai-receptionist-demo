import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, OWNER_COOKIE, ownerAuthConfigured, verifyOwnerPassword } from "@/lib/auth";
import { clientIp, rateLimited } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  if (!ownerAuthConfigured()) {
    return NextResponse.json({ error: "Owner login is not configured. Set OWNER_EMAIL and OWNER_PASSWORD_HASH." }, { status: 503 });
  }
  // 30/min: generous enough for the E2E suite (which signs in several times
  // in under a minute) while still slowing credential-stuffing bots.
  if (rateLimited(`login:${clientIp(req)}`, 30, 60_000)) {
    return NextResponse.json({ error: "Too many login attempts. Try again in a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  if (email !== (process.env.OWNER_EMAIL as string).toLowerCase() || !verifyOwnerPassword(password)) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true, email });
  res.cookies.set(OWNER_COOKIE, createSessionToken(email), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 12 * 60 * 60,
  });
  return res;
}
