import { NextRequest, NextResponse } from "next/server";
import { clientConfig } from "@/config/clientConfig";
import { isOwnerRequest, ownerAuthConfigured } from "@/lib/auth";
import { clientIp, rateLimited } from "@/lib/rateLimit";
import { notifyN8n, readBookings, sendSms, writeBookings, Booking } from "@/lib/store";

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
  if (!service || !clientConfig.services.some(s => s.name === service))
    return NextResponse.json({ error: "Please select a valid service." }, { status: 400 });
  if (!slot || !clientConfig.availableSlots.includes(slot))
    return NextResponse.json({ error: "Please pick an available slot." }, { status: 400 });
  if (name.length < 2 || name.length > 80)
    return NextResponse.json({ error: "Please enter your full name." }, { status: 400 });
  if (!/^[A-Za-z][A-Za-z .'-]*$/.test(name))
    return NextResponse.json({ error: "Please enter a valid name (letters only)." }, { status: 400 });
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15)
    return NextResponse.json({ error: "Please enter a valid mobile phone number." }, { status: 400 });

  const bookings = await readBookings();
  if (bookings.some(b => b.slot === slot))
    return NextResponse.json({ error: `Sorry, ${slot} is already booked. Please choose another slot.` }, { status: 409 });

  const at = new Date().toISOString();
  const patientSms = `Hi ${name.split(" ")[0]}, your ${service} at ${clientConfig.businessName} is confirmed for ${slot}. Reply YES to confirm or call ${clientConfig.phone}.`;
  const ownerSms = `New booking at ${clientConfig.businessName}: ${name} booked ${service} for ${slot}. Patient phone: ${phone}.`;
  const realPatient = await sendSms(phone, patientSms);
  const realOwner = await sendSms(clientConfig.phone, ownerSms);

  const booking: Booking = {
    id: `bk_${Date.now()}`,
    service, slot, name, phone, createdAt: at,
    smsLogs: [
      { to: phone, recipient: `Patient: ${name}`, body: patientSms, at, simulated: !realPatient },
      { to: clientConfig.phone, recipient: `Owner: ${clientConfig.ownerName}`, body: ownerSms, at, simulated: !realOwner },
    ],
  };
  bookings.push(booking);
  await writeBookings(bookings);
  notifyN8n("booking.created", booking);
  return NextResponse.json({ booking }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const denied = requireOwner(req);
  if (denied) return denied;
  await writeBookings([]);
  return NextResponse.json({ ok: true, bookings: [] });
}
