import { NextResponse } from "next/server";
import { readBookings } from "@/lib/store";

// Public: only the list of taken slot labels (no names, phones or booking
// details). The chat needs it to grey out booked slots; visitors must never
// see patient data.
export async function GET() {
  const bookings = await readBookings();
  return NextResponse.json({ taken: bookings.map(b => b.slot) });
}
