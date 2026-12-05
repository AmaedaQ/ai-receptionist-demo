"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Image from "next/image";
import { clientConfig } from "@/config/clientConfig";
import { ThemeToggle } from "@/components/ThemeToggle";

type Booking = { id: string; service: string; slot: string; name: string; phone: string; createdAt: string; smsLogs: { to: string; recipient: string; body: string; at: string; simulated: boolean }[] };
type Msg = { role: "user" | "bot"; text: string };
type Step = "idle" | "service" | "slot" | "details" | "done";
type Service = (typeof clientConfig.services)[number];

const CHIPS = ["Book an appointment", "Emergency tooth pain", "Do you offer Invisalign?", "What are your hours?"];
const STEP_LABELS = ["Service", "Slot", "Details", "Done"];
const CATEGORIES = ["All", "Check-up", "Urgent", "Consults"] as const;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function stepIndex(step: Step): number {
  return step === "service" ? 0 : step === "slot" ? 1 : step === "details" ? 2 : step === "done" ? 3 : 0;
}

function slotParts(slot: string): { day: string; time: string } {
  const i = slot.indexOf(" ");
  return { day: slot.slice(0, i), time: slot.slice(i + 1) };
}

/**
 * One service card, used everywhere (hero grid, chat service picker, idle
 * quick picks) so the product looks like one system, not three templates.
 * "card" = photo banner on top (hero grid). "row" = photo thumb on the left
 * (inside the chat, where width is tight). Price and duration are always
 * dark text — never light grey on white.
 */
