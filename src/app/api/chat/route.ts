import { NextRequest, NextResponse } from "next/server";
import { clientConfig } from "@/config/clientConfig";
import { clientIp, rateLimited } from "@/lib/rateLimit";

function fallback(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("hour") || m.includes("open") || m.includes("close") || m.includes("when"))
    return `Our hours are ${clientConfig.hours}. The clinic is closed Fri–Sun, but I'm here 24/7 to book you in. Would you like to book an appointment?`;
  if (m.includes("invisalign") || m.includes("aligner"))
    return `Yes! We offer Invisalign / Clear Aligners Consult — 30 mins, Free Consult. I can book you in right now. Tap "Book an appointment" to pick a slot.`;
  if (m.includes("implant"))
    return `Yes, we offer Dental Implants Consult — 45 mins, Free Consult. Would you like me to book you a free consult?`;
  if (m.includes("clean") || m.includes("exam") || m.includes("price") || m.includes("cost"))
    return `Our services: ${clientConfig.services.map(s => `${s.name} (${s.duration}, ${s.price})`).join("; ")}. Tap "Book an appointment" to get started.`;
  if (m.includes("emergency") || m.includes("pain") || m.includes("hurt") || m.includes("toothache"))
    return `I'm sorry you're in pain. We have Emergency Dental Visit slots (60 mins, $95 Exam). Tap "Emergency tooth pain" and I'll get you the earliest slot.`;
  if (m.includes("book") || m.includes("appointment") || m.includes("schedule"))
    return `Of course — let's book you in. Please choose a service below to get started.`;
  if (m.includes("address") || m.includes("where") || m.includes("located"))
    return `We're at ${clientConfig.address}. Phone: ${clientConfig.phone}.`;
  if (m.includes("hi") || m.includes("hello") || m.includes("hey"))
    return `Hi there! Welcome to ${clientConfig.businessName}. I can answer questions or book you an appointment in under a minute. What do you need?`;
  return `I can help with booking, hours, services and pricing at ${clientConfig.businessName}. Try asking "What are your hours?" or tap "Book an appointment".`;
}

// Agentic AI path — Google Gemini free tier (Google AI Studio key).
// The agent gets the clinic's services/slots as context, is told to ask ONE
// clarifying question at a time, and to steer toward booking. Any failure
// (no key, timeout, bad response) falls through to the mock replies below,
// so the chat never breaks.
async function geminiReply(message: string): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${key}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: {
            parts: [{
              text: `You are the friendly AI receptionist for ${clientConfig.businessName} (${clientConfig.tagline}). Hours: ${clientConfig.hours}. Address: ${clientConfig.address}. Phone: ${clientConfig.phone}. Services: ${clientConfig.services.map(s => `${s.name} — ${s.duration}, ${s.price}`).join("; ")}. Available slots: ${clientConfig.availableSlots.join(", ")}. Rules: answer briefly (1-3 short sentences); ask at most ONE clarifying question at a time; never invent services, prices or slots — only use the ones listed; if the patient wants to book, tell them to tap "Book an appointment" and pick a service and slot; for emergencies, point them to the Emergency Dental Visit and the clinic phone. Never claim to be human.`,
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

async function openaiReply(message: string): Promise<string | null> {
  if (!process.env.OPENAI_API_KEY) return null;
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: `You are the 24/7 AI receptionist for ${clientConfig.businessName}. Info: ${JSON.stringify(clientConfig)}. Answer briefly, helpfully, and push gently toward booking. Ask at most one clarifying question at a time.` },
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

  const gemini = await geminiReply(message);
  if (gemini) return NextResponse.json({ reply: gemini, source: "gemini" });
  const openai = await openaiReply(message);
  if (openai) return NextResponse.json({ reply: openai, source: "openai" });
  return NextResponse.json({ reply: fallback(message), source: "fallback" });
}
