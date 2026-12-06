import { NextRequest, NextResponse } from "next/server";
import { displayName, readSettings, type ClinicSettings } from "@/lib/settings";
import { clientIp, rateLimited } from "@/lib/rateLimit";
import { dayOpenAnswer, openStatus, parseHours } from "@/lib/hours";

const NAME = "the clinic";
const WEEKDAY_WORDS: [RegExp, number][] = [
  [/sunday/, 0], [/monday/, 1], [/tuesday/, 2], [/wednesday/, 3],
  [/thursday/, 4], [/friday/, 5], [/saturday/, 6],
];

// Honest fallback: only states facts the owner has actually entered. When
// a fact is not set, it says so instead of inventing hours, prices or
// services. Nothing here may claim a service, price or slot that is not in
// the owner's settings.
function fallback(message: string, s: ClinicSettings): string {
  const m = message.toLowerCase();
  const name = displayName(s);
  const hasServices = s.services.length > 0;
  const serviceList = hasServices
    ? s.services.map(x => `${x.name}${x.duration ? ` (${x.duration}` : ""}${x.price ? `, ${x.price}` : ""}${x.duration ? ")" : ""}`).join("; ")
    : "";

  if (m.includes("hour") || m.includes("open") || m.includes("close") || m.includes("when")) {
    // A specific day was asked about ("Do you take walk-ins on Sunday?"):
    // answer that day honestly from the clinic's hours, never a generic line.
    for (const [re, day] of WEEKDAY_WORDS) {
      if (re.test(m)) {
        const answer = dayOpenAnswer(s.hours, day);
        if (answer) {
          const status = openStatus(s.hours);
          return `${answer}${status ? ` Right now: ${status.label}.` : ""} Tap "Book an appointment" to pick a time.`;
        }
        break;
      }
    }
    // "Are you open now?" — answer from the real clock + real hours.
    if (m.includes("now") || m.includes("today")) {
      const status = openStatus(s.hours);
      if (status) return `${status.label}. ${s.hours ? `Our hours are ${s.hours}.` : ""} Tap "Book an appointment" to pick a time.`;
    }
    return s.hours
      ? `Our hours are ${s.hours}. I can book you in any time — would you like to book an appointment?`
      : `The clinic hasn't shared its opening hours yet. I can still book you an appointment — tap "Book an appointment" to pick a service and time.`;
  }
  if (m.includes("walk-in") || m.includes("walk in") || m.includes("walkin")) {
    for (const [re, day] of WEEKDAY_WORDS) {
      if (re.test(m)) {
        const answer = dayOpenAnswer(s.hours, day);
        if (answer) return `${answer} We book by appointment here — tap "Book an appointment" and pick a preferred time, and the clinic will call you to confirm it.`;
        break;
      }
    }
    const status = openStatus(s.hours);
    return status
      ? `${status.label}. We book by appointment here — tap "Book an appointment" and pick a preferred time, and the clinic will call you to confirm it.`
      : `We book by appointment here — tap "Book an appointment" and pick a preferred time, and the clinic will call you to confirm it.`;
  }
  if (m.includes("service") || m.includes("offer") || m.includes("treatment") || m.includes("price") || m.includes("cost") || m.includes("clean") || m.includes("exam")) {
    return hasServices
      ? `Our services: ${serviceList}. Tap "Book an appointment" to get started.`
      : `No services have been added yet. The clinic owner can add services from the Owner Dashboard, and then I can book you in.`;
  }
  if (m.includes("emergency") || m.includes("pain") || m.includes("hurt") || m.includes("toothache")) {
    return s.phone
      ? `I'm sorry you're in pain. Please call ${name} on ${s.phone} for urgent help — and I can send a booking request for the earliest available time here.`
      : `I'm sorry you're in pain. Please contact the clinic directly for urgent help — and I can send a booking request for the earliest available time here.`;
  }
  if (m.includes("book") || m.includes("appointment") || m.includes("schedule")) {
    return hasServices
      ? `Of course — I can send a booking request. Pick a service below and a preferred time, and the clinic will call you to confirm it.`
      : `No services have been added yet, so I can't take a booking request right now. The clinic owner can add services from the Owner Dashboard.`;
  }
  if (m.includes("address") || m.includes("where") || m.includes("located")) {
    return s.address
      ? `We're at ${s.address}.`
      : `The clinic hasn't shared its address yet.`;
  }
  if (m.includes("phone") || m.includes("call") || m.includes("contact")) {
    return s.phone
      ? `You can reach ${name} on ${s.phone}.`
      : `The clinic hasn't shared a phone number yet.`;
  }
  if (m.includes("hi") || m.includes("hello") || m.includes("hey")) {
    return `Hi there! Welcome to ${name}. I can answer questions or book you an appointment. What do you need?`;
  }
  return hasServices
    ? `I can help with booking, hours, services and pricing at ${name}. Try asking "What services do you offer?" or tap "Book an appointment".`
    : `I can help with booking at ${name}. No services have been added yet — the clinic owner can add them from the Owner Dashboard.`;
}

// Agentic AI path — Google Gemini free tier (Google AI Studio key).
// The agent only gets facts the owner entered, and is told to say it does
// not know a fact rather than invent one. Any failure (no key, timeout,
// bad response) falls through to the honest mock replies above.
async function geminiReply(message: string, s: ClinicSettings): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  try {
    const facts = [
      `Clinic: ${displayName(s)}`,
      s.hours ? `Hours: ${s.hours}` : "Hours: not set",
      s.address ? `Address: ${s.address}` : "Address: not set",
      s.phone ? `Phone: ${s.phone}` : "Phone: not set",
      s.email ? `Email: ${s.email}` : "Email: not set",
      s.rating && s.reviewCount && s.ratingSource ? `Rating: ${s.rating} stars from ${s.reviewCount} reviews on ${s.ratingSource}` : "Rating: not set",
      s.services.length ? `Services: ${s.services.map(x => `${x.name}${x.duration ? ` — ${x.duration}` : ""}${x.price ? `, ${x.price}` : ""}`).join("; ")}` : "Services: none added yet",
      s.availableSlots.length ? `Available slots: ${s.availableSlots.join(", ")}` : "Available slots: none added yet",
    ].join(". ");
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${key}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: {
            parts: [{
              text: `You are the friendly AI receptionist for ${displayName(s)}. Facts: ${facts}. Rules: answer briefly (1-3 short sentences); ask at most ONE clarifying question at a time; never invent services, prices, hours, addresses or slots — only use the facts listed, and if a fact is "not set" or "none added yet", say you don't have that information instead of guessing; if the patient wants to book, tell them to tap "Book an appointment" and pick a service and slot; never claim to be human.`,
            }],
          },
          contents: [{ parts: [{ text: message }] }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 300 },
        }),
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("").trim();
    return text || null;
  } catch {
    return null;
  }
}

async function openaiReply(message: string, s: ClinicSettings): Promise<string | null> {
  if (!process.env.OPENAI_API_KEY) return null;
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: `You are the AI receptionist for ${displayName(s)}. Only use these facts, never invent any: ${JSON.stringify(s)}. If a fact is empty or a list is empty, say you don't have that information. Answer briefly and help push gently toward booking.` },
          { role: "user", content: message },
        ],
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json();
    return data?.choices?.[0]?.message?.content || null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  if (rateLimited(`chat:${ip}`, 20, 60_000)) {
    return NextResponse.json({ error: "Too many messages. Please wait a minute and try again." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return NextResponse.json({ error: "message required" }, { status: 400 });
  if (message.length > 500) return NextResponse.json({ error: "Message is too long (max 500 characters)." }, { status: 400 });

  const settings = await readSettings();
  const gemini = await geminiReply(message, settings);
  if (gemini) return NextResponse.json({ reply: gemini, source: "gemini" });
  const openai = await openaiReply(message, settings);
  if (openai) return NextResponse.json({ reply: openai, source: "openai" });
  return NextResponse.json({ reply: fallback(message, settings), source: "fallback" });
}
