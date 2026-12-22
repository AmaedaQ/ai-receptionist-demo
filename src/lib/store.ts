import fs from "fs";
import path from "path";
import { clinicNow, nextSlotDate } from "./hours";

export type SmsLog = { to: string; recipient: string; body: string; at: string; simulated: boolean };
export type Booking = {
  id: string; service: string; slot: string; name: string; phone: string;
  // The real calendar date (YYYY-MM-DD, clinic time). Without it a weekly slot such as
  // "Monday 9:00 AM" would stay blocked forever after one booking.
  date?: string;
  createdAt: string; smsLogs: SmsLog[];
  // Public reference the patient keeps (e.g. "BK-K7Q2X9") and a secret
  // cancel token. The reference alone reveals NOTHING (lookup returns only
  // service/slot/status); cancelling needs the token, which only the
  // patient who booked (and the owner) has.
  reference: string; cancelToken: string;
  // The clinic does NOT confirm times itself — it takes callback requests
  // and the office calls back to schedule. Every booking starts as a
  // PENDING request; the owner confirms/declines it in the dashboard.
  status: "pending" | "confirmed" | "declined";
  proposedSlot?: string; // owner-suggested alternative time, if any
};

// ---------------------------------------------------------------------------
// Persistence, in priority order:
//  1. Upstash Redis (free tier) via REST — set UPSTASH_REDIS_REST_URL and
//     UPSTASH_REDIS_REST_TOKEN. Bookings survive restarts and are shared
//     across Vercel lambda instances. Create a free database at
//     https://console.upstash.com and copy the REST URL + token.
//  2. Local JSON file (data/bookings.json) — used when no Upstash env vars
//     are set, e.g. local dev and tests.
//  3. In-memory fallback — Vercel's serverless filesystem is read-only, so
//     file writes fail there; bookings then live only in the lambda
//     instance's memory (fine for a demo, not for production).
// ---------------------------------------------------------------------------

const file = path.join(process.cwd(), "data", "bookings.json");
let memoryBookings: Booking[] | null = null;

function upstashConfigured(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

async function upstashFetch(pathname: string, init?: RequestInit): Promise<Response> {
  const base = (process.env.UPSTASH_REDIS_REST_URL as string).replace(/\/$/, "");
  const res = await fetch(`${base}${pathname}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, ...(init?.headers || {}) },
    signal: AbortSignal.timeout(5000),
  });
  return res;
}

async function readFromUpstash(): Promise<Booking[] | null> {
  try {
    const res = await upstashFetch("/get/bookings");
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: string | null };
    if (!data.result) return [];
    const parsed = JSON.parse(data.result) as Booking[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return null;
  }
}

async function writeToUpstash(bookings: Booking[]): Promise<boolean> {
  try {
    const encoded = encodeURIComponent(JSON.stringify(bookings));
    const res = await upstashFetch(`/set/bookings/${encoded}`, { method: "POST" });
    return res.ok;
  } catch {
    return false;
  }
}

function ensureFile() {
  try {
    if (!fs.existsSync(path.dirname(file))) fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, "[]");
  } catch { /* read-only fs (e.g. Vercel) — use in-memory store */ }
}

export async function readBookings(): Promise<Booking[]> {
  if (upstashConfigured()) {
    const remote = await readFromUpstash();
    if (remote !== null) { memoryBookings = remote; return remote; }
    // Upstash unreachable — fall through to local, never fail the request.
  }
  if (memoryBookings !== null) return memoryBookings;
  try {
    ensureFile();
    const data = JSON.parse(fs.readFileSync(file, "utf-8")) as Booking[];
    memoryBookings = data;
    return data;
  } catch {
    return [];
  }
}

export async function writeBookings(b: Booking[]): Promise<void> {
  memoryBookings = b;
  if (upstashConfigured()) {
    const ok = await writeToUpstash(b);
    if (ok) return; // persisted remotely; local write is best-effort only
  }
  try { ensureFile(); fs.writeFileSync(file, JSON.stringify(b, null, 2)); } catch { /* in-memory only */ }
}

// --- Generic key/value store (same persistence ladder as bookings) --------
// Used for clinic settings: Upstash key -> JSON file data/<key>.json -> memory.
// Nothing here invents values; callers pass explicit defaults.
const memoryValues = new Map<string, unknown>();

async function readValue<T>(key: string): Promise<T | null> {
  if (upstashConfigured()) {
    try {
      const res = await upstashFetch(`/get/${key}`);
      if (res.ok) {
        const data = (await res.json()) as { result?: string | null };
        if (data.result) return JSON.parse(data.result) as T;
        return null;
      }
    } catch { /* fall through to local */ }
  }
  if (memoryValues.has(key)) return memoryValues.get(key) as T;
  try {
    const f = path.join(process.cwd(), "data", `${key}.json`);
    if (fs.existsSync(f)) {
      const parsed = JSON.parse(fs.readFileSync(f, "utf-8")) as T;
      memoryValues.set(key, parsed);
      return parsed;
    }
  } catch { /* fall through */ }
  return null;
}

async function writeValue<T>(key: string, value: T): Promise<void> {
  memoryValues.set(key, value);
  if (upstashConfigured()) {
    try {
      const encoded = encodeURIComponent(JSON.stringify(value));
      const res = await upstashFetch(`/set/${key}/${encoded}`, { method: "POST" });
      if (res.ok) return;
    } catch { /* fall through to local */ }
  }
  try {
    const f = path.join(process.cwd(), "data", `${key}.json`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(value, null, 2));
  } catch { /* in-memory only */ }
}

export { readValue, writeValue };

// Bookings saved before dates existed get the date their slot meant when they were made.
export function bookingDate(b: Booking): string {
  return b.date || nextSlotDate(b.slot, clinicNow(new Date(b.createdAt)));
}

// A time is taken only on its own date, and a declined request frees it again.
export function takenSlots(bookings: Booking[], slots: string[]): string[] {
  return slots.filter(s => {
    const date = nextSlotDate(s);
    return bookings.some(b => b.slot === s && b.status !== "declined" && bookingDate(b) === date);
  });
}

export const storageIsPermanent = upstashConfigured;

export function emailAlertsConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.ALERT_EMAIL_TO);
}

// Tells the clinic about a new request. Returns false if it was not sent, and never throws:
// a failed alert must not lose the booking.
export async function sendAlertEmail(subject: string, text: string): Promise<boolean> {
  if (!emailAlertsConfigured()) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.ALERT_EMAIL_FROM || "Bookings <onboarding@resend.dev>", to: process.env.ALERT_EMAIL_TO, subject, text }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch { return false; }
}

export async function sendSms(to: string, body: string): Promise<boolean> {
  // Real Twilio path if keys exist, otherwise simulated (returns false = simulated)
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER) {
    try {
      const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64");
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`, {
        method: "POST",
        headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ To: to, From: process.env.TWILIO_PHONE_NUMBER, Body: body }),
        signal: AbortSignal.timeout(10000),
      });
      return res.ok; // a rejected message must never be shown as sent
    } catch { return false; }
  }
  return false;
}

// Fire-and-forget n8n webhook for booking events (SMS/email/CRM workflows
// in n8n). Never blocks or fails the booking response.
export function notifyN8n(event: string, booking: Booking): void {
  const url = process.env.N8N_WEBHOOK_URL;
  if (!url) return;
  void fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event, booking, at: new Date().toISOString() }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => { /* webhook is best-effort */ });
}
