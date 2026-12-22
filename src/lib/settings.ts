// Clinic settings — the ONLY source of clinic facts in the app.
//
// The public demo starts with an invented clinic. Setting CLINIC_PRESET=all-smiles (a private
// pitch deployment only) starts with the VERIFIED facts about All Smiles Dentistry (checked
// 5 Dec 2026, phone re-checked 22 Dec 2026, on Google Maps and on the clinic's own website
// dentistrylakestevens.com):
//   - Address: 9623 32nd St SE Ste B105, Lake Stevens, WA 98258, USA
//   - Phone: 425-335-1111 — the clinic's OWN website (primary). Google
//     Maps shows a different number (+1 425-400-2789); that conflict is
//     unresolved, so only the website number is shown.
//   - Email: info@dentistrylakestevens.com (clinic website)
//   - Hours: Mon–Thu 8 AM–5 PM, Fri–Sun Closed
//   - Rating: 4.9 stars, 343 reviews, source Google Maps (shown WITH source)
//   - Services: the four offerings listed on Google Maps (names only —
//     no prices or durations were published anywhere, so none are set)
//   - Slots: the app's bookable times (Mon–Thu), owner-editable; these are
//     the times the app offers, not a published clinic timetable.
// Everything else (owner name, tagline, prices, durations, reviews) is
// blank until the owner enters it. The owner can change every default in
// the Owner Dashboard. The app must never present a service, price, rating
// or review that is not in these settings.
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

const ALL_SMILES: ClinicSettings = {
  businessName: "All Smiles Dentistry",
  tagline: "",
  ownerName: "",
  phone: "425-335-1111",
  email: "info@dentistrylakestevens.com",
  address: "9623 32nd St SE Ste B105, Lake Stevens, WA 98258, USA",
  hours: "Mon–Thu 8 AM–5 PM · Fri–Sun Closed",
  rating: "4.9",
  reviewCount: "343",
  ratingSource: "Google Maps",
  services: [
    { id: "svc_cosmetic", name: "Cosmetic dentistry", category: "General", duration: "", price: "", blurb: "" },
    { id: "svc_emergency", name: "Emergency services", category: "Urgent", duration: "", price: "", blurb: "" },
    { id: "svc_pediatric", name: "Pediatric care", category: "General", duration: "", price: "", blurb: "" },
    { id: "svc_sedation", name: "Sedation dentistry", category: "General", duration: "", price: "", blurb: "" },
  ],
  availableSlots: [
    "Monday 9:00 AM", "Monday 10:00 AM", "Monday 11:00 AM", "Monday 1:00 PM", "Monday 2:00 PM", "Monday 3:00 PM", "Monday 4:00 PM",
    "Tuesday 9:00 AM", "Tuesday 10:00 AM", "Tuesday 11:00 AM", "Tuesday 1:00 PM", "Tuesday 2:00 PM", "Tuesday 3:00 PM", "Tuesday 4:00 PM",
    "Wednesday 9:00 AM", "Wednesday 10:00 AM", "Wednesday 11:00 AM", "Wednesday 1:00 PM", "Wednesday 2:00 PM", "Wednesday 3:00 PM", "Wednesday 4:00 PM",
    "Thursday 9:00 AM", "Thursday 10:00 AM", "Thursday 11:00 AM", "Thursday 1:00 PM", "Thursday 2:00 PM", "Thursday 3:00 PM", "Thursday 4:00 PM",
  ],
};

const SAMPLE_CLINIC: ClinicSettings = {
  ...ALL_SMILES,
  businessName: "Marrow Bay Dental",
  tagline: "An invented clinic, built as a demo",
  phone: "", email: "", address: "", rating: "", reviewCount: "", ratingSource: "",
  services: [
    { id: "svc_checkup", name: "Check-up and cleaning", category: "Routine", duration: "45 mins", price: "", blurb: "Exam, clean and polish" },
    { id: "svc_emergency", name: "Emergency visit", category: "Urgent", duration: "30 mins", price: "", blurb: "Pain, swelling or a broken tooth" },
    { id: "svc_whitening", name: "Teeth whitening", category: "Cosmetic", duration: "60 mins", price: "", blurb: "In-clinic whitening" },
    { id: "svc_implant", name: "Implant consultation", category: "Consultation", duration: "30 mins", price: "", blurb: "Talk through your options" },
  ],
};

export const DEFAULT_SETTINGS: ClinicSettings = process.env.CLINIC_PRESET === "all-smiles" ? ALL_SMILES : SAMPLE_CLINIC;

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
