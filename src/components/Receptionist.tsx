"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { clientConfig } from "@/config/clientConfig";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { ClinicService, ClinicSettings } from "@/lib/settings";
import { clinicNow, isDayOpen, openStatus, parseHours } from "@/lib/hours";

// Rating is shown only as a sourced fact: "4.9 · 343 reviews on Google Maps".
// (Kept client-side: src/lib/settings.ts imports the server store.)
function ratingLine(s: ClinicSettings): string | null {
  if (!s.rating || !s.reviewCount || !s.ratingSource) return null;
  return `★ ${s.rating} · ${s.reviewCount} reviews on ${s.ratingSource}`;
}

type Booking = { id: string; reference: string; cancelToken: string; status: "pending" | "confirmed" | "declined"; proposedSlot?: string; service: string; slot: string; name: string; phone: string; createdAt: string; smsLogs: { to: string; recipient: string; body: string; at: string; simulated: boolean }[] };
// What the lookup endpoint returns — service/slot/status only, NEVER name/phone.
type MyBooking = { reference: string; service: string; slot: string; status: "pending" | "confirmed" | "declined"; proposedSlot?: string | null; createdAt: string };
type Msg = { role: "user" | "bot"; text: string };
type Step = "idle" | "service" | "slot" | "details" | "done";

