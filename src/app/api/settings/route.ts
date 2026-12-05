import { NextRequest, NextResponse } from "next/server";
import { isOwnerRequest, ownerAuthConfigured } from "@/lib/auth";
import { DEFAULT_SETTINGS, readSettings, sanitizeSettings, writeSettings } from "@/lib/settings";

function requireOwner(req: NextRequest): NextResponse | null {
  if (!ownerAuthConfigured()) {
    return NextResponse.json({ error: "Owner login is not configured. Set OWNER_EMAIL and OWNER_PASSWORD_HASH." }, { status: 503 });
  }
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  }
  return null;
}

// Public: the clinic facts the owner has entered (may all be empty).
export async function GET() {
  return NextResponse.json({ settings: await readSettings() });
}

// Owner only: replace clinic details (name, tagline, owner, phone, address,
// hours). Services and slots are managed via their own endpoints.
export async function PUT(req: NextRequest) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const current = await readSettings();
  const next = sanitizeSettings({ ...current, ...body, services: current.services, availableSlots: current.availableSlots });
  await writeSettings(next);
  return NextResponse.json({ settings: next });
}

// Owner only: reset everything to the verified defaults (clinic name,
// phone, address, hours, rating, the four listed services, slots).
// Used by the owner and by tests.
export async function DELETE(req: NextRequest) {
  const denied = requireOwner(req);
  if (denied) return denied;
  await writeSettings({ ...DEFAULT_SETTINGS });
  return NextResponse.json({ settings: { ...DEFAULT_SETTINGS } });
}
