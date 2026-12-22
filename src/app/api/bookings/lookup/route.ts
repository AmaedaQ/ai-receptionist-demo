// Public booking lookup by reference ID.
//
// A patient who booked keeps their reference (e.g. "BK-K7Q2X9") and can
// check their booking after a reload. The response reveals ONLY the
// service, slot, status and date — NEVER the patient's name or phone.
// A reference alone cannot cancel or change anything (cancelling needs the
// secret cancel token given at booking time).
import { NextRequest, NextResponse } from "next/server";
import { bookingDate, readBookings } from "@/lib/store";

export async function GET(req: NextRequest) {
  const reference = (req.nextUrl.searchParams.get("reference") || "").trim().toUpperCase();
  if (!reference || !/^(BK|ASM)-[A-Z0-9]{6}$/.test(reference)) {
    return NextResponse.json({ error: "Enter your booking reference, e.g. BK-K7Q2X9." }, { status: 400 });
  }
  const bookings = await readBookings();
  const b = bookings.find(x => (x.reference || "").toUpperCase() === reference);
  if (!b) {
    return NextResponse.json({ error: "We couldn't find a booking with that reference. Check the reference and try again." }, { status: 404 });
  }
  return NextResponse.json({
    booking: {
      reference: b.reference,
      service: b.service,
      slot: b.slot,
      date: bookingDate(b),
      status: b.status || "pending",
      proposedSlot: b.proposedSlot || null,
      createdAt: b.createdAt,
    },
  });
}
