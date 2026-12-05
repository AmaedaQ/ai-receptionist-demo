"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Image from "next/image";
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
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [authed, setAuthed] = useState(false);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const chatLogRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const bookedSlots = bookings.map(b => b.slot);
  const [takenSlots, setTakenSlots] = useState<string[]>([]);
  const loadTakenSlots = useCallback(async () => {
    try {
      const r = await fetch("/api/bookings/slots");
      if (!r.ok) return;
      const d = await r.json();
      setTakenSlots(d.taken || []);
    } catch { /* slots stay selectable — booking API still guards double-booking */ }
  }, []);
  useEffect(() => { loadTakenSlots(); }, [loadTakenSlots]);
  const allTakenSlots = Array.from(new Set([...bookedSlots, ...takenSlots]));
  const loadBookings = useCallback(async () => {
    setLoadingBookings(true);
    setLoadError("");
    try {
      const r = await fetch("/api/bookings");
      if (r.status === 401) { setAuthed(false); return; }
      if (r.status === 503) { setAuthConfigured(false); setLoadError("Owner sign-in is not configured yet."); return; }
      if (!r.ok) throw new Error("bookings request failed");
      const d = await r.json();
      setBookings(d.bookings || []);
      setAuthed(true);
    } catch {
      setLoadError("Couldn't load the bookings. Your chat bookings still work — retry to refresh the dashboard.");
    } finally {
      setLoadingBookings(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/auth/session");
        const d = await r.json();
        setAuthConfigured(d.configured !== false);
        if (d.authenticated) await loadBookings();
      } catch { /* session check failed — dashboard stays locked */ }
    })();
  }, [loadBookings]);

  // Scroll only inside the chat log — never move the whole page (on load the
  // hero must stay visible; the old scrollIntoView scrolled the page down).
  useEffect(() => {
    const el = chatLogRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, step, confirmed, sending]);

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
      botSay(d.reply || d.error || "How can I help?");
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
    document.getElementById("chat-widget")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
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
      if (!r.ok) { setError(d.error || "That slot is no longer available. Please choose another slot."); setStep("slot"); return; }
      setConfirmed(d.booking); setStep("done");
      setToast(`Appointment confirmed — ${slot}`);
      await loadTakenSlots();
      botSay(`You're booked! ${service} on ${slot}. I've texted a confirmation to ${phone}.`);
    } catch {
      setError("Couldn't reach the booking service. Please check your connection and try again.");
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(""); setLoggingIn(true);
    try {
      const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: loginEmail, password: loginPassword }) });
      const d = await r.json();
      if (!r.ok) { setLoginError(d.error || "Sign-in failed."); return; }
      setLoginPassword("");
      await loadBookings();
    } catch {
      setLoginError("Couldn't reach the sign-in service. Please try again.");
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthed(false); setBookings([]);
  }

  async function resetDemo() {
    const r = await fetch("/api/bookings", { method: "DELETE" });
    if (r.status === 401) { setAuthed(false); return; }
    setBookings([]); setConfirmed(null); setStep("idle"); setService(""); setSlot(""); setName(""); setPhone(""); setError(""); setToast(null);
    setMessages([{ role: "bot", text: `Hi! Welcome to ${clientConfig.businessName} — I can book you in 24/7. How can I help?` }]);
  }

  const currentStep = stepIndex(step);
  const today = new Date().toDateString();
  const bookedToday = bookings.filter(b => new Date(b.createdAt).toDateString() === today).length;
  const weekStart = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const bookedWeek = bookings.filter(b => new Date(b.createdAt).getTime() >= weekStart).length;
  const slotsLeft = clientConfig.availableSlots.length - allTakenSlots.length;

  return (
    <main className="min-h-screen bg-mint-bg text-mint-text transition-colors dark:bg-[#0C1210] dark:text-[#F2F4F3]" style={{ "--brand": clientConfig.primaryColor } as unknown as CSSProperties}>
      <a href="#chat-widget" className="skip-link">Skip to chat</a>

      {/* Utility bar — replaces the old black "Demo Mode" banner */}
      <div className="bg-brand-soft dark:bg-[#141E1B] text-[13px] px-4 py-2">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span><span className="text-green-700 dark:text-green-400" aria-hidden="true">●</span> Open now · Mon–Thu</span>
          <a href={`tel:${clientConfig.phone.replace(/[^0-9]/g, "")}`} className="font-semibold hover:underline">{clientConfig.phone}</a>
          <a href="#services" className="hidden sm:inline hover:underline">New patient? What to bring →</a>
        </div>
      </div>

      <header className="bg-white/90 dark:bg-[#141E1B]/90 backdrop-blur border-b border-mint-border sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="w-10 h-10 rounded-full bg-brand text-white flex items-center justify-center text-lg font-bold" style={{ background: clientConfig.primaryColor }}>🦷</span>
            <div>
              <div className="font-display font-bold text-lg leading-tight">{clientConfig.businessName}</div>
              <div className="text-xs text-mint-muted">{clientConfig.tagline}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm text-mint-muted hidden md:block">{clientConfig.address}</span>
            <ThemeToggle />
            <a href="#chat-widget" onClick={(e) => { e.preventDefault(); startBooking(); }} className="text-white rounded-full px-5 py-2.5 text-sm font-semibold transition hover:brightness-110 active:scale-[0.98]" style={{ background: clientConfig.primaryColor }}>Book online</a>
          </div>
        </div>
      </header>

      {/* Hero + booking — 7:5, not 3 equal columns */}
      <div className="max-w-7xl mx-auto px-4 py-8 grid gap-8 lg:grid-cols-[7fr_5fr]">
        <section aria-labelledby="hero-heading" className="flex flex-col justify-center">
          <span className="inline-block self-start text-xs font-semibold px-3 py-1 rounded-full bg-brand-soft text-brand-dark dark:bg-brand/20 dark:text-emerald-300">★ 4.9 · 900+ patients · Lake Stevens</span>
          <h1 id="hero-heading" className="font-display text-4xl sm:text-[40px] leading-[1.1] font-semibold mt-4 tracking-tight">Gentle dentistry, booked in under a minute — even after hours.</h1>
          <p className="mt-3 text-mint-muted text-[15px] leading-relaxed">Chat with our AI receptionist. No phone call, no waiting room queue. Owned by {clientConfig.ownerName}.</p>

          <div id="services" className="grid sm:grid-cols-2 gap-3 mt-6">
            {clientConfig.services.map(s => (
              <button key={s.name} onClick={() => startBooking(s.name)} className="text-left bg-white dark:bg-[#141E1B] border border-mint-border rounded-2xl p-5 transition hover:border-brand hover:shadow-soft active:scale-[0.99]">
                <div className="font-semibold text-[15px]">{s.name}</div>
                <div className="text-sm text-mint-muted mt-1">{s.duration} · {s.price}</div>
                <div className="text-sm font-semibold mt-3" style={{ color: clientConfig.primaryColor }}>Book →</div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 mt-5 text-[13px]">
            <span className="bg-white dark:bg-[#141E1B] border border-mint-border rounded-full px-3 py-1.5">✓ No insurance needed for consults</span>
            <span className="bg-white dark:bg-[#141E1B] border border-mint-border rounded-full px-3 py-1.5">✓ Same-day emergency slots</span>
            <span className="bg-white dark:bg-[#141E1B] border border-mint-border rounded-full px-3 py-1.5">✓ Free parking on site</span>
          </div>

          <div className="relative mt-6 rounded-2xl overflow-hidden bg-brand-soft dark:bg-[#141E1B] min-h-[180px]">
            <Image src="https://images.unsplash.com/photo-1606811841689-23dfddce3e95?w=1200&q=80&auto=format&fit=crop" alt="Dentist treating a patient in a bright modern surgery" fill sizes="(max-width: 1024px) 100vw, 60vw" className="object-cover" />
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/60 to-transparent text-white text-sm px-4 py-3">A calm, modern surgery — most patients are in and out in under an hour.</div>
          </div>

          <ol className="grid sm:grid-cols-3 gap-3 mt-6 text-sm">
            {["Tell the AI what you need", "Pick a time that suits you", "Get a text confirmation + reminder"].map((t, i) => (
              <li key={t} className="bg-white dark:bg-[#141E1B] border border-mint-border rounded-2xl p-4">
                <span className="inline-flex w-7 h-7 rounded-full text-white text-xs font-bold items-center justify-center" style={{ background: clientConfig.primaryColor }}>{i + 1}</span>
                <span className="block mt-2 font-medium">{t}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* Chat panel — the hero */}
        <section id="chat-widget" data-testid="chat-widget" aria-label="AI assistant chat" className="bg-white dark:bg-[#141E1B] rounded-2xl shadow-lift border border-mint-border overflow-hidden flex flex-col h-[600px] sm:h-[640px] lg:sticky lg:top-24">
          <div className="p-4 text-white" style={{ background: `linear-gradient(135deg, ${clientConfig.primaryColor}, ${clientConfig.accentColor})` }}>
            <div className="font-bold flex items-center gap-2">
              <span aria-hidden="true" className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">🦷</span>
              {clientConfig.businessName}
            </div>
            <div className="text-sm flex items-center gap-2 mt-1"><span className="w-2.5 h-2.5 rounded-full bg-green-300 inline-block animate-pulse" aria-hidden="true" /> 24/7 AI Receptionist Online · Replies instantly</div>
          </div>

          <div className="flex gap-2 flex-wrap p-3 border-b border-mint-border">
            {CHIPS.map(c => <button key={c} onClick={() => handleChip(c)} disabled={sending} className="text-[13px] border border-brand/40 text-brand-dark dark:text-emerald-300 rounded-full px-3 py-1.5 transition hover:bg-brand hover:text-white disabled:opacity-50">{c}</button>)}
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

          <div ref={chatLogRef} role="log" aria-live="polite" aria-label="Chat conversation" className="chat-scroll flex-1 overflow-y-auto p-4 space-y-3 bg-mint-bg dark:bg-[#0C1210]">
            {messages.map((m, i) => (
              <div key={i} className={`msg-in max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "ml-auto text-white rounded-br" : "bg-white dark:bg-slate-800 border border-mint-border shadow-sm rounded-bl"}`} style={m.role === "user" ? { background: clientConfig.primaryColor } : undefined}>{m.text}</div>
            ))}

            {sending && (
              <div role="status" aria-label="Assistant is typing" className="msg-in max-w-[85%] rounded-2xl rounded-bl px-4 py-3 text-sm bg-white dark:bg-slate-800 border border-mint-border shadow-sm flex gap-1.5 items-center">
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="sr-only">Assistant is typing</span>
              </div>
            )}

            {step === "service" && (
              <div className="space-y-2" data-testid="service-picker" role="group" aria-label="Choose a service">
                {clientConfig.services.map(s => (
                  <button key={s.name} data-testid={`service-${s.name}`} onClick={() => { setService(s.name); userSay(s.name); setStep("slot"); botSay(`Perfect — ${s.name} (${s.duration}, ${s.price}). Pick an available slot:`); }} className="msg-in block w-full text-left bg-white dark:bg-slate-800 border border-mint-border rounded-xl p-3 transition hover:border-brand hover:shadow-soft text-sm"><strong>{s.name}</strong><br /><span className="text-mint-muted">{s.duration} · {s.price}</span></button>
                ))}
              </div>
            )}

            {step === "slot" && (
              <div className="space-y-2" data-testid="slot-picker" role="group" aria-label="Choose a slot">
                <p className="text-[13px] text-mint-muted">Next available: {clientConfig.availableSlots.find(s => !allTakenSlots.includes(s)) || "none this week"} — tap a slot to hold it.</p>
                {clientConfig.availableSlots.map(s => {
                  const taken = allTakenSlots.includes(s);
                  return <button key={s} disabled={taken} data-testid={`slot-${s}`} onClick={() => { setSlot(s); userSay(s); setStep("details"); botSay(`Great choice — ${s}. Please enter your full name and mobile phone to confirm.`); }} className="msg-in block w-full text-left bg-white dark:bg-slate-800 border border-mint-border rounded-xl p-3 text-sm transition hover:border-brand disabled:opacity-40 disabled:line-through disabled:hover:border-mint-border">{s}{taken ? " — Booked" : ""}</button>;
                })}
              </div>
            )}

            {step === "details" && (
              <div className="msg-in bg-white dark:bg-slate-800 border border-mint-border rounded-xl p-4 space-y-3" data-testid="details-form">
                <div className="text-sm font-semibold">Confirm: {service} — {slot}</div>
                <div>
                  <label htmlFor="booking-name" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Full name</label>
                  <input id="booking-name" data-testid="booking-name" value={name} onChange={e => setName(e.target.value)} placeholder="Full name e.g. Sarah Johnson" autoComplete="name" className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm bg-white dark:bg-slate-900" />
                </div>
                <div>
                  <label htmlFor="booking-phone" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Mobile phone</label>
                  <input id="booking-phone" data-testid="booking-phone" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Mobile phone e.g. 4255550142" autoComplete="tel" inputMode="tel" className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm bg-white dark:bg-slate-900" />
                </div>
                <p className="text-xs text-mint-muted">We&apos;ll text you a reminder 1 hour before.</p>
                {error && <div data-testid="booking-error" role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</div>}
                <button data-testid="confirm-booking" onClick={confirmBooking} className="w-full text-white rounded-lg py-3 font-semibold transition hover:brightness-110 active:scale-[0.99]" style={{ background: clientConfig.primaryColor }}>Confirm Booking</button>
              </div>
            )}

            {error && step === "slot" && <div data-testid="booking-error" role="alert" className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl p-3">{error}</div>}

            {confirmed && (
              <div data-testid="confirmation-card" role="status" className="msg-in bg-[#E6F4F1] dark:bg-teal-500/10 border-2 border-brand rounded-xl p-4 text-sm">
                <div className="font-bold text-[#0A5F53] dark:text-teal-300">✓ You&apos;re booked!</div>
                <div className="mt-1"><strong>{confirmed.service}</strong><br />{confirmed.slot}<br />{confirmed.name} · {confirmed.phone}<br />{clientConfig.businessName}</div>
                <p className="mt-2 text-mint-muted">A reminder text is on its way.</p>
                <button onClick={() => { setConfirmed(null); setStep("idle"); setService(""); setSlot(""); setName(""); setPhone(""); }} className="mt-3 text-sm font-semibold underline">Book another</button>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={handleSend} className="p-3 border-t border-mint-border flex gap-2">
            <label htmlFor="chat-input" className="sr-only">Message the AI assistant</label>
            <input id="chat-input" data-testid="chat-input" value={input} onChange={e => setInput(e.target.value)} placeholder="Type a message..." disabled={sending} className="flex-1 border border-slate-300 dark:border-slate-600 rounded-full px-4 py-2.5 text-sm bg-white dark:bg-slate-900 disabled:opacity-60" />
            <button data-testid="chat-send" type="submit" disabled={sending || !input.trim()} aria-label="Send message" className="text-white w-11 h-11 shrink-0 rounded-full font-semibold text-sm transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50 flex items-center justify-center" style={{ background: clientConfig.primaryColor }}>→</button>
          </form>
          <p className="px-4 pb-3 text-xs text-mint-muted">Prefer to talk? Call <a href={`tel:${clientConfig.phone.replace(/[^0-9]/g, "")}`} className="font-semibold underline">{clientConfig.phone}</a></p>
        </section>
      </div>

      {/* Owner dashboard — full-width section below, behind owner sign-in */}
      <section aria-labelledby="dashboard-heading" data-testid="owner-dashboard" className="max-w-7xl mx-auto px-4 pb-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="dashboard-heading" className="font-display text-2xl font-semibold">Owner Dashboard — Live Feed</h2>
          {authed && <button onClick={handleLogout} className="text-sm font-semibold border border-mint-border rounded-full px-4 py-2 hover:bg-white dark:hover:bg-[#141E1B]">Sign out</button>}
        </div>

        {!authed ? (
          <div className="mt-4 bg-white dark:bg-[#141E1B] border border-mint-border rounded-2xl p-6 max-w-md">
            <h3 className="font-semibold text-lg">Owner sign-in</h3>
            <p className="text-sm text-mint-muted mt-1">Bookings are private. Only the clinic owner can see them.</p>
            {!authConfigured ? (
              <p role="alert" className="mt-4 text-sm bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl p-3">Owner sign-in isn&apos;t set up yet. Set OWNER_EMAIL and OWNER_PASSWORD_HASH in the environment (see README).</p>
            ) : (
              <form data-testid="owner-login-form" onSubmit={handleLogin} className="mt-4 space-y-3">
                <div>
                  <label htmlFor="owner-email" className="block text-xs font-semibold mb-1">Email</label>
                  <input id="owner-email" data-testid="owner-email" type="email" value={loginEmail} onChange={e => setLoginEmail(e.target.value)} autoComplete="email" className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm bg-white dark:bg-slate-900" />
                </div>
                <div>
                  <label htmlFor="owner-password" className="block text-xs font-semibold mb-1">Password</label>
                  <input id="owner-password" data-testid="owner-password" type="password" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} autoComplete="current-password" className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm bg-white dark:bg-slate-900" />
                </div>
                {loginError && <p data-testid="login-error" role="alert" className="text-sm text-red-600 dark:text-red-400">{loginError}</p>}
                <button data-testid="owner-login" type="submit" disabled={loggingIn} className="w-full text-white rounded-lg py-2.5 font-semibold transition hover:brightness-110 disabled:opacity-50" style={{ background: clientConfig.primaryColor }}>{loggingIn ? "Signing in…" : "Sign in"}</button>
              </form>
            )}
          </div>
        ) : (
          <>
            <div className="grid sm:grid-cols-3 gap-3 mt-4">
              {[
                { label: "Booked today", value: bookedToday, delta: "live" },
                { label: "Booked this week", value: bookedWeek, delta: "last 7 days" },
                { label: "Slots left", value: slotsLeft, delta: `of ${clientConfig.availableSlots.length}` },
              ].map(k => (
                <div key={k.label} className="bg-white dark:bg-[#141E1B] border border-mint-border rounded-2xl p-5">
                  <div className="text-3xl font-display font-semibold">{k.value}</div>
                  <div className="text-sm font-medium mt-1">{k.label}</div>
                  <div className="text-xs text-mint-muted">{k.delta}</div>
                </div>
              ))}
            </div>

            <div className="mt-4 bg-white dark:bg-[#141E1B] border border-mint-border rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">Bookings</h3>
                <span className="text-xs bg-green-500/15 text-green-700 dark:text-green-300 px-2 py-1 rounded-full">● Live</span>
              </div>
              <div className="mt-4 space-y-3" data-testid="bookings-feed">
                {loadingBookings && <div className="space-y-3" aria-label="Loading bookings"><div className="animate-pulse bg-slate-100 dark:bg-slate-800 rounded-xl h-20" /><div className="animate-pulse bg-slate-100 dark:bg-slate-800 rounded-xl h-20" /></div>}
                {!loadingBookings && loadError && (
                  <div role="alert" className="text-sm bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl p-3">
                    <p className="text-red-600 dark:text-red-400">{loadError}</p>
                    <button onClick={loadBookings} className="mt-2 underline font-semibold">Retry</button>
                  </div>
                )}
                {!loadingBookings && !loadError && bookings.length === 0 && (
                  <div className="text-center py-6">
                    <p data-testid="no-bookings" className="text-sm text-mint-muted">No bookings yet — book one in the chat above and it will appear here instantly.</p>
                    <button onClick={() => startBooking()} className="mt-3 text-white rounded-full px-5 py-2.5 text-sm font-semibold" style={{ background: clientConfig.primaryColor }}>Try a demo booking</button>
                  </div>
                )}
                {[...bookings].reverse().map(b => (
                  <div key={b.id} data-testid="booking-item" className="msg-in border border-mint-border rounded-xl p-4 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-sm">{b.name} — {b.service}</div>
                      <div className="text-xs text-mint-muted mt-1">{b.slot} · {b.phone}</div>
                      <span className="inline-block mt-2 text-xs font-semibold bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300 px-2 py-0.5 rounded-full">Confirmed</span>
                      <div className="mt-3 space-y-2" data-testid="sms-feed">
                        {b.smsLogs.map((s, i) => (
                          <div key={i} className="bg-mint-bg dark:bg-slate-900 rounded-lg p-2.5 text-xs">
                            <div className="font-semibold" style={{ color: clientConfig.primaryColor }}>SMS {s.simulated ? "(Simulated)" : "(Twilio)"} → {s.recipient}</div>
                            <div className="mt-1">{s.body}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <a href={`sms:${b.phone.replace(/[^0-9]/g, "")}`} className="text-sm font-semibold border border-mint-border rounded-full px-3 py-1.5 hover:bg-mint-bg">Text</a>
                      <a href={`tel:${b.phone.replace(/[^0-9]/g, "")}`} className="text-sm font-semibold border border-mint-border rounded-full px-3 py-1.5 hover:bg-mint-bg">Call</a>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end mt-4">
                <button data-testid="reset-demo" onClick={resetDemo} className="text-sm font-semibold text-red-600 dark:text-red-400 hover:underline">Reset Demo Data</button>
              </div>
            </div>
          </>
        )}
      </section>

      <footer className="border-t border-mint-border px-4 py-6 text-sm text-mint-muted">
        <div className="max-w-7xl mx-auto flex flex-wrap gap-4 justify-between">
          <span>{clientConfig.address} · {clientConfig.phone}</span>
          <span>Mon–Thu 8am–5pm · Closed Fri–Sun</span>
          <span>Demo — bookings are not real appointments. Built with Next.js.</span>
        </div>
      </footer>

      {toast && (
        <div className="fixed bottom-4 inset-x-0 z-50 flex justify-center px-4 pointer-events-none">
          <div role="status" className="toast-in pointer-events-auto bg-slate-900 text-white dark:bg-white dark:text-slate-900 rounded-full px-5 py-2.5 text-sm font-semibold shadow-lift">
            ✓ {toast}
          </div>
        </div>
      )}
    </main>
  );
}
