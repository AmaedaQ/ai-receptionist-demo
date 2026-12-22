// Opening-hours parsing + open-now status.
//
// The owner enters hours as free text, e.g.
//   "Mon–Thu 8 AM–5 PM · Fri–Sun Closed"
//   "Mon–Thu: 8:00 AM – 5:00 PM | Fri–Sun: Closed"
// This parser understands day ranges (Mon–Thu, Mon-Fri), single days,
// "Closed" segments and 12-hour times. If the text cannot be parsed, the
// app shows NO open/closed claim at all — never a guessed status.

const DAY_INDEX: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export type OpenHours = { open: Map<number, { start: number; end: number }> };

function parseTime(t: string): number | null {
  const m = t.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  if (h < 1 || h > 12 || min > 59) return null;
  if (/pm/i.test(m[3]) && h !== 12) h += 12;
  if (/am/i.test(m[3]) && h === 12) h = 0;
  return h * 60 + min;
}

function parseDays(part: string): number[] | null {
  const norm = part.trim().toLowerCase();
  // Range: "Mon–Thu" / "Mon-Thu" / "Mon - Thu"
  const range = norm.match(/^([a-z]+)\s*[–—-]\s*([a-z]+)$/);
  if (range) {
    const from = DAY_INDEX[range[1]];
    const to = DAY_INDEX[range[2]];
    if (from === undefined || to === undefined) return null;
    const days: number[] = [];
    let d = from;
    for (let i = 0; i < 7; i++) {
      days.push(d);
      if (d === to) break;
      d = (d + 1) % 7;
    }
    return days;
  }
  const single = DAY_INDEX[norm];
  if (single !== undefined) return [single];
  return null;
}

export function parseHours(text: string): OpenHours | null {
  if (!text || !text.trim()) return null;
  const open = new Map<number, { start: number; end: number }>();
  // Split into segments on "·" or "|" — each segment is "days times" or "days Closed".
  const segments = text.split(/[·|]/).map(s => s.trim()).filter(Boolean);
  let parsedAny = false;
  for (const seg of segments) {
    // "Mon–Thu 8 AM–5 PM" / "Mon–Thu: 8:00 AM – 5:00 PM" / "Fri–Sun Closed"
    const m = seg.match(/^([A-Za-z]+(?:\s*[–—-]\s*[A-Za-z]+)?)\s*:?\s*(.+)$/);
    if (!m) continue;
    const days = parseDays(m[1]);
    if (!days) continue;
    const rest = m[2].trim();
    if (/closed/i.test(rest)) {
      for (const d of days) open.delete(d);
      parsedAny = true;
      continue;
    }
    const tm = rest.match(/(\d{1,2}(?::\d{2})?\s*[ap]m)\s*[–—-]\s*(\d{1,2}(?::\d{2})?\s*[ap]m)/i);
    if (!tm) continue;
    const start = parseTime(tm[1]);
    const end = parseTime(tm[2]);
    if (start === null || end === null) continue;
    for (const d of days) open.set(d, { start, end });
    parsedAny = true;
  }
  if (!parsedAny || open.size === 0) return null;
  return { open };
}

function fmtTime(minutes: number): string {
  const h24 = Math.floor(minutes / 60);
  const min = minutes % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return min === 0 ? `${h} ${ampm}` : `${h}:${String(min).padStart(2, "0")} ${ampm}`;
}

export function isDayOpen(hours: OpenHours, weekday: number): boolean {
  return hours.open.has(weekday);
}

export type OpenStatus = { open: boolean; label: string };

// The clinic's own time zone. Patients (and the server) can be anywhere, so
// open/closed must never be computed from the viewer's local clock.
export const CLINIC_TIME_ZONE = "America/Los_Angeles";

// A Date whose LOCAL fields (getDay, getHours...) read as clinic wall time.
export function clinicNow(at: Date = new Date()): Date {
  const p: Record<string, number> = {};
  for (const { type, value } of new Intl.DateTimeFormat("en-US", {
    timeZone: CLINIC_TIME_ZONE, hourCycle: "h23",
    year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(at)) p[type] = Number(value);
  return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

export function openStatus(hoursText: string, now: Date = clinicNow()): OpenStatus | null {
  const hours = parseHours(hoursText);
  if (!hours) return null;
  const today = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();
  const slot = hours.open.get(today);
  if (slot) {
    if (mins >= slot.start && mins < slot.end) {
      return { open: true, label: `Open now · Closes ${fmtTime(slot.end)}` };
    }
    if (mins < slot.start) {
      return { open: false, label: `Closed · Opens ${fmtTime(slot.start)} today` };
    }
    // After closing today — find the next open day.
    for (let i = 1; i <= 7; i++) {
      const d = (today + i) % 7;
      const s = hours.open.get(d);
      if (s) return { open: false, label: `Closed · Opens ${fmtTime(s.start)} ${i === 1 ? "tomorrow" : DAY_SHORT[d]}` };
    }
    return { open: false, label: "Closed" };
  }
  for (let i = 1; i <= 7; i++) {
    const d = (today + i) % 7;
    const s = hours.open.get(d);
    if (s) return { open: false, label: `Closed · Opens ${fmtTime(s.start)} ${i === 1 ? "tomorrow" : DAY_SHORT[d]}` };
  }
  return { open: false, label: "Closed" };
}

// One-sentence answer for "is the clinic open on <day>?" questions.
export function dayOpenAnswer(hoursText: string, weekday: number): string | null {
  const hours = parseHours(hoursText);
  if (!hours) return null;
  const slot = hours.open.get(weekday);
  if (slot) return `Yes — we're open on ${DAY_NAMES[weekday]}s, ${fmtTime(slot.start)}–${fmtTime(slot.end)}.`;
  return `No — we're closed on ${DAY_NAMES[weekday]}s.`;
}

export { DAY_NAMES, DAY_SHORT };

// "Monday 9:00 AM" -> minutes since midnight and weekday, or null.
export function parseSlot(slot: string): { weekday: number; minutes: number } | null {
  const i = slot.indexOf(" ");
  const weekday = DAY_INDEX[slot.slice(0, i).toLowerCase()];
  const minutes = parseTime(slot.slice(i + 1));
  return weekday === undefined || minutes === null ? null : { weekday, minutes };
}

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const clinicToday = (): string => isoDay(clinicNow());

// The next real calendar date (YYYY-MM-DD, clinic time) for a weekly slot. A time that has
// already passed today moves to next week.
export function nextSlotDate(slot: string, now: Date = clinicNow()): string {
  const p = parseSlot(slot);
  if (!p) return "";
  let days = (p.weekday - now.getDay() + 7) % 7;
  if (days === 0 && p.minutes <= now.getHours() * 60 + now.getMinutes()) days = 7;
  return isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
}

// "2026-12-23" -> "Wed 23 Dec"
export function formatDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return "";
  const date = new Date(y, m - 1, d);
  return `${DAY_SHORT[date.getDay()]} ${d} ${date.toLocaleDateString("en-US", { month: "short" })}`;
}
