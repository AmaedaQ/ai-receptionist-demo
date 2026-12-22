import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { displayName, readSettings } from "@/lib/settings";
import { isOwnerRequest, ownerAuthConfigured } from "@/lib/auth";
import { clientIp, rateLimited } from "@/lib/rateLimit";
import { DAY_NAMES, formatDay, isDayOpen, nextSlotDate, parseHours } from "@/lib/hours";
import { notifyN8n, readBookings, sendAlertEmail, sendSms, takenSlots, writeBookings, Booking } from "@/lib/store";

// Public booking reference: "BK-" + 6 unambiguous characters (no 0/O/1/I).
function makeReference(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `BK-${out}`;
}

function requireOwner(req: NextRequest): NextResponse | null {
  if (!ownerAuthConfigured()) {
    return NextResponse.json({ error: "Owner login is not configured. Set OWNER_EMAIL and OWNER_PASSWORD_HASH." }, { status: 503 });
  }
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  }
  return null;
}

export async function GET(req: NextRequest) {
  const denied = requireOwner(req);
  if (denied) return denied;
  return NextResponse.json({ bookings: await readBookings() });
}

export async function POST(req: NextRequest) {
  if (rateLimited(`book:${clientIp(req)}`, 10, 60_000)) {
    return NextResponse.json({ error: "Too many booking attempts. Please wait a minute and try again." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const service = typeof body.service === "string" ? body.service : "";
  const slot = typeof body.slot === "string" ? body.slot : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone : "";
  const settings = await readSettings();
  if (!service || !settings.services.some(s => s.name === service))
    return NextResponse.json({ error: "Please select a valid service." }, { status: 400 });
  if (!slot || !settings.availableSlots.includes(slot))
    return NextResponse.json({ error: "Please pick an available slot." }, { status: 400 });
  // A slot on a day the clinic is closed can never be booked — even if
  // it somehow sits in the owner's slot list (the picker hides such days
  // too). If the hours text cannot be parsed, do not guess: allow it.
  const hours = parseHours(settings.hours);
  const slotDay = DAY_NAMES.indexOf(slot.split(" ")[0]);
  if (hours && slotDay >= 0 && !isDayOpen(hours, slotDay))
    return NextResponse.json({ error: `The clinic is closed on ${DAY_NAMES[slotDay]}s, so that time can't be requested. Please pick a day the clinic is open.` }, { status: 400 });
  if (name.length < 2 || name.length > 80)
    return NextResponse.json({ error: "Please enter your full name." }, { status: 400 });
  if (!/^[A-Za-z][A-Za-z .'-]*$/.test(name))
    return NextResponse.json({ error: "Please enter a valid name (letters only)." }, { status: 400 });
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15)
    return NextResponse.json({ error: "Please enter a valid mobile phone number." }, { status: 400 });

  const bookings = await readBookings();
  // Slots are PREFERRED times, not guaranteed appointments — but a time
  // already requested is not offered again, so the office is not flooded
  // with duplicate requests for one slot.
  if (takenSlots(bookings, [slot]).length)
    return NextResponse.json({ error: `Sorry, ${slot} has already been requested. Please choose another preferred time.` }, { status: 409 });

  const at = new Date().toISOString();
  const date = nextSlotDate(slot);
  const clinicName = displayName(settings);
  // No text is promised to the patient: this is a REQUEST, and the clinic
  // calls back to confirm. SMS is only really sent when Twilio is set up.
  const patientSms = `Hi ${name.split(" ")[0]}, your request for ${service} at ${clinicName} on ${slot} was received. The clinic will call you to confirm your time.`;
  const realPatient = await sendSms(phone, patientSms);
  // Owner alert only when the owner has entered a phone number.
  let realOwner = false;
  let ownerSms = "";
  if (settings.phone) {
    ownerSms = `New booking request at ${clinicName}: ${name} requested ${service} for ${slot}. Patient phone: ${phone}.`;
    realOwner = await sendSms(settings.phone, ownerSms);
  }

  const smsLogs: Booking["smsLogs"] = [
    { to: phone, recipient: `Patient: ${name}`, body: patientSms, at, simulated: !realPatient },
  ];
  if (settings.phone) {
    smsLogs.push({ to: settings.phone, recipient: "Owner", body: ownerSms, at, simulated: !realOwner });
  }
  const booking: Booking = {
    id: `bk_${Date.now()}`,
    reference: makeReference(),
    cancelToken: randomUUID(),
    status: "pending", // a request, NOT a confirmed appointment — the office calls back to confirm
    service, slot, date, name, phone, createdAt: at,
    smsLogs,
  };
  bookings.push(booking);
  await writeBookings(bookings);
  notifyN8n("booking.created", booking);
  await sendAlertEmail(
    `New request: ${service}, ${formatDay(date)}`,
    `${name} asked for ${service} on ${formatDay(date)} (${slot}).\nPhone: ${phone}\nReference: ${booking.reference}\n\nOpen your dashboard to confirm or suggest another time.`,
  );
  return NextResponse.json({ booking }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const denied = requireOwner(req);
  if (denied) return denied;
  await writeBookings([]);
  return NextResponse.json({ ok: true, bookings: [] });
}
