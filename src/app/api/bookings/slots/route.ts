import { NextResponse } from "next/server";
import { readSettings } from "@/lib/settings";
import { readBookings, takenSlots } from "@/lib/store";

export const dynamic = "force-dynamic";

// Public: only the slot labels already taken on their next date. No names, phones or
// booking details, because visitors must never see patient data.
export async function GET() {
  const [bookings, settings] = await Promise.all([readBookings(), readSettings()]);
  return NextResponse.json({ taken: takenSlots(bookings, settings.availableSlots) });
}
