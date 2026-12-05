import { NextRequest, NextResponse } from "next/server";
import { clientConfig } from "@/config/clientConfig";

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

export async function POST(req: NextRequest) {
  const { message } = await req.json().catch(() => ({ message: "" }));
  if (!message || typeof message !== "string") return NextResponse.json({ error: "message required" }, { status: 400 });

  if (process.env.OPENAI_API_KEY) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [
            { role: "system", content: `You are the 24/7 AI receptionist for ${clientConfig.businessName}. Info: ${JSON.stringify(clientConfig)}. Answer briefly, helpfully, and push gently toward booking.` },
            { role: "user", content: message },
          ],
        }),
      });
      const data = await res.json();
      const reply = data?.choices?.[0]?.message?.content;
      if (reply) return NextResponse.json({ reply, source: "openai" });
    } catch { /* fall through to fallback */ }
  }
  return NextResponse.json({ reply: fallback(message), source: "fallback" });
}
