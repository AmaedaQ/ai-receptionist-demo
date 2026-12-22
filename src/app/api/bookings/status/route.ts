// Owner-only: confirm / decline a booking request, optionally proposing
// another time.
//
// The clinic takes callback requests — it does not confirm times itself.
// A request stays "pending" until the owner confirms it here (after
// calling the patient) or declines it. `proposedSlot` is an alternative
// time the owner suggests; the patient sees it in "Find my booking".
import { NextRequest, NextResponse } from "next/server";
import { isOwnerRequest, ownerAuthConfigured } from "@/lib/auth";
import { nextSlotDate } from "@/lib/hours";
import { readBookings, takenSlots, writeBookings } from "@/lib/store";

export async function POST(req: NextRequest) {
  if (!ownerAuthConfigured()) {
    return NextResponse.json({ error: "Owner login is not configured." }, { status: 503 });
  }
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const reference = typeof body.reference === "string" ? body.reference.trim().toUpperCase() : "";
  const status = body.status === "confirmed" || body.status === "declined" || body.status === "pending" ? body.status : null;
  const proposedSlot = typeof body.proposedSlot === "string" ? body.proposedSlot.trim().slice(0, 40) : "";
  if (!reference || !status) {
    return NextResponse.json({ error: "Booking reference and a status are required." }, { status: 400 });
  }
  const bookings = await readBookings();
  const b = bookings.find(x => (x.reference || "").toUpperCase() === reference);
  if (!b) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }
  // The patient agreed to the suggested time, so the booking moves to it.
  if (status === "confirmed" && !proposedSlot && b.proposedSlot) {
    if (takenSlots(bookings.filter(x => x !== b), [b.proposedSlot]).length) {
      return NextResponse.json({ error: `${b.proposedSlot} has been taken since. Suggest another time.` }, { status: 409 });
    }
    b.slot = b.proposedSlot;
    b.date = nextSlotDate(b.slot);
  }
  // Suggesting another time never confirms anything: the patient has not agreed yet.
  b.status = proposedSlot ? "pending" : status;
  if (proposedSlot) b.proposedSlot = proposedSlot;
  else delete b.proposedSlot;
  await writeBookings(bookings);
  return NextResponse.json({ booking: b });
}
