// Owner auth for the receptionist dashboard.
// Credentials come ONLY from env vars — never from code or the repo:
//   OWNER_EMAIL            e.g. owner@allsmilesdentistry.com
//   OWNER_PASSWORD_HASH    scrypt hash, format: scrypt$<saltHex>$<hashHex>
//                          generate with: node scripts/hash-password.mjs
//   OWNER_SESSION_SECRET   long random string used to sign session cookies
// If OWNER_EMAIL / OWNER_PASSWORD_HASH are not set, owner login is disabled
// and every protected route returns 503 (never silently open).
import { createHmac, scryptSync, timingSafeEqual } from "crypto";
import type { NextRequest } from "next/server";

export const OWNER_COOKIE = "owner_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export function ownerAuthConfigured(): boolean {
  return Boolean(process.env.OWNER_EMAIL && process.env.OWNER_PASSWORD_HASH);
}

function parseHash(stored: string): { salt: string; hash: Buffer } | null {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return null;
  if (!/^[0-9a-f]{32}$/.test(parts[1]) || !/^[0-9a-f]{128}$/.test(parts[2])) return null;
  try {
    return { salt: parts[1], hash: Buffer.from(parts[2], "hex") };
  } catch {
    return null;
  }
}

export function verifyOwnerPassword(password: string): boolean {
  if (!ownerAuthConfigured()) return false;
  const parsed = parseHash(process.env.OWNER_PASSWORD_HASH as string);
  if (!parsed) return false;
  // NOTE: the salt is passed as its hex string, matching how
  // scripts/hash-password.mjs generates the hash (scryptSync treats a string
  // salt as UTF-8). Do NOT Buffer.from(salt, "hex") here — that changes the
  // salt bytes and breaks verification.
  const attempt = scryptSync(password, parsed.salt, 64);
  if (attempt.length !== parsed.hash.length) return false;
  return timingSafeEqual(attempt, parsed.hash);
}

function sessionSecret(): string {
  // Fall back to the password hash so a missing secret never leaves sessions unsigned.
  return process.env.OWNER_SESSION_SECRET || process.env.OWNER_PASSWORD_HASH || "unconfigured-owner-auth";
}

export function createSessionToken(email: string): string {
  const payload = Buffer.from(JSON.stringify({ email, exp: Date.now() + SESSION_TTL_MS })).toString("base64url");
  const sig = createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as { email: string; exp: number };
    if (!data.email || typeof data.exp !== "number" || data.exp < Date.now()) return null;
    if (process.env.OWNER_EMAIL && data.email !== process.env.OWNER_EMAIL) return null;
    return data.email;
  } catch {
    return null;
  }
}

export function getOwnerEmail(req: NextRequest): string | null {
  return verifySessionToken(req.cookies.get(OWNER_COOKIE)?.value);
}

export function isOwnerRequest(req: NextRequest): boolean {
  return getOwnerEmail(req) !== null;
}