function ServiceCard({ service, layout, note, testId, onSelect }: {
  service: Service;
  layout: "card" | "row";
  note: string;
  testId?: string;
  onSelect: (name: string) => void;
}) {
  if (layout === "row") {
    return (
      <button type="button" data-testid={testId} onClick={() => onSelect(service.name)}
        className="msg-in flex w-full items-center gap-3 rounded-2xl border border-mint-border bg-white p-3 text-left transition hover:border-brand hover:shadow-soft dark:bg-slate-800">
        <span className="relative block h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-brand-soft">
          <Image src={service.image} alt="" fill sizes="56px" className="object-cover" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{service.name}</span>
          <span className="block truncate text-[13px] text-mint-muted">{service.blurb}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px]">
            <span className="font-semibold text-amber-600 dark:text-amber-400" aria-label="Rated 4.9 out of 5">★ 4.9</span>
            <span className="text-mint-muted">· {service.duration}</span>
          </span>
          <span className="mt-0.5 block text-[13px] font-semibold">{service.price}</span>
        </span>
        <span className="shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold text-white" style={{ background: clientConfig.primaryColor }}>Book</span>
      </button>
    );
  }
  return (
    <button type="button" data-testid={testId} onClick={() => onSelect(service.name)}
      className="group block w-full overflow-hidden rounded-2xl border border-mint-border bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand hover:shadow-md active:scale-[0.99] dark:bg-[#141E1B]">
      <span className="relative block h-36 overflow-hidden bg-brand-soft sm:h-40">
        <Image src={service.image} alt={`${service.name} at ${clientConfig.businessName}`} fill sizes="(max-width: 640px) 100vw, 350px" className="object-cover transition duration-300 group-hover:scale-[1.03]" />
        <span className="absolute left-2 top-2 rounded-full bg-white/95 px-2 py-1 text-[11px] font-semibold text-slate-800">{service.category}</span>
        <span className="absolute right-2 top-2 rounded-full bg-white/95 px-2 py-1 text-[11px] font-semibold text-slate-800">{service.duration}</span>
      </span>
      <span className="block p-4">
        <span className="block text-[15px] font-semibold leading-snug">{service.name}</span>
        <span className="mt-0.5 block text-sm text-mint-muted">{service.blurb}</span>
        <span className="mt-2 flex items-center gap-2 text-sm">
          <span className="font-semibold text-amber-600 dark:text-amber-400" aria-label="Rated 4.9 out of 5">★ 4.9</span>
          <span className="font-semibold">{service.price}</span>
        </span>
        <span className="mt-1 block text-[13px] text-mint-muted">{note}</span>
        <span className="mt-3 inline-flex w-full items-center justify-center rounded-full py-2.5 text-sm font-semibold text-white transition group-hover:brightness-110" style={{ background: clientConfig.primaryColor }}>Book appointment</span>
      </span>
    </button>
  );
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
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");
  const [selectedDay, setSelectedDay] = useState("");
  const [cancelMsg, setCancelMsg] = useState("");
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
  // Never scroll on initial load (messages = just the welcome, step = idle),
  // so the welcome message stays visible; scroll once the conversation or
  // the booking flow actually grows. The condition — not a mount flag —
  // is what makes this survive dev StrictMode's double effect run.
  useEffect(() => {
    const el = chatLogRef.current;
    if (!el) return;
    if (messages.length > 1 || step !== "idle" || confirmed) {
      el.scrollTop = el.scrollHeight;
    }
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
    setError(""); setConfirmed(null); setCancelMsg("");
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

  async function cancelBooking() {
    setCancelMsg("");
    if (bookings.length > 1) {
      setCancelMsg(`You have more than one booking — please call ${clientConfig.phone} and we'll cancel the right one for you.`);
      return;
    }
    const r = await fetch("/api/bookings", { method: "DELETE" });
    if (r.status === 401) {
      setCancelMsg(`Only the clinic owner can cancel online — please call ${clientConfig.phone} and we'll cancel it for you.`);
      return;
    }
    setBookings([]); setConfirmed(null); setStep("idle"); setService(""); setSlot(""); setName(""); setPhone(""); setError("");
    setToast("Appointment cancelled");
    setMessages([{ role: "bot", text: `Hi! Welcome to ${clientConfig.businessName} — I can book you in 24/7. How can I help?` }]);
    await loadTakenSlots();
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
    setBookings([]); setConfirmed(null); setStep("idle"); setService(""); setSlot(""); setName(""); setPhone(""); setError(""); setToast(null); setCancelMsg("");
    setMessages([{ role: "bot", text: `Hi! Welcome to ${clientConfig.businessName} — I can book you in 24/7. How can I help?` }]);
  }

  const currentStep = stepIndex(step);
  const today = new Date().toDateString();
  const bookedToday = bookings.filter(b => new Date(b.createdAt).toDateString() === today).length;
  const weekStart = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const bookedWeek = bookings.filter(b => new Date(b.createdAt).getTime() >= weekStart).length;
  const slotsLeft = clientConfig.availableSlots.length - allTakenSlots.length;
  const nextAvailable = clientConfig.availableSlots.find(s => !allTakenSlots.includes(s));

  // --- Calendar: group the configured slots by weekday, each with its next
  // real calendar date, so the slot step is a date strip + time chips. ---
  const slotDays = useMemo(() => {
    const groups: { day: string; date: Date; slots: string[] }[] = [];
    const now = new Date();
    for (const s of clientConfig.availableSlots) {
      const { day } = slotParts(s);
      let g = groups.find(x => x.day === day);
      if (!g) {
        const diff = (WEEKDAYS.indexOf(day) - now.getDay() + 7) % 7;
        const date = new Date(now);
        date.setDate(now.getDate() + diff);
        g = { day, date, slots: [] };
        groups.push(g);
      }
      g.slots.push(s);
    }
    return groups;
  }, []);

  // Default (and re-pick) the selected day: first day with a free slot.
  useEffect(() => {
    if (step !== "slot") return;
    const selected = slotDays.find(g => g.day === selectedDay);
    const selectedHasFree = selected?.slots.some(s => !allTakenSlots.includes(s));
    if (!selectedHasFree) {
      const firstFree = slotDays.find(g => g.slots.some(s => !allTakenSlots.includes(s)));
      setSelectedDay(firstFree ? firstFree.day : "");
    }
  }, [step, slotDays, allTakenSlots, selectedDay]);

  const filteredServices = clientConfig.services.filter(s => {
    const q = query.trim().toLowerCase();
    const matchesQuery = !q || s.name.toLowerCase().includes(q) || s.blurb.toLowerCase().includes(q);
    const matchesCategory = category === "All" || s.category === category;
    return matchesQuery && matchesCategory;
  });

  // Upcoming visit: the booking just made, or (when signed in as owner) the
  // earliest existing booking.
  const slotOrder = (slot: string) => {
    const i = clientConfig.availableSlots.indexOf(slot);
    return i === -1 ? 99 : i;
  };
  const nextVisit = confirmed ?? (authed ? [...bookings].sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot))[0] ?? null : null);

  function slotDate(slot: string): Date | null {
    const { day, time } = slotParts(slot);
    const m = time.match(/(\d+):(\d+)\s(AM|PM)/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    if (/pm/i.test(m[3]) && h !== 12) h += 12;
    if (/am/i.test(m[3]) && h === 12) h = 0;
    const g = slotDays.find(x => x.day === day);
    if (!g) return null;
    const d = new Date(g.date);
    d.setHours(h, min, 0, 0);
    return d;
  }

  function icsHref(b: Booking): string {
    const start = slotDate(b.slot);
    if (!start) return "#";
    const end = new Date(start.getTime() + 45 * 60000);
    const fmt = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}00`;
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", `UID:${b.id}@allsmiles`, `DTSTART:${fmt(start)}`, `DTEND:${fmt(end)}`, `SUMMARY:${b.service} — ${clientConfig.businessName}`, `LOCATION:${clientConfig.address}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    return `data:text/calendar;charset=utf8,${encodeURIComponent(ics)}`;
  }

  const serviceNote = slotsLeft > 0 ? `${slotsLeft} slot${slotsLeft === 1 ? "" : "s"} left this week` : "Fully booked this week";

  return (
    <main id="top" className="min-h-screen bg-mint-bg pb-16 text-mint-text transition-colors dark:bg-[#0C1210] dark:text-[#F2F4F3] lg:pb-0" style={{ "--brand": clientConfig.primaryColor } as unknown as CSSProperties}>
      <a href="#chat-widget" className="skip-link">Skip to chat</a>

      {/* Utility bar — one row, no wrapping on mobile */}
      <div className="bg-brand-soft px-4 py-2 text-xs dark:bg-[#141E1B] sm:text-[13px]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <span className="whitespace-nowrap"><span className="text-green-700 dark:text-green-400" aria-hidden="true">●</span> Open now · Mon–Thu</span>
          <a href={`tel:${clientConfig.phone.replace(/[^0-9]/g, "")}`} className="whitespace-nowrap font-semibold hover:underline">{clientConfig.phone}</a>
          <a href="#services" className="hidden whitespace-nowrap hover:underline sm:inline">New patient? What to bring →</a>
        </div>
      </div>

      {/* Header — single row on every screen, nothing wraps below the logo */}
      <header className="sticky top-0 z-10 border-b border-mint-border bg-white/90 backdrop-blur dark:bg-[#141E1B]/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2.5 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base font-bold text-white sm:h-10 sm:w-10 sm:text-lg" style={{ background: clientConfig.primaryColor }}>🦷</span>
            <div className="min-w-0">
              <div className="truncate font-display text-[15px] font-bold leading-tight sm:text-lg">{clientConfig.businessName}</div>
              <div className="hidden truncate text-xs text-mint-muted sm:block">{clientConfig.tagline}</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden text-sm text-mint-muted lg:block">{clientConfig.address}</span>
            <ThemeToggle />
            <button onClick={() => startBooking()} className="whitespace-nowrap rounded-full px-3.5 py-2 text-[13px] font-semibold text-white transition hover:brightness-110 active:scale-[0.98] sm:px-5 sm:py-2.5 sm:text-sm" style={{ background: clientConfig.primaryColor }}><span className="sm:hidden">Book</span><span className="hidden sm:inline">Book online</span></button>
          </div>
        </div>
      </header>

      {/* Hero grid: mobile order is intro → chat → services → photo → reviews
          → how it works; desktop is the 7:5 grid with the chat spanning the
          full height of the left column. */}
      <div className="hero-grid mx-auto max-w-7xl px-4 py-6 sm:py-8">
        <section aria-labelledby="hero-heading" className="hero-intro flex flex-col justify-center">
          <span className="inline-block self-start rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-dark dark:bg-brand/20 dark:text-emerald-300">★ 4.9 · 900+ patients · Lake Stevens</span>
          <h1 id="hero-heading" className="mt-4 font-display text-[32px] font-semibold leading-[1.1] tracking-tight sm:text-4xl lg:text-[40px]">Gentle dentistry, booked in under a minute — even after hours.</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-mint-muted">Chat with our AI receptionist. No phone call, no waiting room queue. Owned by {clientConfig.ownerName}.</p>

          <button onClick={() => startBooking()} className="mt-5 w-full rounded-full py-3.5 text-[15px] font-semibold text-white transition hover:brightness-110 active:scale-[0.99] sm:w-auto sm:px-8" style={{ background: clientConfig.primaryColor }}>Book an appointment</button>
          <p className="mt-2 text-[13px] text-mint-muted">{nextAvailable ? `Next available: ${nextAvailable}` : "No slots left this week — call us and we'll fit you in."}</p>

          {/* Upcoming visit — the booking just made, or the owner's next one */}
          {nextVisit && (
            <div data-testid="upcoming-card" className="mt-5 rounded-2xl border border-mint-border bg-white p-4 shadow-soft dark:bg-[#141E1B]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-mint-muted">Your next visit</div>
                  <div className="mt-1 font-semibold leading-snug">{nextVisit.service}</div>
                  <div className="mt-0.5 text-sm">{nextVisit.slot} · {clientConfig.businessName}</div>
                  <div className="text-sm text-mint-muted">{nextVisit.name} · {nextVisit.phone}</div>
                </div>
                <span className="shrink-0 rounded-full bg-green-100 px-2 py-1 text-xs font-semibold text-green-800 dark:bg-green-500/15 dark:text-green-300">Confirmed</span>
              </div>
              <div className="mt-3 flex gap-2">
                <button onClick={() => startBooking(nextVisit.service)} className="rounded-full px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110" style={{ background: clientConfig.primaryColor }}>Reschedule</button>
                <button onClick={cancelBooking} className="rounded-full border border-mint-border px-4 py-2 text-sm font-semibold transition hover:bg-mint-bg">Cancel</button>
              </div>
              {cancelMsg && <p role="alert" className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{cancelMsg}</p>}
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-2 text-[13px]">
            <span className="rounded-full border border-mint-border bg-white px-3 py-1.5 dark:bg-[#141E1B]">✓ No insurance needed for consults</span>
            <span className="rounded-full border border-mint-border bg-white px-3 py-1.5 dark:bg-[#141E1B]">✓ Same-day emergency slots</span>
            <span className="rounded-full border border-mint-border bg-white px-3 py-1.5 dark:bg-[#141E1B]">✓ Free parking on site</span>
          </div>
        </section>

        {/* Chat panel — the hero */}
        <section id="chat-widget" data-testid="chat-widget" aria-label="AI assistant chat" className="hero-chat flex h-[580px] flex-col overflow-hidden rounded-2xl border border-mint-border bg-white shadow-lift dark:bg-[#141E1B] sm:h-[620px] lg:sticky lg:top-24 lg:h-[640px]">
          <div className="p-4 text-white" style={{ background: `linear-gradient(135deg, ${clientConfig.primaryColor}, ${clientConfig.accentColor})` }}>
            <div className="flex items-center gap-2 font-bold">
              <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">🦷</span>
              {clientConfig.businessName}
            </div>
            <div className="mt-1 flex items-center gap-2 text-sm"><span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-green-300" aria-hidden="true" /> 24/7 AI Receptionist Online · Replies instantly</div>
          </div>

          <div className="flex flex-wrap gap-2 border-b border-mint-border p-3">
            {CHIPS.map(c => <button key={c} onClick={() => handleChip(c)} disabled={sending} className="shrink-0 rounded-full border border-brand/40 px-3 py-1.5 text-[13px] text-brand-dark transition hover:bg-brand hover:text-white disabled:opacity-50 dark:text-emerald-300">{c}</button>)}
          </div>

          {step !== "idle" && (
            <ol aria-label="Booking progress" className="flex items-center gap-1 px-4 pt-3 text-[11px] font-semibold">
              {STEP_LABELS.map((label, i) => (
                <li key={label} aria-current={i === currentStep ? "step" : undefined} className={`flex-1 whitespace-nowrap rounded-full py-1 text-center transition ${i <= currentStep ? "text-white" : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"}`} style={i <= currentStep ? { background: clientConfig.primaryColor } : undefined}>
                  {i + 1}. {label}
                </li>
              ))}
            </ol>
          )}

          <div ref={chatLogRef} role="log" aria-live="polite" aria-label="Chat conversation" className="chat-scroll flex-1 space-y-3 overflow-y-auto bg-mint-bg p-4 dark:bg-[#0C1210]">
            {messages.map((m, i) => (
              <div key={i} className={`msg-in max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "ml-auto rounded-br text-white" : "rounded-bl border border-mint-border bg-white shadow-sm dark:bg-slate-800"}`} style={m.role === "user" ? { background: clientConfig.primaryColor } : undefined}>{m.text}</div>
            ))}

            {sending && (
              <div role="status" aria-label="Assistant is typing" className="msg-in flex max-w-[85%] items-center gap-1.5 rounded-2xl rounded-bl border border-mint-border bg-white px-4 py-3 text-sm shadow-sm dark:bg-slate-800">
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="sr-only">Assistant is typing</span>
              </div>
            )}

            {/* Idle: fill the panel with one-tap booking cards instead of
                leaving a tall empty chat log. */}
            {step === "idle" && !confirmed && (
              <div className="space-y-2 pt-1" data-testid="idle-picks">
                <p className="text-xs font-semibold uppercase tracking-wider text-mint-muted">Popular right now — tap to book</p>
                {clientConfig.services.slice(0, 3).map(s => (
                  <ServiceCard key={s.name} service={s} layout="row" note={serviceNote} testId={`idle-service-${s.name}`} onSelect={(name) => startBooking(name)} />
                ))}
              </div>
            )}

            {step === "service" && (
              <div className="space-y-2" data-testid="service-picker" role="group" aria-label="Choose a service">
                <p className="text-[13px] text-mint-muted">Pick a service first — then choose a day and time.</p>
                {clientConfig.services.map(s => (
                  <ServiceCard key={s.name} service={s} layout="row" note={serviceNote} testId={`service-${s.name}`} onSelect={(name) => { setService(name); userSay(name); setStep("slot"); botSay(`Perfect — ${name} (${clientConfig.services.find(x => x.name === name)?.duration}, ${clientConfig.services.find(x => x.name === name)?.price}). Pick a day, then a time:`); }} />
                ))}
              </div>
            )}

            {step === "slot" && (
              <div className="space-y-3" data-testid="slot-picker" role="group" aria-label="Choose a day and time">
                <p className="text-[13px] text-mint-muted">Next available: {nextAvailable || "none this week"} — pick a day, then tap a time to hold it.</p>
                {/* Date strip — one accent circle for the selected day */}
                <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Choose a day">
                  {slotDays.map(g => {
                    const free = g.slots.filter(s => !allTakenSlots.includes(s)).length;
                    const selected = selectedDay === g.day;
                    return (
                      <button key={g.day} type="button" disabled={free === 0} aria-pressed={selected}
                        aria-label={`${g.day}, ${g.date.toLocaleDateString("en-US", { month: "long", day: "numeric" })}${free === 0 ? ", fully booked" : `, ${free} slot${free === 1 ? "" : "s"} free`}`}
                        onClick={() => setSelectedDay(g.day)}
                        className={`flex w-[64px] shrink-0 flex-col items-center rounded-2xl border py-2.5 transition ${selected ? "border-transparent text-white" : "border-mint-border bg-white text-mint-text hover:border-brand dark:bg-slate-800"} disabled:opacity-40 disabled:hover:border-mint-border`}
                        style={selected ? { background: clientConfig.primaryColor } : undefined}>
                        <span className="text-[11px] font-semibold uppercase tracking-wide">{WEEKDAY_SHORT[g.date.getDay()]}</span>
                        <span className="text-lg font-bold leading-tight">{g.date.getDate()}</span>
                        <span className="text-[11px]">{free === 0 ? "Full" : `${free} free`}</span>
                      </button>
                    );
                  })}
                </div>
                {/* Time chips for the selected day, two per row. Every day's
                    chips stay in the DOM (hidden when not selected) so a
                    booked slot is always visibly disabled, never hidden. */}
                {slotDays.map(g => (
                  <div key={g.day} className={`grid grid-cols-2 gap-2 ${g.day === selectedDay ? "" : "hidden"}`} role="group" aria-label={`Times on ${g.day}`}>
                    {g.slots.map(s => {
                      const taken = allTakenSlots.includes(s);
                      const { time } = slotParts(s);
                      return (
                        <button key={s} type="button" disabled={taken} data-testid={`slot-${s}`}
                          aria-label={`${s}${taken ? ", already booked" : ", available"}`}
                          onClick={() => { setSlot(s); userSay(s); setStep("details"); botSay(`Great choice — ${s}. Please enter your full name and mobile phone to confirm.`); }}
                          className="min-h-[44px] rounded-full border border-mint-border bg-white px-3 py-2.5 text-sm font-semibold transition hover:border-brand disabled:line-through disabled:opacity-40 disabled:hover:border-mint-border dark:bg-slate-800">
                          {time}{taken ? " · Booked" : ""}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            {step === "details" && (
              <div className="msg-in space-y-3 rounded-2xl border border-mint-border bg-white p-4 dark:bg-slate-800" data-testid="details-form">
                <div className="text-sm font-semibold">Confirm: {service} — {slot}</div>
                <div>
                  <label htmlFor="booking-name" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Full name</label>
                  <input id="booking-name" data-testid="booking-name" value={name} onChange={e => setName(e.target.value)} placeholder="Full name e.g. Sarah Johnson" autoComplete="name" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-600 dark:bg-slate-900" />
                </div>
                <div>
                  <label htmlFor="booking-phone" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Mobile phone</label>
                  <input id="booking-phone" data-testid="booking-phone" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Mobile phone e.g. 4255550142" autoComplete="tel" inputMode="tel" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-600 dark:bg-slate-900" />
                </div>
                <p className="text-xs text-mint-muted">We&apos;ll text you a reminder 1 hour before.</p>
                {error && <div data-testid="booking-error" role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</div>}
                <button data-testid="confirm-booking" onClick={confirmBooking} className="w-full rounded-full py-3 font-semibold text-white transition hover:brightness-110 active:scale-[0.99]" style={{ background: clientConfig.primaryColor }}>Confirm Booking</button>
              </div>
            )}

            {error && step === "slot" && <div data-testid="booking-error" role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">{error}</div>}

            {confirmed && (
              <div data-testid="confirmation-card" role="status" className="msg-in rounded-2xl border-2 border-brand bg-[#E6F4F1] p-4 text-sm dark:bg-teal-500/10">
                <div className="font-bold text-[#0A5F53] dark:text-teal-300">✓ You&apos;re booked!</div>
                <div className="mt-1"><strong>{confirmed.service}</strong><br />{confirmed.slot}<br />{confirmed.name} · {confirmed.phone}<br />{clientConfig.businessName}</div>
                <p className="mt-2 text-mint-muted">A reminder text is on its way.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={icsHref(confirmed)} download="appointment.ics" className="rounded-full px-4 py-2 text-[13px] font-semibold text-white" style={{ background: clientConfig.primaryColor }}>Add to calendar</a>
                  <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clientConfig.address)}`} target="_blank" rel="noreferrer" className="rounded-full border border-mint-border bg-white px-4 py-2 text-[13px] font-semibold dark:bg-slate-800">Get directions</a>
                  <button onClick={() => { setConfirmed(null); setStep("idle"); setService(""); setSlot(""); setName(""); setPhone(""); }} className="text-sm font-semibold underline">Book another</button>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={handleSend} className="flex gap-2 border-t border-mint-border p-3">
            <label htmlFor="chat-input" className="sr-only">Message the AI assistant</label>
            <input id="chat-input" data-testid="chat-input" value={input} onChange={e => setInput(e.target.value)} placeholder="Type a message..." disabled={sending} className="min-w-0 flex-1 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm disabled:opacity-60 dark:border-slate-600 dark:bg-slate-900" />
            <button data-testid="chat-send" type="submit" disabled={sending || !input.trim()} aria-label="Send message" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50" style={{ background: clientConfig.primaryColor }}>→</button>
          </form>
          <p className="px-4 pb-3 text-xs text-mint-muted">Prefer to talk? Call <a href={`tel:${clientConfig.phone.replace(/[^0-9]/g, "")}`} className="font-semibold underline">{clientConfig.phone}</a></p>
        </section>

        {/* Services — search + category chips, then the same photo-led cards */}
        <section aria-labelledby="services-heading" className="hero-services">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="services-heading" className="font-display text-2xl font-semibold">Treatments &amp; prices</h2>
              <p className="mt-1 text-sm text-mint-muted">Every price shown up front. Tap a card to book it.</p>
            </div>
          </div>
          <div className="mt-4">
            <label htmlFor="service-search" className="sr-only">Search treatments</label>
            <input id="service-search" data-testid="service-search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search treatments… e.g. cleaning" className="w-full rounded-full border border-slate-300 bg-white px-4 py-3 text-sm dark:border-slate-600 dark:bg-slate-900" />
          </div>
          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by category">
            {CATEGORIES.map(c => (
              <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
                className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition ${category === c ? "text-white" : "border border-mint-border bg-white hover:border-brand dark:bg-[#141E1B]"}`}
                style={category === c ? { background: clientConfig.primaryColor } : undefined}>{c}</button>
            ))}
          </div>
          <div id="services" className="mt-4 grid gap-4 sm:grid-cols-2">
            {filteredServices.map(s => (
              <ServiceCard key={s.name} service={s} layout="card" note={serviceNote} testId={`service-card-${s.name}`} onSelect={(name) => startBooking(name)} />
            ))}
          </div>
          {filteredServices.length === 0 && (
            <div className="mt-4 rounded-2xl border border-mint-border bg-white p-6 text-center dark:bg-[#141E1B]">
              <p className="text-sm font-semibold">No treatments match “{query || category}”.</p>
              <p className="mt-1 text-sm text-mint-muted">Try another search, or ask the AI receptionist in the chat.</p>
              <button onClick={() => { setQuery(""); setCategory("All"); }} className="mt-3 rounded-full px-5 py-2.5 text-sm font-semibold text-white" style={{ background: clientConfig.primaryColor }}>Show all treatments</button>
            </div>
          )}
        </section>

        {/* Hero photo — real surgery, with the rating on the image itself */}
        <figure className="hero-photo relative overflow-hidden rounded-2xl bg-brand-soft dark:bg-[#141E1B]">
          <Image src={clientConfig.heroImage} alt={clientConfig.heroImageAlt} width={1200} height={600} sizes="(max-width: 1024px) 100vw, 60vw" className="h-56 w-full object-cover sm:h-64" />
          <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-4 pb-3 pt-8 text-sm text-white">A calm, modern surgery — most patients are in and out in under an hour.</figcaption>
          <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-slate-800">★ 4.9 · 900+ patients</span>
        </figure>

        {/* Reviews — decide on one screen */}
        <section aria-labelledby="reviews-heading" className="hero-reviews">
          <h2 id="reviews-heading" className="text-sm font-semibold">What patients say</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {clientConfig.reviews.map(r => (
              <figure key={r.name} className="rounded-2xl border border-mint-border bg-white p-4 shadow-sm dark:bg-[#141E1B]">
                <div className="text-sm tracking-wide text-amber-500" aria-label={`Rated ${r.stars} out of 5 stars`}>★★★★★</div>
                <blockquote className="mt-2 text-sm leading-relaxed">“{r.text}”</blockquote>
                <figcaption className="mt-2 text-xs font-semibold text-mint-muted">{r.name} · {r.service}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* How it works — compact rows on mobile, 3 cards on desktop */}
        <ol className="hero-how grid gap-2 sm:grid-cols-3 sm:gap-3">
          {["Tell the AI what you need", "Pick a time that suits you", "Get a text confirmation + reminder"].map((t, i) => (
            <li key={t} className="flex items-center gap-3 rounded-2xl border border-mint-border bg-white p-3 text-sm sm:block sm:p-4 dark:bg-[#141E1B]">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: clientConfig.primaryColor }}>{i + 1}</span>
              <span className="block font-medium sm:mt-2">{t}</span>
            </li>
          ))}
        </ol>
      </div>

      {/* Owner dashboard — full-width section below, behind owner sign-in */}
      <section id="dashboard" aria-labelledby="dashboard-heading" data-testid="owner-dashboard" className="mx-auto max-w-7xl px-4 pb-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="dashboard-heading" className="font-display text-2xl font-semibold">Owner Dashboard — Live Feed</h2>
          {authed && <button onClick={handleLogout} className="rounded-full border border-mint-border px-4 py-2 text-sm font-semibold hover:bg-white dark:hover:bg-[#141E1B]">Sign out</button>}
        </div>

        {!authed ? (
          <div className="mt-4 max-w-md rounded-2xl border border-mint-border bg-white p-6 dark:bg-[#141E1B]">
            <h3 className="text-lg font-semibold">Owner sign-in</h3>
            <p className="mt-1 text-sm text-mint-muted">Bookings are private. Only the clinic owner can see them.</p>
            {!authConfigured ? (
              <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-500/30 dark:bg-amber-500/10">Owner sign-in isn&apos;t set up yet. Set OWNER_EMAIL and OWNER_PASSWORD_HASH in the environment (see README).</p>
            ) : (
              <form data-testid="owner-login-form" onSubmit={handleLogin} className="mt-4 space-y-3">
                <div>
                  <label htmlFor="owner-email" className="mb-1 block text-xs font-semibold">Email</label>
                  <input id="owner-email" data-testid="owner-email" type="email" value={loginEmail} onChange={e => setLoginEmail(e.target.value)} autoComplete="email" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-600 dark:bg-slate-900" />
                </div>
                <div>
                  <label htmlFor="owner-password" className="mb-1 block text-xs font-semibold">Password</label>
                  <input id="owner-password" data-testid="owner-password" type="password" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} autoComplete="current-password" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-600 dark:bg-slate-900" />
                </div>
                {loginError && <p data-testid="login-error" role="alert" className="text-sm text-red-600 dark:text-red-400">{loginError}</p>}
                <button data-testid="owner-login" type="submit" disabled={loggingIn} className="w-full rounded-full py-2.5 font-semibold text-white transition hover:brightness-110 disabled:opacity-50" style={{ background: clientConfig.primaryColor }}>{loggingIn ? "Signing in…" : "Sign in"}</button>
              </form>
            )}
          </div>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {[
                { label: "Booked today", value: bookedToday, delta: "live" },
                { label: "Booked this week", value: bookedWeek, delta: "last 7 days" },
                { label: "Slots left", value: slotsLeft, delta: `of ${clientConfig.availableSlots.length}` },
              ].map(k => (
                <div key={k.label} className="rounded-2xl border border-mint-border bg-white p-5 shadow-sm dark:bg-[#141E1B]">
                  <div className="font-display text-3xl font-semibold">{k.value}</div>
                  <div className="mt-1 text-sm font-medium">{k.label}</div>
                  <div className="text-xs text-mint-muted">{k.delta}</div>
                </div>
              ))}
            </div>

            <div className="mt-4 rounded-2xl border border-mint-border bg-white p-5 shadow-sm dark:bg-[#141E1B]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">Bookings</h3>
                <span className="rounded-full bg-green-500/15 px-2 py-1 text-xs text-green-700 dark:text-green-300">● Live</span>
              </div>
              <div className="mt-4 space-y-3" data-testid="bookings-feed">
                {loadingBookings && <div className="space-y-3" aria-label="Loading bookings"><div className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" /><div className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" /></div>}
                {!loadingBookings && loadError && (
                  <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm dark:border-red-500/30 dark:bg-red-500/10">
                    <p className="text-red-600 dark:text-red-400">{loadError}</p>
                    <button onClick={loadBookings} className="mt-2 font-semibold underline">Retry</button>
                  </div>
                )}
                {!loadingBookings && !loadError && bookings.length === 0 && (
                  <div className="py-6 text-center">
                    <p data-testid="no-bookings" className="text-sm text-mint-muted">No bookings yet — book one in the chat above and it will appear here instantly.</p>
                    <button onClick={() => startBooking()} className="mt-3 rounded-full px-5 py-2.5 text-sm font-semibold text-white" style={{ background: clientConfig.primaryColor }}>Try a demo booking</button>
                  </div>
                )}
                {[...bookings].reverse().map(b => (
                  <div key={b.id} data-testid="booking-item" className="msg-in flex flex-wrap items-start justify-between gap-3 rounded-xl border border-mint-border p-4">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">{b.name} — {b.service}</div>
                      <div className="mt-1 text-xs text-mint-muted">{b.slot} · {b.phone}</div>
                      <span className="mt-2 inline-block rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800 dark:bg-green-500/15 dark:text-green-300">Confirmed</span>
                      <div className="mt-3 space-y-2" data-testid="sms-feed">
                        {b.smsLogs.map((s, i) => (
                          <div key={i} className="rounded-lg bg-mint-bg p-2.5 text-xs dark:bg-slate-900">
                            <div className="font-semibold" style={{ color: clientConfig.primaryColor }}>SMS {s.simulated ? "(Simulated)" : "(Twilio)"} → {s.recipient}</div>
                            <div className="mt-1">{s.body}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <a href={`sms:${b.phone.replace(/[^0-9]/g, "")}`} className="rounded-full border border-mint-border px-3 py-1.5 text-sm font-semibold hover:bg-mint-bg">Text</a>
                      <a href={`tel:${b.phone.replace(/[^0-9]/g, "")}`} className="rounded-full border border-mint-border px-3 py-1.5 text-sm font-semibold hover:bg-mint-bg">Call</a>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex justify-end">
                <button data-testid="reset-demo" onClick={resetDemo} className="text-sm font-semibold text-red-600 hover:underline dark:text-red-400">Reset Demo Data</button>
              </div>
            </div>
          </>
        )}
      </section>

      <footer className="border-t border-mint-border px-4 py-6 text-sm text-mint-muted">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-4">
          <span>{clientConfig.address} · {clientConfig.phone}</span>
          <span>Mon–Thu 8am–5pm · Closed Fri–Sun</span>
          <span>Demo — bookings are not real appointments. Built with Next.js.</span>
        </div>
      </footer>

      {/* Mobile bottom nav — Home / Book / Appointments / Call. Desktop
          keeps the header only; no hamburger-only nav anywhere. */}
      <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-40 border-t border-mint-border bg-white/95 backdrop-blur dark:bg-[#141E1B]/95 lg:hidden">
        <div className="grid grid-cols-4">
          <a href="#top" className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold">
            <span aria-hidden="true" className="text-base leading-none">⌂</span>Home
          </a>
          <button onClick={() => startBooking()} className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold" style={{ color: clientConfig.primaryColor }}>
            <span aria-hidden="true" className="text-base leading-none">＋</span>Book
          </button>
          <a href="#dashboard" className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold">
            <span aria-hidden="true" className="text-base leading-none">▦</span>Visits
          </a>
          <a href={`tel:${clientConfig.phone.replace(/[^0-9]/g, "")}`} className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold">
            <span aria-hidden="true" className="text-base leading-none">☎</span>Call
          </a>
        </div>
      </nav>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 lg:bottom-4">
          <div role="status" className="toast-in pointer-events-auto rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-lift dark:bg-white dark:text-slate-900">
            ✓ {toast}
          </div>
        </div>
      )}
    </main>
  );
}
