import { NextRequest, NextResponse } from "next/server";
import { isOwnerRequest, ownerAuthConfigured } from "@/lib/auth";
import { readSettings, writeSettings } from "@/lib/settings";

function requireOwner(req: NextRequest): NextResponse | null {
  if (!ownerAuthConfigured()) {
    return NextResponse.json({ error: "Owner login is not configured. Set OWNER_EMAIL and OWNER_PASSWORD_HASH." }, { status: 503 });
  }
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  }
  return null;
}

const SLOT_RE = /^[A-Za-z]+ \d{1,2}:\d{2} (AM|PM)$/;

// Owner only: add an available slot, e.g. "Monday 9:00 AM".
export async function POST(req: NextRequest) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const slot = typeof body.slot === "string" ? body.slot.trim() : "";
  if (!SLOT_RE.test(slot)) {
    return NextResponse.json({ error: "Slot must look like 'Monday 9:00 AM'." }, { status: 400 });
  }
  const settings = await readSettings();
  if (settings.availableSlots.includes(slot)) {
    return NextResponse.json({ error: "That slot already exists." }, { status: 400 });
  }
  settings.availableSlots.push(slot);
  await writeSettings(settings);
  return NextResponse.json({ slot }, { status: 201 });
}

// Owner only: delete a slot by its label.
export async function DELETE(req: NextRequest) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const slot = req.nextUrl.searchParams.get("slot") || "";
  const settings = await readSettings();
  const before = settings.availableSlots.length;
  settings.availableSlots = settings.availableSlots.filter(s => s !== slot);
  if (settings.availableSlots.length === before) {
    return NextResponse.json({ error: "Slot not found." }, { status: 404 });
  }
  await writeSettings(settings);
  return NextResponse.json({ ok: true });
}
