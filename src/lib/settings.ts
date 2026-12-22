// Clinic settings: the only source of clinic facts in the app.
//
// The demo starts with an invented clinic. The owner can change everything from the
// dashboard. The app must never show a service, price, rating or review that is not here.
import { readValue, writeValue } from "./store";

export type ClinicService = {
  id: string;
  name: string;
  category: string;
  duration: string; // free text the owner enters, e.g. "45 mins" — may be ""
  price: string; // free text the owner enters, e.g. "$120" — may be ""
  blurb: string; // may be ""
};

export type ClinicSettings = {
  businessName: string;
  tagline: string;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  hours: string;
  rating: string; // e.g. "4.9" — shown only with reviewCount + ratingSource
  reviewCount: string; // e.g. "343"
  ratingSource: string; // e.g. "Google Maps"
  services: ClinicService[];
  availableSlots: string[]; // e.g. "Monday 9:00 AM"
};

export const DEFAULT_SETTINGS: ClinicSettings = {
  businessName: "Marrow Bay Dental",
  tagline: "An invented clinic, built as a demo",
  ownerName: "",
  hours: "Mon–Thu 8 AM–5 PM · Fri–Sun Closed",
  phone: "", email: "", address: "", rating: "", reviewCount: "", ratingSource: "",
  services: [
    { id: "svc_checkup", name: "Check-up and cleaning", category: "Routine", duration: "45 mins", price: "", blurb: "Exam, clean and polish" },
    { id: "svc_emergency", name: "Emergency visit", category: "Urgent", duration: "30 mins", price: "", blurb: "Pain, swelling or a broken tooth" },
    { id: "svc_whitening", name: "Teeth whitening", category: "Cosmetic", duration: "60 mins", price: "", blurb: "In-clinic whitening" },
    { id: "svc_implant", name: "Implant consultation", category: "Consultation", duration: "30 mins", price: "", blurb: "Talk through your options" },
  ],
  availableSlots: [
    "Monday 9:00 AM", "Monday 10:00 AM", "Monday 11:00 AM", "Monday 1:00 PM", "Monday 2:00 PM", "Monday 3:00 PM", "Monday 4:00 PM",
    "Tuesday 9:00 AM", "Tuesday 10:00 AM", "Tuesday 11:00 AM", "Tuesday 1:00 PM", "Tuesday 2:00 PM", "Tuesday 3:00 PM", "Tuesday 4:00 PM",
    "Wednesday 9:00 AM", "Wednesday 10:00 AM", "Wednesday 11:00 AM", "Wednesday 1:00 PM", "Wednesday 2:00 PM", "Wednesday 3:00 PM", "Wednesday 4:00 PM",
    "Thursday 9:00 AM", "Thursday 10:00 AM", "Thursday 11:00 AM", "Thursday 1:00 PM", "Thursday 2:00 PM", "Thursday 3:00 PM", "Thursday 4:00 PM",
  ],
};

const KEY = "settings";

function cleanStr(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export function sanitizeSettings(input: unknown): ClinicSettings {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const services = Array.isArray(o.services) ? o.services : [];
  const slots = Array.isArray(o.availableSlots) ? o.availableSlots : [];
  return {
    businessName: cleanStr(o.businessName, 120),
    tagline: cleanStr(o.tagline, 200),
    ownerName: cleanStr(o.ownerName, 120),
    phone: cleanStr(o.phone, 40),
    email: cleanStr(o.email, 120),
    address: cleanStr(o.address, 200),
    hours: cleanStr(o.hours, 200),
    rating: cleanStr(o.rating, 10),
    reviewCount: cleanStr(o.reviewCount, 10),
    ratingSource: cleanStr(o.ratingSource, 60),
    services: services
      .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
      .map(s => ({
        id: cleanStr(s.id, 60) || `svc_${Date.now()}`,
        name: cleanStr(s.name, 120),
        category: cleanStr(s.category, 60) || "General",
        duration: cleanStr(s.duration, 40),
        price: cleanStr(s.price, 60),
        blurb: cleanStr(s.blurb, 200),
      }))
      .filter(s => s.name.length > 0),
    availableSlots: slots
      .map(s => cleanStr(s, 40))
      .filter(s => /^[A-Za-z]+ \d{1,2}:\d{2} (AM|PM)$/.test(s)),
  };
}

export async function readSettings(): Promise<ClinicSettings> {
  const stored = await readValue<ClinicSettings>(KEY);
  if (!stored) return sanitizeSettings({ ...DEFAULT_SETTINGS });
  return sanitizeSettings(stored);
}

export async function writeSettings(s: ClinicSettings): Promise<void> {
  await writeValue(KEY, sanitizeSettings(s));
}

export function displayName(s: ClinicSettings): string {
  return s.businessName || "Your Clinic";
}

// Rating is shown only as a sourced fact: "4.9 · 343 reviews on Google Maps".
export function ratingLine(s: ClinicSettings): string | null {
  if (!s.rating || !s.reviewCount || !s.ratingSource) return null;
  return `★ ${s.rating} · ${s.reviewCount} reviews on ${s.ratingSource}`;
}
