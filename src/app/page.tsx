"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { clientConfig } from "@/config/clientConfig";
import { ThemeToggle } from "@/components/ThemeToggle";

type Booking = { id: string; service: string; slot: string; name: string; phone: string; createdAt: string; smsLogs: { to: string; recipient: string; body: string; at: string; simulated: boolean }[] };
type Msg = { role: "user" | "bot"; text: string };
type Step = "idle" | "service" | "slot" | "details" | "done";

const CHIPS = ["Book an appointment", "Emergency tooth pain", "Do you offer Invisalign?", "What are your hours?"];


const STEP_LABELS = ["Service", "Slot", "Details", "Done"];
function stepIndex(step: Step): number {
  return step === "service" ? 0 : step === "slot" ? 1 : step === "details" ? 2 : step === "done" ? 3 : 0;
}

export default function Page() {
  const [showAdmin, setShowAdmin] = useState(true);
  const [messages, setMessages] = useState<Msg[]>([
    { role: "bot", text: `Hi! Welcome to ${clientConfig.businessName}. We're closed right now, but I can book you in 24/7 in under a minute. How can I help?` },
  ]);
  const [input, setInput] = useState("");
  const [step, setStep] = useState<Step>("idle");
  const [service, setService] = useState("");
  const [slot, setSlot] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState<Booking | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const bookedSlots = bookings.map(b => b.slot);
  const loadBookings = useCallback(async () => {
    setLoadingBookings(true);
    setLoadError("");
    try {
      const r = await fetch("/api/bookings");
      if (!r.ok) throw new Error("bookings request failed");
      const d = await r.json();
      setBookings(d.bookings || []);
    } catch {
      setLoadError("Couldn't load the live bookings feed. Your chat bookings still work — retry to refresh the dashboard.");
    } finally {
      setLoadingBookings(false);
    }
  }, []);
  useEffect(() => { loadBookings(); }, [loadBookings]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, step, confirmed, sending]);

  // Auto-dismiss the booking toast.
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const botSay = (text: string) => setMessages(m => [...m, { role: "bot", text }]);
  const userSay = (text: string) => setMessages(m => [...m, { role: "user", text }]);

  async function askBot(message: string) {
    setSending(true);
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }) });
      const d = await r.json();
      botSay(d.reply || "How can I help?");
    } catch {
      botSay("Sorry — I couldn't reach the assistant just now. Please try again in a moment.");
    } finally {
      setSending(false);
    }
  }

  function startBooking(presetService?: string) {
    setError(""); setConfirmed(null);
    if (presetService) { setService(presetService); setStep("slot"); botSay(`Got it — ${presetService}. Please pick an available slot:`); }
    else { setStep("service"); botSay("Great, let's book you in. Which service do you need?"); }
  }

  async function handleChip(chip: string) {
    userSay(chip);
    if (chip === "Book an appointment") return startBooking();
    if (chip === "Emergency tooth pain") return startBooking("Emergency Dental Visit");
    await askBot(chip);
  }

  async function handleSend(e?: React.FormEvent) {
    e?.preventDefault();
    const text = input.trim(); if (!text || sending) return;
    setInput(""); userSay(text);
    if (/book|appointment|schedule/i.test(text)) return startBooking();
    if (/emergency|pain|toothache|hurt/i.test(text)) return startBooking("Emergency Dental Visit");
    await askBot(text);
  }

  async function confirmBooking() {
    setError("");
    if (name.trim().length < 2) return setError("Please enter your full name.");
    if (phone.replace(/\D/g, "").length < 7) return setError("Please enter a valid mobile phone number.");

    try {
      const r = await fetch("/api/bookings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ service, slot, name, phone }) });
      const d = await r.json();
      if (!r.ok) { setError(d.error || "That slot is no longer available. Please choose another slot."); setStep("slot"); await loadBookings(); return; }
      setConfirmed(d.booking); setStep("done");
      setToast(`Appointment confirmed — ${slot}`);
      botSay(`You're booked! ${service} on ${slot}. I've texted a confirmation to ${phone}.`);
      await loadBookings();
    } catch {
      setError("Couldn't reach the booking service. Please check your connection and try again.");
    }
  }

  async function resetDemo() {
    await fetch("/api/bookings", { method: "DELETE" });
    setBookings([]); setConfirmed(null); setStep("idle"); setService(""); setSlot(""); setName(""); setPhone(""); setError(""); setToast(null);
    setMessages([{ role: "bot", text: `Demo reset. Hi! Welcome to ${clientConfig.businessName} — I can book you in 24/7. How can I help?` }]);
  }

  const currentStep = stepIndex(step);

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100" style={{ "--brand": clientConfig.primaryColor } as unknown as CSSProperties}>
      <a href="#chat-widget" className="skip-link">Skip to chat</a>
      <div className="text-white text-center text-xs sm:text-sm px-4 py-2" style={{ background: clientConfig.accentColor }}>{clientConfig.bannerNotice}</div>

      <header className="bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-xl tracking-tight" style={{ color: clientConfig.primaryColor }}>{clientConfig.businessName}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{clientConfig.tagline}</div>
          </div>
          <div className="text-sm text-slate-600 dark:text-slate-300 hidden md:block">{clientConfig.phone} · {clientConfig.address}</div>
          <div className="flex items-center gap-2 flex-wrap">
            <ThemeToggle />
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-full transition hover:bg-slate-200 dark:hover:bg-slate-700">
              <input data-testid="admin-toggle" type="checkbox" checked={showAdmin} onChange={e => setShowAdmin(e.target.checked)} aria-label="Show live owner dashboard" className="accent-teal-600" />
              Live Owner Admin Drawer / Split View
            </label>
          </div>
        </div>
      </header>

      <div className={`max-w-7xl mx-auto px-4 py-6 grid gap-6 ${showAdmin ? "lg:grid-cols-[1fr_420px_360px]" : "lg:grid-cols-[1fr_420px]"}`}>
        {/* Simulated client website */}
        <section aria-labelledby="hero-heading" className="bg-white dark:bg-slate-900 rounded-2xl shadow-soft border border-slate-200 dark:border-slate-800 p-6 sm:p-8 transition-shadow hover:shadow-lift">
          <span className="inline-block text-xs font-semibold px-3 py-1 rounded-full bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">● Closed for the Weekend</span>
          <h1 id="hero-heading" className="text-3xl sm:text-4xl font-extrabold mt-4 leading-tight tracking-tight">Gentle, modern dentistry — even when we're closed, you can still book.</h1>
          <p className="mt-3 text-slate-600 dark:text-slate-300">{clientConfig.tagline}. Owned by {clientConfig.ownerName}.</p>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400"><strong>Hours:</strong> {clientConfig.hours}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400"><strong>Address:</strong> {clientConfig.address} · <strong>Phone:</strong> {clientConfig.phone}</p>
          <div className="grid sm:grid-cols-2 gap-3 mt-6">
            {clientConfig.services.map(s => (
              <div key={s.name} className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 transition hover:border-teal-600 hover:shadow-soft dark:hover:border-teal-500">
                <div className="font-semibold">{s.name}</div>
                <div className="text-sm text-slate-500 dark:text-slate-400">{s.duration} · {s.price}</div>
              </div>
            ))}
          </div>
          <p role="note" className="mt-6 text-sm bg-teal-50 border-teal-100 dark:bg-teal-500/10 dark:border-teal-500/20 border rounded-xl p-4">👉 <strong>Demo tip for Loom:</strong> The chat on the right is open by default. Book a slot and watch the Owner Dashboard update live with the booking + SMS.</p>
        </section>

        {/* Chat widget */}
        <section id="chat-widget" data-testid="chat-widget" aria-label="AI assistant chat" className="bg-white dark:bg-slate-900 rounded-2xl shadow-lift border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col h-[600px] sm:h-[720px]">
          <div className="p-4 text-white" style={{ background: clientConfig.primaryColor }}>
            <div className="font-bold">{clientConfig.businessName}</div>
            <div className="text-sm flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-green-300 inline-block animate-pulse" aria-hidden="true" /> 24/7 AI Receptionist Online</div>
          </div>

          <div className="flex gap-2 flex-wrap p-3 border-b border-slate-200 dark:border-slate-800">
            {CHIPS.map(c => <button key={c} onClick={() => handleChip(c)} disabled={sending} className="text-xs border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-teal-600 disabled:opacity-50">{c}</button>)}
          </div>

          {step !== "idle" && (
            <ol aria-label="Booking progress" className="flex items-center gap-1 px-4 pt-3 text-[11px] font-semibold">
              {STEP_LABELS.map((label, i) => (
                <li key={label} aria-current={i === currentStep ? "step" : undefined} className={`flex-1 text-center rounded-full py-1 transition ${i <= currentStep ? "text-white" : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"}`} style={i <= currentStep ? { background: clientConfig.primaryColor } : undefined}>
                  {i + 1}. {label}
                </li>
              ))}
            </ol>
          )}

          <div role="log" aria-live="polite" aria-label="Chat conversation" className="chat-scroll flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50 dark:bg-slate-950/60">
            {messages.map((m, i) => (
              <div key={i} className={`msg-in max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "ml-auto text-white" : "bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm"}`} style={m.role === "user" ? { background: clientConfig.primaryColor } : undefined}>{m.text}</div>
            ))}

            {sending && (
              <div role="status" aria-label="Assistant is typing" className="msg-in max-w-[85%] rounded-2xl px-4 py-3 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm flex gap-1.5 items-center">
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="sr-only">Assistant is typing</span>
              </div>
            )}

            {step === "service" && (
              <div className="space-y-2" data-testid="service-picker" role="group" aria-label="Choose a service">
                {clientConfig.services.map(s => (
                  <button key={s.name} data-testid={`service-${s.name}`} onClick={() => { setService(s.name); userSay(s.name); setStep("slot"); botSay(`Perfect — ${s.name} (${s.duration}, ${s.price}). Pick an available slot:`); }} className="msg-in block w-full text-left bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 transition hover:border-teal-600 hover:shadow-soft dark:hover:border-teal-500 text-sm"><strong>{s.name}</strong><br /><span className="text-slate-500 dark:text-slate-400">{s.duration} · {s.price}</span></button>
                ))}
              </div>
            )}

            {step === "slot" && (
              <div className="space-y-2" data-testid="slot-picker" role="group" aria-label="Choose a slot">
                {clientConfig.availableSlots.map(s => {
                  const taken = bookedSlots.includes(s);
                  return <button key={s} disabled={taken} data-testid={`slot-${s}`} onClick={() => { setSlot(s); userSay(s); setStep("details"); botSay(`Great choice — ${s}. Please enter your full name and mobile phone to confirm.`); }} className="msg-in block w-full text-left bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-sm transition hover:border-teal-600 disabled:opacity-40 disabled:line-through disabled:hover:border-slate-200 dark:hover:border-teal-500">{s}{taken ? " — Booked" : ""}</button>;
                })}
              </div>
            )}

            {step === "details" && (
              <div className="msg-in bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3" data-testid="details-form">
                <div className="text-sm font-semibold">Confirm: {service} — {slot}</div>
                <div>
                  <label htmlFor="booking-name" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Full name</label>
                  <input id="booking-name" data-testid="booking-name" value={name} onChange={e => setName(e.target.value)} placeholder="Full name e.g. Sarah Johnson" autoComplete="name" className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm bg-white dark:bg-slate-900" />
                </div>
                <div>
                  <label htmlFor="booking-phone" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Mobile phone</label>
                  <input id="booking-phone" data-testid="booking-phone" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Mobile phone e.g. 4255550142" autoComplete="tel" inputMode="tel" className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm bg-white dark:bg-slate-900" />
                </div>

                {error && <div data-testid="booking-error" role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</div>}
                <button data-testid="confirm-booking" onClick={confirmBooking} className="w-full text-white rounded-lg py-2.5 font-semibold transition hover:brightness-110 active:scale-[0.99]" style={{ background: clientConfig.primaryColor }}>Confirm Booking</button>
              </div>
            )}

            {error && step === "slot" && <div data-testid="booking-error" role="alert" className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl p-3">{error}</div>}

            {confirmed && (
              <div data-testid="confirmation-card" role="status" className="msg-in bg-teal-50 dark:bg-teal-500/10 border-2 border-teal-600 dark:border-teal-500 rounded-xl p-4 text-sm">
                <div className="font-bold text-teal-800 dark:text-teal-300">✓ Appointment Confirmed</div>
                <div className="mt-1 text-slate-700 dark:text-slate-200"><strong>{confirmed.service}</strong><br />{confirmed.slot}<br />{confirmed.name} · {confirmed.phone}<br />{clientConfig.businessName}</div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={handleSend} className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
            <label htmlFor="chat-input" className="sr-only">Message the AI assistant</label>
            <input id="chat-input" data-testid="chat-input" value={input} onChange={e => setInput(e.target.value)} placeholder="Type a message..." disabled={sending} className="flex-1 border border-slate-300 dark:border-slate-600 rounded-full px-4 py-2.5 text-sm bg-white dark:bg-slate-900 disabled:opacity-60" />
            <button data-testid="chat-send" type="submit" disabled={sending || !input.trim()} aria-label="Send message" className="text-white px-5 rounded-full font-semibold text-sm transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50" style={{ background: clientConfig.primaryColor }}>Send</button>
          </form>
        </section>

        {/* Owner dashboard */}
        {showAdmin && (
          <aside data-testid="owner-dashboard" aria-label="Owner dashboard live feed" className="bg-slate-900 text-white rounded-2xl shadow-lift p-5 h-fit lg:sticky lg:top-24 border border-white/10 dark:border-white/20">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">Owner Dashboard — Live Feed</h2>
              <span className="text-xs bg-green-500/20 text-green-300 px-2 py-1 rounded-full">● Live</span>
            </div>
            <p className="text-xs text-slate-400 mt-1">{clientConfig.ownerName} · Instant alerts</p>
            <button data-testid="reset-demo" onClick={resetDemo} className="mt-4 w-full bg-white/10 hover:bg-white/20 rounded-lg py-2 text-sm font-semibold transition active:scale-[0.99]">Reset Demo Data</button>

            <div className="mt-5 space-y-4" data-testid="bookings-feed">
              {loadingBookings && (
                <div aria-label="Loading bookings" className="space-y-3">
                  <div className="animate-pulse bg-white/10 rounded-xl h-20" />
                  <div className="animate-pulse bg-white/10 rounded-xl h-20" />
                </div>
              )}
              {!loadingBookings && loadError && (
                <div role="alert" className="text-sm bg-red-500/10 border border-red-500/30 rounded-xl p-3">
                  <p className="text-red-300">{loadError}</p>
                  <button onClick={loadBookings} className="mt-2 underline font-semibold">Retry</button>
                </div>
              )}
              {!loadingBookings && !loadError && bookings.length === 0 && <p data-testid="no-bookings" className="text-sm text-slate-400">No bookings yet. Book one in the chat →</p>}
              {[...bookings].reverse().map(b => (
                <div key={b.id} data-testid="booking-item" className="msg-in bg-white/5 border border-white/10 rounded-xl p-3">
                  <div className="font-semibold text-sm">{b.name} — {b.service}</div>
                  <div className="text-xs text-slate-300">{b.slot} · {b.phone}</div>

                  <div className="mt-3 space-y-2" data-testid="sms-feed">
                    {b.smsLogs.map((s, i) => (
                      <div key={i} className="bg-black/30 rounded-lg p-2.5 text-xs">
                        <div className="text-teal-300 font-semibold">SMS {s.simulated ? "(Simulated)" : "(Twilio)"} → {s.recipient}</div>
                        <div className="mt-1 text-slate-200">{s.body}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-4 inset-x-0 z-50 flex justify-center px-4 pointer-events-none" aria-hidden="false">
          <div role="status" className="toast-in pointer-events-auto bg-slate-900 text-white dark:bg-white dark:text-slate-900 rounded-full px-5 py-2.5 text-sm font-semibold shadow-lift">
            ✓ {toast}
          </div>
        </div>
      )}
    </main>
  );
}
