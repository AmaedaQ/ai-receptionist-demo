// Cancel a booking with its reference + secret cancel token.
//
// The token is given to the patient at booking time (and stored on their
// own device). A reference alone cannot cancel — the token must match.
// The owner can also cancel from the dashboard (owner session required).
import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimited } from "@/lib/rateLimit";
import { readBookings, writeBookings } from "@/lib/store";

export async function POST(req: NextRequest) {
  if (rateLimited(`cancel:${clientIp(req)}`, 10, 60_000)) {
    return NextResponse.json({ error: "Too many attempts. Please wait a minute and try again." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const reference = typeof body.reference === "string" ? body.reference.trim().toUpperCase() : "";
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!reference || !token) {
    return NextResponse.json({ error: "Booking reference and cancel token are required." }, { status: 400 });
  }
  const bookings = await readBookings();
  const idx = bookings.findIndex(b => (b.reference || "").toUpperCase() === reference);
  if (idx === -1) {
    return NextResponse.json({ error: "We couldn't find a booking with that reference." }, { status: 404 });
  }
  if (bookings[idx].cancelToken !== token) {
    return NextResponse.json({ error: "That cancel token doesn't match this booking." }, { status: 403 });
  }
  bookings.splice(idx, 1);
  await writeBookings(bookings);
  return NextResponse.json({ ok: true });
}