const EMPTY_SETTINGS: ClinicSettings = { businessName: "", tagline: "", ownerName: "", phone: "", email: "", address: "", hours: "", rating: "", reviewCount: "", ratingSource: "", services: [], availableSlots: [] };
const CHIPS = ["Book an appointment", "Services", "Hours"];
const STEP_LABELS = ["Service", "Slot", "Details", "Done"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function stepIndex(step: Step): number {
  return step === "service" ? 0 : step === "slot" ? 1 : step === "details" ? 2 : step === "done" ? 3 : 0;
}

function slotParts(slot: string): { day: string; time: string } {
  const i = slot.indexOf(" ");
  return { day: slot.slice(0, i), time: slot.slice(i + 1) };
}

function displayName(s: ClinicSettings): string {
  return s.businessName || "Your Clinic";
}

/**
 * Compact service row, used ONLY inside the chat (idle quick picks and
 * the service step). No letter avatar, no BOOK pill — just the name, one
 * muted detail line, and a chevron. Rows are small so the whole picker
 * fits inside the chat log without inner-scroll cropping.
 */
function ServiceRow({ service, testId, compact, inlineDetail, onSelect }: {
  service: ClinicService;
  testId?: string;
  compact?: boolean;
  inlineDetail?: boolean;
  onSelect: (name: string) => void;
}) {
  const meta = [service.duration, service.price].filter(Boolean).join(" · ");
  const detail = meta || service.blurb || service.category || "";
  return (
    <button type="button" data-testid={testId} onClick={() => onSelect(service.name)}
      className="group flex w-full items-center gap-3 rounded-2xl border border-mint-border bg-white px-4 py-2 text-left shadow-sm transition duration-200 hover:border-brand hover:shadow-card dark:bg-[#232120] dark:hover:border-brand">
      <span className="min-w-0 flex-1">
        {inlineDetail ? (
          <span className="block truncate text-[15px] leading-snug"><span className="font-semibold">{service.name}</span>{detail && <span className="font-normal text-mint-muted"> · {detail}</span>}</span>
        ) : (
          <>
            <span className="block truncate text-[15px] font-semibold leading-snug">{service.name}</span>
            {!compact && detail && <span className="block truncate text-[13px] text-mint-muted">{detail}</span>}
          </>
        )}
      </span>
      <span aria-hidden="true" className="shrink-0 text-xl font-bold leading-none text-brand-dark transition duration-200 group-hover:translate-x-0.5 dark:text-orange-300">›</span>
    </button>
  );
}
export default function Receptionist({ view, initialSettings }: { view: "home" | "owner"; initialSettings?: ClinicSettings }) {
  const [settings, setSettings] = useState<ClinicSettings>(initialSettings ?? EMPTY_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(Boolean(initialSettings));
  const [messages, setMessages] = useState<Msg[]>([
    { role: "bot", text: "Hi! I can help you request an appointment in under a minute. How can I help?" },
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
  const [category, setCategory] = useState("All");
  const [selectedDay, setSelectedDay] = useState("");
  const [cancelMsg, setCancelMsg] = useState("");
  // The patient's OWN booking, restored from this device only: reference +
  // secret cancel token in localStorage. The public page never shows a
  // booking's name or phone — only the patient who booked can see their
  // own service/slot/reference here.
  const [myBooking, setMyBooking] = useState<MyBooking | null>(null);
  const [myBookingToken, setMyBookingToken] = useState("");
  const [myBookingError, setMyBookingError] = useState("");
  const [lookupRef, setLookupRef] = useState("");
  const [lookupMsg, setLookupMsg] = useState("");
  // Owner settings forms
  const [clinicForm, setClinicForm] = useState({ businessName: "", tagline: "", ownerName: "", phone: "", email: "", address: "", hours: "", rating: "", reviewCount: "", ratingSource: "" });
  const [newService, setNewService] = useState({ name: "", category: "", duration: "", price: "", blurb: "" });
  const [newSlot, setNewSlot] = useState("");
  const [settingsMsg, setSettingsMsg] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const chatLogRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Returns the loaded settings so callers can act on them immediately
  // (React state updates are async — a click right after page load must
  // not decide "no services" before this fetch has even returned).
  const loadSettings = useCallback(async (): Promise<ClinicSettings | null> => {
    try {
      const r = await fetch("/api/settings");
      if (!r.ok) return null;
      const d = await r.json();
      const s: ClinicSettings = d.settings || EMPTY_SETTINGS;
      setSettings(s);
      setClinicForm({ businessName: s.businessName, tagline: s.tagline, ownerName: s.ownerName, phone: s.phone, email: s.email, address: s.address, hours: s.hours, rating: s.rating, reviewCount: s.reviewCount, ratingSource: s.ratingSource });
      return s;
    } catch { /* settings stay empty — the page shows honest empty states */ return null; }
    finally { setSettingsLoaded(true); }
  }, []);
  useEffect(() => { loadSettings(); }, [loadSettings]);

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

  // Scroll only inside the chat log — never move the whole page.
  // Scroll to the NEWEST bot message so it is fully visible (top of the
  // log), not to the very bottom: the picker that follows it (services,
  // day strip, time chips) is compact enough to fit below it. selectedDay
  // is a dep because the slot grid only renders once a day is picked —
  // scrolling before that measures a too-short log and leaves scrollTop
  // at 0. One exception: never leave the END of the log below the fold.
  // If the picker after the newest message is taller than the log,
  // scrolling only to the message clips its last row (e.g. the 4:00 PM
  // slot) — so take the further of the two targets, which guarantees the
  // whole slot grid is visible without the user scrolling inside the log.
  //
  // This MUST be useLayoutEffect, not useEffect: the log's scroll
  // position has to be settled BEFORE the browser paints. With useEffect
  // the new rows paint first in a transient position and only then does
  // the log scroll — in that window the browser's click-time
  // scroll-into-view can see a row below the fold and scroll the whole
  // page to reveal it (flaky scrollY jumps). Settling synchronously
  // before paint means the rows are already in their final position
  // whenever anything interacts with them.
  useLayoutEffect(() => {
    const el = chatLogRef.current;
    if (!el) return;
    if (messages.length <= 1 && step === "idle" && !confirmed) return;
    const last = messages[messages.length - 1];
    if (last?.role === "bot") {
      const bots = el.querySelectorAll('[data-msg="bot"]');
      const lastBot = bots[bots.length - 1] as HTMLElement | undefined;
      if (lastBot) {
        // Rect-based: offsetTop is relative to the offsetParent, not the
        // log, so it can land a few px off and clip the message at the
        // log's top edge. Measure against the log's own visible rect.
        const top = lastBot.getBoundingClientRect().top - el.getBoundingClientRect().top;
        const toBot = Math.max(0, el.scrollTop + top - 12);
        el.scrollTop = Math.max(toBot, el.scrollHeight - el.clientHeight);
        return;
      }
    }
    el.scrollTop = el.scrollHeight;
  }, [messages, step, confirmed, sending, selectedDay]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const botSay = (text: string) => setMessages(m => [...m, { role: "bot", text }]);
  const userSay = (text: string) => setMessages(m => [...m, { role: "user", text }]);

  // Open-now status from the real hours + real clock (recomputed each
  // minute). If hours can't be parsed, no status is shown — never guessed.
  const [openNow, setOpenNow] = useState<{ open: boolean; label: string } | null>(null);
  useEffect(() => {
    const tick = () => setOpenNow(openStatus(settings.hours));
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, [settings.hours]);

  // Restore the patient's own booking (this device only) after a reload:
  // the reference + secret token live in localStorage, and the lookup
  // endpoint returns service/slot/status only — no name or phone.
  useEffect(() => {
    try {
      const raw = localStorage.getItem("myBooking");
      if (!raw) return;
      const saved = JSON.parse(raw) as { reference: string; token: string };
      if (!saved?.reference || !saved?.token) return;
      setMyBookingToken(saved.token);
      void fetch(`/api/bookings/lookup?reference=${encodeURIComponent(saved.reference)}`)
        .then(r => (r.ok ? r.json() : null))
        .then(d => {
          if (d?.booking) setMyBooking(d.booking);
          else localStorage.removeItem("myBooking"); // booking gone — drop the stale reference
        })
        .catch(() => { /* lookup offline — booking card stays hidden */ });
    } catch { /* localStorage unavailable */ }
  }, []);

  async function lookupBooking(e?: React.FormEvent) {
    e?.preventDefault();
    setLookupMsg("");
    const ref = lookupRef.trim().toUpperCase();
    if (!ref) return;
    try {
      const r = await fetch(`/api/bookings/lookup?reference=${encodeURIComponent(ref)}`);
      const d = await r.json();
      if (!r.ok) { setLookupMsg(d.error || "Booking not found."); return; }
      setMyBooking(d.booking);
      setLookupMsg("");
    } catch {
      setLookupMsg("Couldn't reach the booking service. Please try again.");
    }
  }

  async function cancelMyBooking() {
    if (!myBooking) return;
    setCancelMsg("");
    try {
      const r = await fetch("/api/bookings/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference: myBooking.reference, token: myBookingToken }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setCancelMsg(d.error || "Couldn't cancel this booking."); return; }
      try { localStorage.removeItem("myBooking"); } catch { /* ignore */ }
      setMyBooking(null); setMyBookingToken("");
      setConfirmed(null); setStep("idle"); setService(""); setSlot(""); setName(""); setPhone(""); setError("");
      setToast("Appointment cancelled");
      await loadTakenSlots();
    } catch {
      setCancelMsg("Couldn't reach the booking service. Please try again.");
    }
  }

  async function cancelOwnerBooking(reference: string, token: string) {
    const r = await fetch("/api/bookings/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference, token }) });
    if (r.ok) await loadBookings();
  }

  // Owner confirms/declines a request (after calling the patient), and can
  // suggest another time. Requests start "pending" — never confirmed by
  // the app itself.
  const [proposeFor, setProposeFor] = useState("");
  const [proposeTime, setProposeTime] = useState("");
  async function setBookingStatus(reference: string, status: "confirmed" | "declined", proposedSlot?: string) {
    const r = await fetch("/api/bookings/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference, status, proposedSlot: proposedSlot || "" }) });
    if (r.ok) { setProposeFor(""); setProposeTime(""); await loadBookings(); }
  }

  function statusPill(status: string): { label: string; cls: string } {
    if (status === "confirmed") return { label: "Confirmed", cls: "bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300" };
    if (status === "declined") return { label: "Declined", cls: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300" };
    return { label: "Pending confirmation", cls: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" };
  }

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

  async function startBooking(presetService?: string) {
    setError(""); setConfirmed(null); setCancelMsg("");
    // If the settings fetch hasn't returned yet, wait for it — a tap in
    // the first second after load must not conclude "no services" when
    // the clinic does have services.
    let svcList = settings.services;
    if (!settingsLoaded) {
      const loaded = await loadSettings();
      svcList = loaded?.services || [];
    }
    if (svcList.length === 0) {
      botSay("No services have been added yet, so I can't take a booking request right now. The clinic owner can add services from the Owner Dashboard.");
      return;
    }
    if (presetService) { setService(presetService); setStep("slot"); botSay(`Got it — ${presetService}. Please pick a preferred day and time — the clinic will call you to confirm it:`); }
    else { setStep("service"); botSay("Great, let's book you in. Which service do you need?"); }
    // Only scroll the page if the widget is actually outside the viewport.
    // When it is already fully in view (the normal desktop case), a
    // scrollIntoView here would move the page for no reason — tapping
    // "Book an appointment" must never scroll the page.
    const widget = document.getElementById("chat-widget");
    if (widget) {
      const r = widget.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) {
        widget.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }

  // One visible Back button in the stepper — the flow is always
  // reversible: service → idle, slot → service, details → slot,
  // done → idle (clears the finished request view).
  function goBack() {
    if (step === "service") setStep("idle");
    else if (step === "slot") { setStep("service"); setSlot(""); }
    else if (step === "details") setStep("slot");
    else if (step === "done") { setConfirmed(null); setStep("idle"); setService(""); setSlot(""); setName(""); setPhone(""); setError(""); }
  }

  async function handleChip(chip: string) {
    userSay(chip);
    if (chip === "Book an appointment") return startBooking();
    await askBot(chip);
  }

  async function handleSend(e?: React.FormEvent) {
    e?.preventDefault();
    const text = input.trim(); if (!text || sending) return;
    setInput(""); userSay(text);
    if (/book|appointment|schedule/i.test(text)) return startBooking();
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
      // Keep the reference + secret cancel token on THIS device only, so
      // the patient can find/cancel their request after a reload. The
      // public page never shows the request's name or phone.
      try { localStorage.setItem("myBooking", JSON.stringify({ reference: d.booking.reference, token: d.booking.cancelToken })); } catch { /* ignore */ }
      setMyBookingToken(d.booking.cancelToken);
      setMyBooking({ reference: d.booking.reference, service: d.booking.service, slot: d.booking.slot, status: d.booking.status || "pending", proposedSlot: d.booking.proposedSlot || null, createdAt: d.booking.createdAt });
      setToast("Request received — the clinic will call you to confirm");
      await loadTakenSlots();
      botSay(`Request received! The clinic will call you to confirm your time for ${service} on ${slot}. Your reference is ${d.booking.reference} — save it to find or cancel your request.`);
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
    setBookings([]); setConfirmed(null); setStep("idle"); setService(""); setSlot(""); setName(""); setPhone(""); setError(""); setToast(null); setCancelMsg("");
    try { localStorage.removeItem("myBooking"); } catch { /* ignore */ }
    setMyBooking(null); setMyBookingToken("");
    setMessages([{ role: "bot", text: "Hi! I can help you request an appointment in under a minute. How can I help?" }]);
  }

  // --- Owner settings actions (dashboard only, owner session required) ---
  async function saveClinic(e: React.FormEvent) {
    e.preventDefault();
    setSettingsMsg(""); setSavingSettings(true);
    try {
      const r = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(clinicForm) });
      const d = await r.json();
      if (!r.ok) { setSettingsMsg(d.error || "Couldn't save clinic details."); return; }
      setSettings(d.settings); setSettingsMsg("Clinic details saved.");
    } catch { setSettingsMsg("Couldn't save clinic details."); }
    finally { setSavingSettings(false); }
  }

  async function addService(e: React.FormEvent) {
    e.preventDefault();
    setSettingsMsg("");
    try {
      const r = await fetch("/api/settings/services", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(newService) });
      const d = await r.json();
      if (!r.ok) { setSettingsMsg(d.error || "Couldn't add the service."); return; }
      setNewService({ name: "", category: "", duration: "", price: "", blurb: "" });
      setSettingsMsg(`Service "${d.service.name}" added.`);
      await loadSettings();
    } catch { setSettingsMsg("Couldn't add the service."); }
  }

  async function deleteService(id: string, svcName: string) {
    const r = await fetch(`/api/settings/services?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!r.ok) return;
    setSettingsMsg(`Service "${svcName}" removed.`);
    await loadSettings();
  }

  async function addSlot(e: React.FormEvent) {
    e.preventDefault();
    setSettingsMsg("");
    try {
      const r = await fetch("/api/settings/slots", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slot: newSlot }) });
      const d = await r.json();
      if (!r.ok) { setSettingsMsg(d.error || "Couldn't add the slot."); return; }
      setNewSlot("");
      setSettingsMsg(`Slot "${d.slot}" added.`);
      await loadSettings();
    } catch { setSettingsMsg("Couldn't add the slot."); }
  }

  async function deleteSlot(slotLabel: string) {
    const r = await fetch(`/api/settings/slots?slot=${encodeURIComponent(slotLabel)}`, { method: "DELETE" });
    if (!r.ok) return;
    setSettingsMsg(`Slot "${slotLabel}" removed.`);
    await loadSettings();
  }

  const currentStep = stepIndex(step);
  const today = new Date().toDateString();
  const bookedToday = bookings.filter(b => new Date(b.createdAt).toDateString() === today).length;
  const weekStart = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const bookedWeek = bookings.filter(b => new Date(b.createdAt).getTime() >= weekStart).length;
  const pendingCount = bookings.filter(b => (b.status || "pending") === "pending").length;

  // --- Calendar: group the owner's slots by weekday, each with its next
  // real calendar date, so the slot step is a date strip + time chips.
  // A day the clinic is CLOSED never gets a chip — even if a slot for
  // that day somehow sits in the owner's slot list, the picker must not
  // offer it (the booking API refuses it too). If the hours text cannot
  // be parsed, fall back to showing every day that has slots — never
  // guess which days are closed. ---
  const slotDays = useMemo(() => {
    const groups: { day: string; date: Date; slots: string[] }[] = [];
    const now = clinicNow();
    const hours = parseHours(settings.hours);
    for (const s of settings.availableSlots) {
      const { day } = slotParts(s);
      if (hours && !isDayOpen(hours, WEEKDAYS.indexOf(day))) continue;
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
  }, [settings.availableSlots, settings.hours]);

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

  const categories = useMemo(() => {
    const cats = Array.from(new Set(settings.services.map(s => s.category)));
    return ["All", ...cats];
  }, [settings.services]);
  useEffect(() => {
    if (category !== "All" && !categories.includes(category)) setCategory("All");
  }, [categories, category]);

  const filteredServices = settings.services.filter(s => {
    const q = query.trim().toLowerCase();
    const matchesQuery = !q || s.name.toLowerCase().includes(q) || s.blurb.toLowerCase().includes(q);
    const matchesCategory = category === "All" || s.category === category;
    return matchesQuery && matchesCategory;
  });

  // "My booking" — the patient's OWN booking on this device only
  // (reference + secret token). Never shown publicly, never with name/phone.
  const slotOrder = (slotLabel: string) => {
    const i = settings.availableSlots.indexOf(slotLabel);
    return i === -1 ? 99 : i;
  };

  function slotDate(slotLabel: string): Date | null {
    const { day, time } = slotParts(slotLabel);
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

  function serviceDurationMinutes(svcName: string): number {
    const svc = settings.services.find(s => s.name === svcName);
    const m = svc?.duration.match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 30;
  }

  function icsHref(b: Booking): string {
    const start = slotDate(b.slot);
    if (!start) return "#";
    const end = new Date(start.getTime() + serviceDurationMinutes(b.service) * 60000);
    const fmt = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}00`;
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", `UID:${b.id}@receptionist`, `DTSTART:${fmt(start)}`, `DTEND:${fmt(end)}`, `SUMMARY:${b.service} — ${displayName(settings)}`, ...(settings.address ? [`LOCATION:${settings.address}`] : []), "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    return `data:text/calendar;charset=utf8,${encodeURIComponent(ics)}`;
  }

  const clinicName = displayName(settings);
  const rating = ratingLine(settings);

  return (
    <main id="top" className="min-h-screen bg-mint-bg pb-24 text-[15px] leading-relaxed text-mint-text transition-colors dark:bg-[#171715] dark:text-[#F5F4F2] lg:pb-8" style={{ "--brand": clientConfig.primaryColor } as unknown as CSSProperties}>
      <a href="#chat-widget" className="skip-link">Skip to chat</a>
      <p data-testid="demo-notice" className="bg-[#262626] px-4 py-1.5 text-center text-[13px] font-medium text-white">
        Concept demo, not the clinic&apos;s website. Requests don&apos;t reach the clinic.
      </p>

      {/* Utility bar — only facts the owner entered (or verified defaults):
          real hours + real open/closed status from the real clock. */}
      <div className="border-b border-mint-border bg-brand-soft/70 px-4 py-2 text-xs font-medium dark:border-white/10 dark:bg-[#232120] sm:text-[13px]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <span className="flex min-w-0 items-center truncate">{openNow ? <><span className={`mr-2 inline-block h-2 w-2 shrink-0 rounded-full ${openNow.open ? "bg-green-500 dot-live" : "bg-red-500"}`} aria-hidden="true" /><span className="truncate">{openNow.label}</span></> : settings.hours ? settings.hours : "Opening hours not set yet"}</span>
          {settings.phone && <a href={`tel:${settings.phone.replace(/[^0-9]/g, "")}`} className="shrink-0 whitespace-nowrap font-semibold hover:underline">{settings.phone}</a>}
        </div>
      </div>

      {/* Header — sticky glass, tooth mark + Fraunces wordmark, one Book pill */}
      <header className="sticky top-0 z-10 border-b border-mint-border bg-white/85 backdrop-blur-md dark:bg-[#232120]/85">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2.5 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <a href="/" aria-label="Home" className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white shadow-sm" style={{ background: clientConfig.primaryColor }}>🦷</span>
              <span className="min-w-0">
                <span className="block truncate font-display text-[17px] font-semibold leading-tight sm:text-[21px]">{clinicName}</span>
                {settings.tagline ? (
                  <span className="hidden truncate text-xs text-mint-muted sm:block">{settings.tagline}</span>
                ) : (
                  <span className="hidden truncate text-xs text-mint-muted sm:block">Family Dentistry · Lake Stevens, WA</span>
                )}
              </span>
            </a>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {settings.address && <span className="hidden text-sm text-mint-muted lg:block">{settings.address}</span>}
            {view === "home" ? (
              <a href="/owner" className="hidden whitespace-nowrap rounded-full border border-mint-border bg-white px-3.5 py-2 text-[13px] font-semibold transition hover:border-brand hover:text-brand-dark dark:bg-transparent sm:inline-block sm:text-sm">Owner</a>
            ) : (
              <a href="/" className="hidden whitespace-nowrap rounded-full border border-mint-border bg-white px-3.5 py-2 text-[13px] font-semibold transition hover:border-brand hover:text-brand-dark dark:bg-transparent sm:inline-block sm:text-sm">Home</a>
            )}
            <ThemeToggle />
            {view === "home" && <button onClick={() => startBooking()} className="whitespace-nowrap rounded-full px-4 py-2.5 text-[13px] font-bold uppercase tracking-wide text-white shadow-sm transition duration-200 hover:-translate-y-px hover:brightness-110 active:scale-[0.98] sm:px-5 sm:text-sm" style={{ background: clientConfig.primaryColor }}><span className="sm:hidden">Book</span><span className="hidden sm:inline">Book online</span></button>}
          </div>
        </div>
      </header>

      {view === "home" && (
      <>
      {/* Page grid: mobile order is intro → chat → services → how it works
          → what to bring. Desktop is the 7:5 grid with the booking widget
          in the LEFT column (sticky) and intro + services + steps in the
          right column — the booking action leads, the info supports it. */}
      <div className="hero-grid mx-auto max-w-7xl px-4 py-3 sm:py-10">
        <section aria-labelledby="hero-heading" className="hero-intro flex flex-col justify-center">
          <span className="self-start rounded-full bg-brand-soft px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-dark dark:bg-brand/20 dark:text-orange-300">Welcome · Book online</span>
          <h1 id="hero-heading" className="mt-3 font-display text-[24px] font-semibold leading-[1.12] tracking-tight sm:mt-5 sm:text-4xl lg:text-[40px]"><span className="sm:hidden">Request an appointment in <em className="text-brand-dark dark:text-orange-300">under a minute.</em></span><span className="hidden sm:inline">Request an appointment in <em className="text-brand-dark dark:text-orange-300">under a minute</em> — even after hours.</span></h1>
          <p className="mt-3 hidden max-w-xl text-[16px] leading-relaxed text-mint-muted sm:block">Chat with our AI receptionist and pick a time that suits you.{settings.ownerName ? ` Owned by ${settings.ownerName}.` : ""}</p>
          {rating && <p className="mt-3 hidden items-center gap-2 text-sm font-semibold sm:flex"><span aria-hidden="true" className="tracking-wide text-brand">★★★★★</span>{rating}</p>}

          {/* Hidden on phones: the chat sits directly below and the fixed
              bottom nav already has a Book button — showing a second big
              CTA here pushes the chat input below the fold. */}
          <div className="mt-4 hidden gap-3 sm:mt-6 sm:flex sm:flex-row sm:items-center">
            <button onClick={() => startBooking()} className="w-full rounded-full py-3.5 text-[15px] font-bold uppercase tracking-wide text-white shadow-card transition duration-200 hover:-translate-y-px hover:brightness-110 active:scale-[0.99] sm:w-auto sm:px-8" style={{ background: clientConfig.primaryColor }}>Schedule your visit</button>
            {settings.phone && <a href={`tel:${settings.phone.replace(/[^0-9]/g, "")}`} className="hidden items-center justify-center gap-2 rounded-full border border-mint-border bg-white px-6 py-3.5 text-[15px] font-semibold transition hover:border-brand hover:text-brand-dark dark:bg-transparent sm:inline-flex">Call {settings.phone}</a>}
          </div>
          <p className="mt-3 hidden text-[13px] leading-relaxed text-mint-muted sm:block"><span className="sm:hidden">The clinic calls you to confirm your time.</span><span className="hidden sm:inline">{settingsLoaded && settings.services.length === 0 ? "No services have been added yet — the clinic owner can add them from the Owner Dashboard." : "Request a time that suits you — the clinic calls you to confirm it."}</span></p>
        </section>

        {/* Chat panel — fixed height, internal scroll only. The page never
            scrolls to use the chat: header + chips + message log (flex-1,
            internal scroll) + input pinned at the panel bottom. Height is
            dvh-based so mobile browser chrome never crops it. */}
        <section id="chat-widget" data-testid="chat-widget" aria-label="AI assistant chat" className="hero-chat flex h-[calc(100dvh-21.75rem)] min-h-[360px] flex-col overflow-hidden rounded-[20px] border border-mint-border bg-white shadow-lift dark:bg-[#232120] sm:h-[min(620px,calc(100dvh-12.5rem))] lg:sticky lg:top-24 lg:h-[calc(100dvh-11.5rem)]">
          {/* Compact header: clinic name, Online status + real open/closed
              status, and a Call link that is always visible (no more
              "Prefer to talk?" line cut off at the panel bottom). */}
          <div className="shrink-0 px-4 py-3 text-white" style={{ background: `linear-gradient(135deg, ${clientConfig.primaryColor}, ${clientConfig.accentColor})` }}>
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/95 text-base shadow-sm" style={{ color: clientConfig.primaryColor }}>🦷</span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-[16px] font-semibold leading-tight">{clinicName}</div>
                <div className="flex items-center gap-1.5 truncate text-[12px] leading-snug text-white/90">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-green-300 dot-live" aria-hidden="true" />
                  <span className="truncate">{openNow ? openNow.label : "Online"}</span>
                </div>
              </div>
              {settings.phone && <a data-testid="chat-call-link" href={`tel:${settings.phone.replace(/[^0-9]/g, "")}`} className="shrink-0 rounded-full bg-white/15 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/25">☎ Call</a>}
            </div>
          </div>

          {/* Quick replies: ONE horizontal scrollable row, never wrapping
              into uneven rows. Shown only before a booking starts. */}
          {step === "idle" && !confirmed && (
            <div className="no-scrollbar flex shrink-0 flex-nowrap gap-2 overflow-x-auto border-b border-mint-border bg-mint-bg px-4 py-2.5 dark:bg-[#171715]" role="group" aria-label="Quick replies">
              {CHIPS.map(c => <button key={c} onClick={() => handleChip(c)} disabled={sending} className="shrink-0 whitespace-nowrap rounded-full border border-brand/50 bg-white px-3.5 py-2 text-[13px] font-semibold text-brand-dark shadow-sm transition duration-200 hover:bg-brand hover:text-white disabled:opacity-50 dark:border-brand/40 dark:bg-[#232120] dark:text-orange-300">{c}</button>)}
            </div>
          )}

          {/* Compact stepper: Back button + "Step N of 4" + segment bar.
              One row, always visible during a booking, so the user can see
              where they are and go back at any point. */}
          {step !== "idle" && (
            <div className="flex shrink-0 items-center gap-3 border-b border-mint-border bg-white px-4 py-2.5 dark:bg-[#232120]">
              <button type="button" data-testid="chat-back" onClick={goBack} className="shrink-0 rounded-full border border-mint-border px-3 py-1.5 text-[13px] font-semibold text-mint-text transition hover:border-brand hover:text-brand-dark dark:text-white">← Back</button>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-mint-text dark:text-white">Step {currentStep + 1} of 4 · {STEP_LABELS[currentStep]}</div>
                <div className="mt-1.5 flex gap-1" aria-hidden="true">
                  {STEP_LABELS.map((label, i) => (
                    <span key={label} className={`h-1 flex-1 rounded-full ${i <= currentStep ? "" : "bg-slate-200 dark:bg-white/15"}`} style={i <= currentStep ? { background: clientConfig.primaryColor } : undefined} />
                  ))}
                </div>
              </div>
            </div>
          )}

          <div ref={chatLogRef} role="log" aria-live="polite" aria-label="Chat conversation" className="chat-scroll min-h-0 flex-1 space-y-3 overflow-y-auto bg-mint-bg p-4 dark:bg-[#171715]">
            {messages.map((m, i) => (
              <div key={i} data-msg={m.role} className={`msg-in max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "ml-auto rounded-br-md text-white shadow-sm" : "rounded-bl-md border border-mint-border bg-white shadow-sm dark:border-white/10 dark:bg-[#232120]"}`} style={m.role === "user" ? { background: clientConfig.primaryColor } : undefined}>{m.text}</div>
            ))}

            {sending && (
              <div role="status" aria-label="Assistant is typing" className="msg-in flex max-w-[85%] items-center gap-1.5 rounded-2xl rounded-bl-md border border-mint-border bg-white px-4 py-3 text-sm shadow-sm dark:border-white/10 dark:bg-[#232120]">
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
                <span className="sr-only">Assistant is typing</span>
              </div>
            )}

            {/* Idle: compact service rows (not giant cards) — the whole
                list fits in the log without cropping. */}
            {step === "idle" && !confirmed && settings.services.length > 0 && (
              <div className="space-y-2 pt-1" data-testid="idle-picks">
                <p className="text-xs font-semibold uppercase tracking-wider text-mint-muted">Tap a service to book</p>
                {settings.services.map(s => (
                  <ServiceRow key={s.id} service={s} compact testId={`idle-service-${s.name}`} onSelect={(name) => startBooking(name)} />
                ))}
              </div>
            )}

            {step === "service" && (
              <div className="space-y-2" data-testid="service-picker" role="group" aria-label="Choose a service">
                <p className="text-[13px] text-mint-muted">Pick a service first — then choose a day and time.</p>
                {settings.services.map(s => (
                  <ServiceRow key={s.id} service={s} inlineDetail testId={`service-${s.name}`} onSelect={(name) => { setService(name); userSay(name); setStep("slot"); const picked = settings.services.find(x => x.name === name); botSay(`Perfect — ${name}${picked?.duration || picked?.price ? ` (${[picked?.duration, picked?.price].filter(Boolean).join(", ")})` : ""}. Pick a day, then a time:`); }} />
                ))}
              </div>
            )}

            {step === "slot" && (
              <div className="space-y-2" data-testid="slot-picker" role="group" aria-label="Choose a day and time">
                {slotDays.length === 0 ? (
                  <p className="text-[13px] text-mint-muted">No appointment times have been added yet — the clinic owner can add times from the Owner Dashboard.</p>
                ) : (
                  <>
                    <p className="text-[13px] text-mint-muted">Pick a day, then a preferred time — the clinic will call you to confirm it.</p>
                    <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Choose a day">
                      {slotDays.map(g => {
                        const free = g.slots.filter(s => !allTakenSlots.includes(s)).length;
                        const selected = selectedDay === g.day;
                        return (
                          <button key={g.day} type="button" disabled={free === 0} aria-pressed={selected}
                            aria-label={`${g.day}, ${g.date.toLocaleDateString("en-US", { month: "long", day: "numeric" })}${free === 0 ? ", fully booked" : `, ${free} slot${free === 1 ? "" : "s"} free`}`}
                            onClick={() => setSelectedDay(g.day)}
                            className={`flex w-[76px] shrink-0 flex-col items-center rounded-2xl border py-2 transition duration-200 ${selected ? "border-transparent text-white shadow-sm" : "border-mint-border bg-white text-mint-text hover:border-brand dark:border-white/10 dark:bg-[#232120]"} disabled:opacity-40 disabled:hover:border-mint-border`}
                            style={selected ? { background: clientConfig.primaryColor } : undefined}>
                            <span className="text-[11px] font-bold uppercase tracking-wide">{WEEKDAY_SHORT[g.date.getDay()]}</span>
                            <span className="font-display text-[17px] font-semibold leading-tight">{g.date.getDate()} {g.date.toLocaleDateString("en-US", { month: "short" })}</span>
                            <span className="text-[11px] font-medium">{free === 0 ? "Full" : `${free} free`}</span>
                          </button>
                        );
                      })}
                    </div>
                    {/* Closed days, derived from the slots the owner actually
                        offers — never guessed. Patients see why a day is missing.
                        Listed Monday-first so the week reads naturally. */}
                    {slotDays.length > 0 && WEEKDAYS.filter(d => !slotDays.some(g => g.day === d)).length > 0 && (
                      <p data-testid="closed-days-note" className="text-[12px] leading-relaxed text-mint-muted">No appointments on {WEEKDAYS.filter(d => !slotDays.some(g => g.day === d)).sort((a, b) => ((WEEKDAYS.indexOf(a) + 6) % 7) - ((WEEKDAYS.indexOf(b) + 6) % 7)).join(", ")} — the clinic is closed those days.</p>
                    )}
                    {slotDays.map(g => (
                      <div key={g.day} className={`grid grid-cols-2 gap-2 lg:grid-cols-3 ${g.day === selectedDay ? "" : "hidden"}`} role="group" aria-label={`Times on ${g.day}`}>
                        {g.slots.map(s => {
                          const taken = allTakenSlots.includes(s);
                          const { time } = slotParts(s);
                          return (
                            <button key={s} type="button" disabled={taken} data-testid={`slot-${s}`}
                              aria-label={`${s}${taken ? ", already booked" : ", available"}`}
                              onClick={() => { setSlot(s); userSay(s); setStep("details"); botSay(`Great choice — ${s}. Please enter your full name and mobile phone to confirm.`); }}
                              className="min-h-[40px] rounded-full border border-mint-border bg-white px-3 py-2 text-sm font-semibold shadow-sm transition duration-200 hover:border-brand hover:text-brand-dark disabled:line-through disabled:opacity-40 disabled:hover:border-mint-border disabled:hover:text-mint-text dark:border-white/10 dark:bg-[#232120]">
                              {time}{taken ? " · Requested" : ""}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {step === "details" && (
              <div className="msg-in space-y-3 rounded-3xl border border-mint-border bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#232120]" data-testid="details-form">
                <div className="font-display text-[17px] font-semibold leading-snug">Confirm: {service} — {slot}</div>
                <div>
                  <label htmlFor="booking-name" className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">Full name</label>
                  <input id="booking-name" data-testid="booking-name" value={name} onChange={e => setName(e.target.value)} placeholder="Full name" autoComplete="name" className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 dark:border-white/15 dark:bg-[#171715]" />
                </div>
                <div>
                  <label htmlFor="booking-phone" className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">Mobile phone</label>
                  <input id="booking-phone" data-testid="booking-phone" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Mobile phone" autoComplete="tel" inputMode="tel" className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 dark:border-white/15 dark:bg-[#171715]" />
                </div>
                <p className="text-xs leading-relaxed text-mint-muted">This sends a booking request — the clinic will call you to confirm your time.</p>
                {error && <div data-testid="booking-error" role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{error}</div>}
                <button data-testid="confirm-booking" onClick={confirmBooking} className="w-full rounded-full py-3.5 font-bold uppercase tracking-wide text-white shadow-sm transition duration-200 hover:brightness-110 active:scale-[0.99]" style={{ background: clientConfig.primaryColor }}>Send booking request</button>
              </div>
            )}

            {error && step === "slot" && <div data-testid="booking-error" role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">{error}</div>}

            {confirmed && (
              <div data-testid="confirmation-card" role="status" className="msg-in rounded-3xl border-2 border-brand bg-[#DFF2E9] p-5 text-sm shadow-sm dark:bg-orange-500/10">
                <div className="flex items-center gap-2.5">
                  <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base font-bold text-white" style={{ background: clientConfig.primaryColor }}>✓</span>
                  <span className="font-display text-[18px] font-semibold text-[#B85C14] dark:text-orange-300">Request received</span>
                </div>
                <div className="mt-3 leading-relaxed"><strong>{confirmed.service}</strong><br />{confirmed.slot}<br />{clinicName}</div>
                <p className="mt-2 leading-relaxed">The clinic will call you to confirm your time.</p>
                <p className="mt-3 flex flex-wrap items-center gap-2 font-semibold">Reference ID: <span data-testid="booking-reference" className="rounded-lg bg-white/80 px-2 py-1 font-mono tracking-wide dark:bg-black/20">{confirmed.reference}</span>
                  <button type="button" onClick={() => { try { navigator.clipboard?.writeText(confirmed.reference); } catch { /* clipboard unavailable */ } setToast("Reference copied"); }} className="rounded-full border border-mint-border bg-white px-3 py-1 text-xs font-bold uppercase tracking-wide transition hover:border-brand dark:bg-[#232120]">Copy</button>
                </p>
                <p className="mt-2 text-[13px] leading-relaxed text-mint-muted">Save this reference — it&apos;s how you find or cancel your request. No text message was sent.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <a href={icsHref(confirmed)} download="appointment.ics" className="rounded-full px-4 py-2.5 text-[13px] font-semibold text-white shadow-sm transition duration-200 hover:brightness-110" style={{ background: clientConfig.primaryColor }}>Add to calendar</a>
                  {settings.address && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings.address)}`} target="_blank" rel="noreferrer" className="rounded-full border border-mint-border bg-white px-4 py-2.5 text-[13px] font-semibold transition hover:border-brand dark:bg-[#232120]">Get directions</a>}
                  <button onClick={() => { setConfirmed(null); setStep("idle"); setService(""); setSlot(""); setName(""); setPhone(""); }} className="px-2 py-2.5 text-sm font-semibold underline">Book another</button>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input footer — pinned at the panel bottom (shrink-0, inside
              the fixed-height flex column, so it can never be cropped or
              pushed below the fold). Labelled Send button, not a tiny
              arrow. The Call link lives in the chat header. */}
          <div className="shrink-0 border-t border-mint-border bg-white p-3 dark:bg-[#232120]">
            <form onSubmit={handleSend} className="flex items-center gap-2">
              <label htmlFor="chat-input" className="sr-only">Message the AI assistant</label>
              <input id="chat-input" data-testid="chat-input" value={input} onChange={e => setInput(e.target.value)} placeholder="Type a message..." disabled={sending} className="min-w-0 flex-1 rounded-full border border-slate-300 bg-white px-4 py-3 text-sm transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:opacity-60 dark:border-white/15 dark:bg-[#171715]" />
              <button data-testid="chat-send" type="submit" disabled={sending || !input.trim()} className="flex h-11 shrink-0 items-center justify-center rounded-full px-5 text-sm font-bold text-white shadow-sm transition duration-200 hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed" style={{ background: sending || !input.trim() ? "#B85C14" : clientConfig.primaryColor }}>Send</button>
            </form>
          </div>
        </section>

        {/* My booking — the patient's OWN booking on this device only.
            It sits AFTER the chat in the DOM (own grid row, right column
            on desktop, directly below the chat on mobile) so it can never
            push the chat widget down when a booking completes — on mobile
            the card appearing above the chat used to shove the whole
            widget below the fold. Shows service, slot and reference ONLY
            — never a name or phone, and only to the device that booked it. */}
        {myBooking && (
          <section aria-label="Your booking" className="hero-booking">
            <div data-testid="my-booking-card" className="rounded-3xl border border-mint-border bg-white p-5 shadow-card dark:bg-[#232120]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-mint-muted">Your booking</div>
                  <div className="mt-1.5 font-display text-[19px] font-semibold leading-snug">{myBooking.service}</div>
                  <div className="mt-0.5 text-sm text-mint-muted">{myBooking.slot} · {clinicName}</div>
                  <div className="mt-1.5 text-sm text-mint-muted">Reference: <span className="font-mono font-semibold tracking-wide text-mint-text dark:text-white">{myBooking.reference}</span></div>
                  {myBooking.proposedSlot && <div className="mt-0.5 text-sm">Clinic suggested another time: <span className="font-semibold">{myBooking.proposedSlot}</span></div>}
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${statusPill(myBooking.status).cls}`}>{statusPill(myBooking.status).label}</span>
              </div>
              <div className="mt-4 flex gap-2">
                <button onClick={() => startBooking(myBooking.service)} className="rounded-full px-5 py-2.5 text-sm font-semibold text-white transition duration-200 hover:brightness-110" style={{ background: clientConfig.primaryColor }}>Reschedule</button>
                <button onClick={cancelMyBooking} className="rounded-full border border-mint-border bg-white px-5 py-2.5 text-sm font-semibold transition hover:border-brand dark:bg-transparent">Cancel</button>
              </div>
              {cancelMsg && <p role="alert" className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{cancelMsg}</p>}
            </div>
          </section>
        )}

        {/* Services — search + category chips, then the owner's services as
            compact rows (same rows as the chat picker — one service UI,
            no giant cards). Tap a row to book it. Empty until the owner
            adds a service. */}
        <section aria-labelledby="services-heading" className="hero-services">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-dark dark:text-orange-300">Treatments</p>
              <h2 id="services-heading" className="mt-1 font-display text-[28px] font-semibold leading-tight">Services</h2>
              <p className="mt-1 text-sm text-mint-muted">Tap a service to book it. Prices and durations are shown only when the clinic sets them.</p>
            </div>
          </div>
          {settings.services.length === 0 ? (
            <div data-testid="no-services" className="mt-5 rounded-3xl border border-dashed border-mint-border bg-white p-8 text-center shadow-sm dark:bg-[#232120]">
              <p className="font-display text-lg font-semibold">No services have been added yet.</p>
              <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-mint-muted">The clinic owner can add services — name, duration and price — from the Owner Dashboard. Nothing is listed here until then.</p>
            </div>
          ) : (
            <>
              <div className="mt-5">
                <label htmlFor="service-search" className="sr-only">Search services</label>
                <input id="service-search" data-testid="service-search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search services…" className="w-full rounded-full border border-slate-300 bg-white px-5 py-3 text-sm shadow-sm transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 dark:border-white/15 dark:bg-[#232120]" />
              </div>
              <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by category">
                {categories.map(c => (
                  <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
                    className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold shadow-sm transition duration-200 ${category === c ? "text-white" : "border border-mint-border bg-white hover:border-brand dark:border-white/10 dark:bg-[#232120]"}`}
                    style={category === c ? { background: clientConfig.primaryColor } : undefined}>{c}</button>
                ))}
              </div>
              <div id="services" className="mt-5 space-y-2">
                {filteredServices.map(s => (
                  <ServiceRow key={s.id} service={s} testId={`service-row-${s.name}`} onSelect={(name) => startBooking(name)} />
                ))}
              </div>
              {filteredServices.length === 0 && (
                <div className="mt-5 rounded-3xl border border-mint-border bg-white p-8 text-center shadow-sm dark:bg-[#232120]">
                  <p className="font-display text-lg font-semibold">No services match “{query || category}”.</p>
                  <p className="mt-1 text-sm text-mint-muted">Try another search, or ask the AI receptionist in the chat.</p>
                  <button onClick={() => { setQuery(""); setCategory("All"); }} className="mt-4 rounded-full px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition duration-200 hover:brightness-110" style={{ background: clientConfig.primaryColor }}>Show all services</button>
                </div>
              )}
            </>
          )}
        </section>

        {/* How it works — three steps, stacked in the right column on
            desktop (a 3-across row is too cramped at 5fr) and stacked on
            mobile too: one simple vertical list. */}
        <ol className="hero-how flex flex-col gap-3">
          {["Tell the AI what you need", "Pick a preferred time", "Your request is sent — the clinic calls you to confirm your time"].map((t, i) => (
            <li key={t} className="flex items-start gap-3.5 rounded-3xl border border-mint-border bg-white p-5 shadow-sm dark:bg-[#232120]">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft font-display text-[17px] font-semibold text-brand-dark dark:bg-brand/20 dark:text-orange-300">{i + 1}</span>
              <span className="block pt-1.5 text-sm font-medium leading-snug">{t}</span>
            </li>
          ))}
        </ol>

        {/* New patient? What to bring — a real answer, not a dead link. */}
        <details className="hero-bring group rounded-3xl border border-mint-border bg-brand-soft/50 p-5 shadow-sm dark:bg-brand/10">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[15px] font-semibold">New patient? What to bring <span aria-hidden="true" className="text-mint-muted transition-transform duration-200 group-open:rotate-90">›</span></summary>
          <ul className="mt-3 space-y-2 text-sm text-mint-muted">
            <li className="flex gap-2"><span aria-hidden="true" className="font-bold text-brand-dark dark:text-orange-300">✓</span>A photo ID</li>
            <li className="flex gap-2"><span aria-hidden="true" className="font-bold text-brand-dark dark:text-orange-300">✓</span>Your insurance card, if you have one</li>
            <li className="flex gap-2"><span aria-hidden="true" className="font-bold text-brand-dark dark:text-orange-300">✓</span>A list of any medications you take</li>
            <li className="flex gap-2"><span aria-hidden="true" className="font-bold text-brand-dark dark:text-orange-300">✓</span>Your booking reference — it&apos;s shown right after you book</li>
          </ul>
        </details>
      </div>

      {/* Find my booking — below the hero grid, NOT in it: the chat must
          start on the first screen on a phone, so nothing extra sits
          above it. Shows only when this device has no booking stored. */}
      {!myBooking && (
        <section className="mx-auto max-w-7xl px-4 pb-8" aria-label="Find my booking">
          <form onSubmit={lookupBooking} className="rounded-3xl border border-mint-border bg-white p-5 shadow-card sm:p-6 dark:bg-[#232120]" data-testid="booking-lookup">
            <label htmlFor="lookup-ref" className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-dark dark:text-orange-300">Find my booking</label>
            <p className="mt-1.5 text-sm leading-relaxed text-mint-muted">Sent a booking request before? Enter your reference to see it here — no name or phone is ever shown publicly.</p>
            <div className="mt-3 flex gap-2">
              <input id="lookup-ref" data-testid="lookup-ref" value={lookupRef} onChange={e => setLookupRef(e.target.value.toUpperCase())} placeholder="e.g. ASM-K7Q2X9" autoComplete="off" className="min-w-0 flex-1 rounded-full border border-slate-300 bg-white px-4 py-3 font-mono text-sm uppercase tracking-wide transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 dark:border-white/15 dark:bg-[#171715]" />
              <button data-testid="lookup-submit" type="submit" className="shrink-0 rounded-full px-6 py-3 text-sm font-bold uppercase tracking-wide text-white shadow-sm transition duration-200 hover:brightness-110" style={{ background: clientConfig.primaryColor }}>Find</button>
            </div>
            {lookupMsg && <p role="alert" className="mt-2.5 text-sm font-medium text-red-600 dark:text-red-400">{lookupMsg}</p>}
          </form>
        </section>
      )}
      </>
      )}

      {/* Owner dashboard — its own route (/owner), never buried below the
          home page. Sign-in → KPIs, bookings, clinic settings. */}
      {view === "owner" && (
      <section id="dashboard" aria-labelledby="dashboard-heading" data-testid="owner-dashboard" className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-dark dark:text-orange-300">Private · Owner only</p>
            <h2 id="dashboard-heading" className="mt-1 font-display text-[28px] font-semibold leading-tight sm:text-3xl">Owner Dashboard — Live Feed</h2>
          </div>
          {authed && <button onClick={handleLogout} className="rounded-full border border-mint-border bg-white px-4 py-2.5 text-sm font-semibold shadow-sm transition hover:border-brand dark:bg-transparent">Sign out</button>}
        </div>

        {!authed ? (
          <div className="mt-6 max-w-md rounded-3xl border border-mint-border bg-white p-6 shadow-card sm:p-8 dark:bg-[#232120]">
            <h3 className="font-display text-[22px] font-semibold">Owner sign-in</h3>
            <p className="mt-1 text-sm leading-relaxed text-mint-muted">Bookings are private. Only the clinic owner can see them.</p>
            {!authConfigured ? (
              <p role="alert" className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-sm dark:border-amber-500/30 dark:bg-amber-500/10">Owner sign-in isn&apos;t set up yet. Set OWNER_EMAIL and OWNER_PASSWORD_HASH in the environment (see README).</p>
            ) : (
              <form data-testid="owner-login-form" onSubmit={handleLogin} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="owner-email" className="mb-1.5 block text-xs font-semibold">Email</label>
                  <input id="owner-email" data-testid="owner-email" type="email" value={loginEmail} onChange={e => setLoginEmail(e.target.value)} autoComplete="email" className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 dark:border-white/15 dark:bg-[#171715]" />
                </div>
                <div>
                  <label htmlFor="owner-password" className="mb-1.5 block text-xs font-semibold">Password</label>
                  <input id="owner-password" data-testid="owner-password" type="password" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} autoComplete="current-password" className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 dark:border-white/15 dark:bg-[#171715]" />
                </div>
                {loginError && <p data-testid="login-error" role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{loginError}</p>}
                <button data-testid="owner-login" type="submit" disabled={loggingIn} className="w-full rounded-full py-3 font-bold uppercase tracking-wide text-white shadow-sm transition duration-200 hover:brightness-110 disabled:opacity-50" style={{ background: clientConfig.primaryColor }}>{loggingIn ? "Signing in…" : "Sign in"}</button>
              </form>
            )}
          </div>
        ) : (
          <>
            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              {[
                { label: "Requests today", value: bookedToday, delta: "live" },
                { label: "Requests this week", value: bookedWeek, delta: "last 7 days" },
                { label: "Pending confirmation", value: pendingCount, delta: `of ${bookings.length} requests` },
              ].map(k => (
                <div key={k.label} className="rounded-3xl border border-mint-border bg-white p-6 shadow-card dark:bg-[#232120]">
                  <div className="font-display text-[38px] font-semibold leading-none">{k.value}</div>
                  <div className="mt-2 text-[11px] font-bold uppercase tracking-[0.12em] text-mint-muted">{k.label}</div>
                  <div className="mt-1 text-xs text-mint-muted">{k.delta}</div>
                </div>
              ))}
            </div>

            {/* Clinic settings — the owner enters every fact the public page
                shows. Nothing is pre-filled with a real clinic's details. */}
            <div className="mt-6 rounded-3xl border border-mint-border bg-white p-6 shadow-card sm:p-8 dark:bg-[#232120]" data-testid="clinic-settings">
              <h3 className="font-display text-[22px] font-semibold">Clinic settings</h3>
              <p className="mt-1 text-sm leading-relaxed text-mint-muted">Everything the public page shows comes from here. Leave a field blank and it stays hidden — nothing is invented.</p>
              {settingsMsg && <p role="status" className="mt-3 rounded-xl border border-mint-border bg-mint-bg p-3 text-sm dark:bg-slate-900">{settingsMsg}</p>}
              <form onSubmit={saveClinic} className="mt-4 grid gap-3 sm:grid-cols-2">
                {([
                  ["businessName", "Clinic name"],
                  ["tagline", "Tagline"],
                  ["ownerName", "Owner name"],
                  ["phone", "Phone"],
                  ["email", "Email"],
                  ["address", "Address"],
                  ["hours", "Opening hours"],
                  ["rating", "Rating (e.g. 4.9 — shown only with reviews + source)"],
                  ["reviewCount", "Review count (e.g. 343)"],
                  ["ratingSource", "Rating source (e.g. Google Maps)"],
                ] as const).map(([key, label]) => (
                  <div key={key}>
                    <label htmlFor={`clinic-${key}`} className="mb-1 block text-xs font-semibold">{label}</label>
                    <input id={`clinic-${key}`} data-testid={`clinic-${key}`} value={clinicForm[key]} onChange={e => setClinicForm({ ...clinicForm, [key]: e.target.value })} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#171715]" />
                  </div>
                ))}
                <div className="sm:col-span-2">
                  <button data-testid="save-clinic" type="submit" disabled={savingSettings} className="rounded-full px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50" style={{ background: clientConfig.primaryColor }}>{savingSettings ? "Saving…" : "Save clinic details"}</button>
                </div>
              </form>

              <h4 className="mt-6 font-semibold">Services ({settings.services.length})</h4>
              <form onSubmit={addService} className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="svc-name" className="mb-1 block text-xs font-semibold">Service name *</label>
                  <input id="svc-name" data-testid="svc-name" value={newService.name} onChange={e => setNewService({ ...newService, name: e.target.value })} placeholder="e.g. Routine Exam & Cleaning" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#171715]" />
                </div>
                <div>
                  <label htmlFor="svc-category" className="mb-1 block text-xs font-semibold">Category</label>
                  <input id="svc-category" data-testid="svc-category" value={newService.category} onChange={e => setNewService({ ...newService, category: e.target.value })} placeholder="e.g. Check-up" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#171715]" />
                </div>
                <div>
                  <label htmlFor="svc-duration" className="mb-1 block text-xs font-semibold">Duration</label>
                  <input id="svc-duration" data-testid="svc-duration" value={newService.duration} onChange={e => setNewService({ ...newService, duration: e.target.value })} placeholder="e.g. 45 mins" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#171715]" />
                </div>
                <div>
                  <label htmlFor="svc-price" className="mb-1 block text-xs font-semibold">Price</label>
                  <input id="svc-price" data-testid="svc-price" value={newService.price} onChange={e => setNewService({ ...newService, price: e.target.value })} placeholder="e.g. $120" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#171715]" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="svc-blurb" className="mb-1 block text-xs font-semibold">Short description</label>
                  <input id="svc-blurb" data-testid="svc-blurb" value={newService.blurb} onChange={e => setNewService({ ...newService, blurb: e.target.value })} placeholder="e.g. Check-up, polish & X-rays" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#171715]" />
                </div>
                <div className="sm:col-span-2">
                  <button data-testid="add-service" type="submit" className="rounded-full px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110" style={{ background: clientConfig.primaryColor }}>Add service</button>
                </div>
              </form>
              <ul className="mt-3 space-y-2">
                {settings.services.map(s => (
                  <li key={s.id} data-testid={`settings-service-${s.name}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-mint-border p-3 text-sm">
                    <span><strong>{s.name}</strong>{s.category ? ` · ${s.category}` : ""}{[s.duration, s.price].filter(Boolean).length ? ` · ${[s.duration, s.price].filter(Boolean).join(" · ")}` : ""}</span>
                    <button onClick={() => deleteService(s.id, s.name)} className="text-sm font-semibold text-red-600 hover:underline dark:text-red-400">Remove</button>
                  </li>
                ))}
                {settings.services.length === 0 && <li className="text-sm text-mint-muted">No services yet.</li>}
              </ul>

              <h4 className="mt-6 font-semibold">Available slots ({settings.availableSlots.length})</h4>
              <form onSubmit={addSlot} className="mt-3 flex flex-wrap gap-2">
                <label htmlFor="slot-input" className="sr-only">New slot, e.g. Monday 9:00 AM</label>
                <input id="slot-input" data-testid="slot-input" value={newSlot} onChange={e => setNewSlot(e.target.value)} placeholder="e.g. Monday 9:00 AM" className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#171715]" />
                <button data-testid="add-slot" type="submit" className="rounded-full px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110" style={{ background: clientConfig.primaryColor }}>Add slot</button>
              </form>
              <ul className="mt-3 flex flex-wrap gap-2">
                {settings.availableSlots.map(s => (
                  <li key={s} data-testid={`settings-slot-${s}`} className="flex items-center gap-2 rounded-full border border-mint-border px-3 py-1.5 text-sm">
                    {s}
                    <button onClick={() => deleteSlot(s)} aria-label={`Remove slot ${s}`} className="font-bold text-red-600 hover:underline dark:text-red-400">×</button>
                  </li>
                ))}
                {settings.availableSlots.length === 0 && <li className="text-sm text-mint-muted">No slots yet.</li>}
              </ul>
            </div>

            <div className="mt-6 rounded-3xl border border-mint-border bg-white p-6 shadow-card sm:p-8 dark:bg-[#232120]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-[22px] font-semibold">Bookings</h3>
                <span className="flex items-center gap-1.5 rounded-full bg-green-500/15 px-2.5 py-1 text-xs font-semibold text-green-700 dark:text-green-300"><span className="h-1.5 w-1.5 rounded-full bg-green-500 dot-live" aria-hidden="true" />Live</span>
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
                    <p data-testid="no-bookings" className="text-sm text-mint-muted">No bookings yet — patients book from the home page and bookings appear here instantly.</p>
                    <a href="/" className="mt-3 inline-block rounded-full px-5 py-2.5 text-sm font-semibold text-white" style={{ background: clientConfig.primaryColor }}>Go to booking page</a>
                  </div>
                )}
                {[...bookings].reverse().map(b => (
                  <div key={b.id} data-testid="booking-item" className="msg-in flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-mint-border bg-mint-bg/60 p-5 dark:border-white/10 dark:bg-[#171715]">
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold">{b.name} — {b.service}</div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-mint-muted"><span className="rounded-full bg-white px-2.5 py-1 font-semibold text-mint-text shadow-sm dark:bg-[#232120] dark:text-white">{b.slot}</span><span>{b.phone}</span></div>
                      <div className="mt-1.5 text-xs text-mint-muted">Reference: <span className="font-mono font-semibold tracking-wide text-mint-text dark:text-white">{b.reference || "—"}</span></div>
                      <span className={`mt-2.5 inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${statusPill(b.status || "pending").cls}`}>{statusPill(b.status || "pending").label}</span>
                      {b.proposedSlot && <div className="mt-1 text-xs">Suggested another time: <span className="font-semibold">{b.proposedSlot}</span></div>}
                      {/* Owner actions: confirm/decline the request (after
                          calling the patient), or suggest another time. */}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {(b.status || "pending") === "pending" && (
                          <>
                            <button onClick={() => setBookingStatus(b.reference, "confirmed")} className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:brightness-110">Confirm</button>
                            <button onClick={() => setBookingStatus(b.reference, "declined")} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:text-red-400">Decline</button>
                            {proposeFor === b.id ? (
                              <>
                                <input value={proposeTime} onChange={e => setProposeTime(e.target.value)} placeholder="e.g. Tuesday 2:00 PM" aria-label={`Suggest another time for ${b.reference}`} className="w-44 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-white/15 dark:bg-[#171715]" />
                                <button onClick={() => setBookingStatus(b.reference, "confirmed", proposeTime)} disabled={!proposeTime.trim()} className="rounded-lg px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white disabled:opacity-50" style={{ background: clientConfig.primaryColor }}>Suggest time</button>
                              </>
                            ) : (
                              <button onClick={() => { setProposeFor(b.id); setProposeTime(""); }} className="text-xs font-semibold underline">Suggest another time</button>
                            )}
                          </>
                        )}
                      </div>
                      <div className="mt-3 space-y-2" data-testid="sms-feed">
                        {b.smsLogs.map((s, i) => (
                          <div key={i} className="rounded-lg bg-mint-bg p-2.5 text-xs dark:bg-slate-900">
                            <div className="font-semibold" style={{ color: clientConfig.primaryColor }}>SMS {s.simulated ? "(Simulated — no real text was sent)" : "(Twilio)"} → {s.recipient}</div>
                            <div className="mt-1">{s.body}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a href={`sms:${b.phone.replace(/[^0-9]/g, "")}`} className="rounded-full border border-mint-border px-3 py-1.5 text-sm font-semibold hover:bg-mint-bg">Text</a>
                      <a href={`tel:${b.phone.replace(/[^0-9]/g, "")}`} className="rounded-full border border-mint-border px-3 py-1.5 text-sm font-semibold hover:bg-mint-bg">Call</a>
                      {b.reference && b.cancelToken && <button onClick={() => cancelOwnerBooking(b.reference, b.cancelToken)} className="rounded-full border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:text-red-400">Cancel</button>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex justify-end">
                <button data-testid="reset-demo" onClick={resetDemo} className="text-sm font-semibold text-red-600 hover:underline dark:text-red-400">Clear all bookings</button>
              </div>
            </div>
          </>
        )}
      </section>
      )}
      {view === "home" && (
      <footer className="bg-[#1E1C1A] px-4 pb-28 pt-10 text-sm text-white/75 lg:pb-10">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-8">
            <div>
              <div className="font-display text-[26px] font-semibold leading-tight text-white">{clinicName}</div>
              <p className="mt-1 text-[13px] text-white/60">Family Dentistry · Lake Stevens, WA</p>
            </div>
            {rating && <p className="flex items-center gap-2 text-sm font-semibold text-white"><span aria-hidden="true" className="tracking-wide text-[#E67E22]">★★★★★</span>{rating}</p>}
          </div>
          <div className="grid gap-8 pt-8 sm:grid-cols-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#E67E22]">Visit us</div>
              <p className="mt-2.5 leading-relaxed">{settings.address || clinicName}</p>
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#E67E22]">Hours</div>
              <p className="mt-2.5 leading-relaxed">{settings.hours || "Opening hours not set yet"}</p>
              <p className="mt-2 text-[13px] leading-relaxed text-white/60">Booking requests can be sent any time — the clinic calls you to confirm.</p>
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#E67E22]">Contact</div>
              <p className="mt-2.5 leading-relaxed">
                {settings.phone && <><a href={`tel:${settings.phone.replace(/[^0-9]/g, "")}`} className="font-semibold text-white hover:underline">{settings.phone}</a><br /></>}
                {settings.email && <a href={`mailto:${settings.email}`} className="text-white hover:underline">{settings.email}</a>}
              </p>
              <a href="/owner" className="mt-3 inline-block font-semibold text-[#E67E22] hover:underline">Owner sign-in →</a>
            </div>
          </div>
        </div>
      </footer>
      )}

      {/* Mobile bottom nav — Home / Book / Owner, plus Call when the owner
          has entered a phone number. */}
      <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-40 border-t border-mint-border bg-white/95 shadow-[0_-4px_24px_rgb(16_24_40/0.06)] backdrop-blur-md dark:border-white/10 dark:bg-[#232120]/95 lg:hidden">
        <div className={`grid ${settings.phone ? "grid-cols-4" : "grid-cols-3"}`}>
          <a href="/" className="flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold text-mint-muted transition hover:text-mint-text">
            <span aria-hidden="true" className="text-lg leading-none">⌂</span>Home
          </a>
          {view === "home" ? (
            <button onClick={() => startBooking()} className="flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-bold" style={{ color: clientConfig.primaryColor }}>
              <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full text-base leading-none text-white shadow-sm" style={{ background: clientConfig.primaryColor }}>＋</span>Book
            </button>
          ) : (
            <a href="/" className="flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-bold" style={{ color: clientConfig.primaryColor }}>
              <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full text-base leading-none text-white shadow-sm" style={{ background: clientConfig.primaryColor }}>＋</span>Book
            </a>
          )}
          <a href="/owner" className="flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold text-mint-muted transition hover:text-mint-text">
            <span aria-hidden="true" className="text-lg leading-none">▦</span>Owner
          </a>
          {settings.phone && (
            <a href={`tel:${settings.phone.replace(/[^0-9]/g, "")}`} className="flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold text-mint-muted transition hover:text-mint-text">
              <span aria-hidden="true" className="text-lg leading-none">☎</span>Call
            </a>
          )}
        </div>
      </nav>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-24 z-50 flex justify-center px-4">
          <div role="status" className="toast-in pointer-events-auto rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-lift dark:bg-white dark:text-slate-900">
            ✓ {toast}
          </div>
        </div>
      )}
    </main>
  );
}
