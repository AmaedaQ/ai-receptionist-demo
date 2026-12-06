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

// Owner only: add a service. Only the name is required; duration, price,
// category and blurb are optional and shown only when the owner sets them.
// Nothing here invents a price, duration or rating.
export async function POST(req: NextRequest) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 120) {
    return NextResponse.json({ error: "A service name is required." }, { status: 400 });
  }
  const settings = await readSettings();
  if (settings.services.some(s => s.name.toLowerCase() === name.toLowerCase())) {
    return NextResponse.json({ error: "A service with that name already exists." }, { status: 400 });
  }
  const service = {
    id: `svc_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`,
    name,
    category: typeof body.category === "string" ? body.category.trim().slice(0, 60) || "General" : "General",
    duration: typeof body.duration === "string" ? body.duration.trim().slice(0, 40) : "",
    price: typeof body.price === "string" ? body.price.trim().slice(0, 60) : "",
    blurb: typeof body.blurb === "string" ? body.blurb.trim().slice(0, 200) : "",
  };
  settings.services.push(service);
  await writeSettings(settings);
  return NextResponse.json({ service }, { status: 201 });
}

// Owner only: delete a service by id.
export async function DELETE(req: NextRequest) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const id = req.nextUrl.searchParams.get("id") || "";
  const settings = await readSettings();
  const before = settings.services.length;
  settings.services = settings.services.filter(s => s.id !== id);
  if (settings.services.length === before) {
    return NextResponse.json({ error: "Service not found." }, { status: 404 });
  }
  await writeSettings(settings);
  return NextResponse.json({ ok: true });
}
