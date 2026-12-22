"use client";
import { useState } from "react";
import { clinicToday, formatDay, parseSlot } from "@/lib/hours";

export type SystemStatus = { savedPermanently: boolean; emailAlerts: boolean };
type Status = "pending" | "confirmed" | "declined";
type Item = {
  id: string; reference: string; cancelToken: string; status: Status; proposedSlot?: string;
  service: string; slot: string; date?: string; name: string; phone: string; createdAt: string;
  smsLogs: { recipient: string; body: string; simulated: boolean }[];
};
type Props = {
  bookings: Item[]; clinicName: string; slots: string[]; system: SystemStatus | null; loading: boolean; error: string;
  onRetry: () => void;
  onStatus: (reference: string, status: Status, proposedSlot?: string) => Promise<void>;
  onCancel: (reference: string, token: string) => Promise<void>;
  onClear: () => void;
};

const digits = (s: string) => s.replace(/\D/g, "");
const time = (slot: string) => slot.slice(slot.indexOf(" ") + 1);
const card = "rounded-3xl border border-mint-border bg-white shadow-card dark:bg-[#232120]";
const quiet = "rounded-full border border-mint-border px-3.5 py-2 text-[13px] font-semibold transition hover:border-brand";

function waitingFor(createdAt: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(createdAt).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  return mins < 1440 ? `${Math.floor(mins / 60)} h ago` : `${Math.floor(mins / 1440)} d ago`;
}

export default function OwnerBoard({ bookings, clinicName, slots, system, loading, error, onRetry, onStatus, onCancel, onClear }: Props) {
  const [suggestFor, setSuggestFor] = useState("");
  const [suggested, setSuggested] = useState("");
  const [busy, setBusy] = useState("");
  const today = clinicToday();
  const byTime = (a: Item, b: Item) => (a.date || "").localeCompare(b.date || "") || (parseSlot(a.slot)?.minutes ?? 0) - (parseSlot(b.slot)?.minutes ?? 0);

  const waiting = bookings.filter(b => b.status === "pending" && (b.date || today) >= today).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const confirmed = bookings.filter(b => b.status === "confirmed" && (b.date || today) >= today).sort(byTime);
  const past = bookings.filter(b => b.status === "declined" || (b.date || today) < today).sort(byTime).reverse();
  const days = Array.from(new Set(confirmed.map(b => b.date || "")));

  async function act(id: string, run: () => Promise<void>) {
    setBusy(id);
    try { await run(); setSuggestFor(""); setSuggested(""); } finally { setBusy(""); }
  }

  // Opens WhatsApp with the message written. The clinic still presses send.
  const whatsapp = (b: Item) => {
    const when = b.proposedSlot || `${b.date ? `${formatDay(b.date)}, ` : ""}${time(b.slot)}`;
    const text = b.proposedSlot
      ? `Hi ${b.name.split(" ")[0]}, this is ${clinicName}. The time you asked for isn't available. Would ${when} work for your ${b.service.toLowerCase()}?`
      : b.status === "confirmed"
        ? `Hi ${b.name.split(" ")[0]}, this is ${clinicName}. Your ${b.service.toLowerCase()} is confirmed for ${when}. Your reference is ${b.reference}.`
        : `Hi ${b.name.split(" ")[0]}, this is ${clinicName} about your request for ${b.service.toLowerCase()} on ${when}.`;
    return `https://wa.me/${digits(b.phone)}?text=${encodeURIComponent(text)}`;
  };

  const contact = (b: Item) => (
    <>
      <a href={whatsapp(b)} target="_blank" rel="noopener noreferrer" className={quiet}>WhatsApp</a>
      <a href={`tel:${digits(b.phone)}`} className={quiet}>Call</a>
    </>
  );

  return (
    <div data-testid="bookings-feed">
      {system && (!system.savedPermanently || !system.emailAlerts) && (
        <p role="status" className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
          {!system.savedPermanently && <>Demo storage: bookings can disappear when the server restarts. </>}
          {!system.emailAlerts && <>Email alerts are off, so check this page for new requests.</>}
        </p>
      )}

      <dl className={`${card} mt-5 grid grid-cols-3 divide-x divide-mint-border`}>
        {[
          ["Need a reply", waiting.length],
          ["Confirmed today", confirmed.filter(b => b.date === today).length],
          ["Confirmed ahead", confirmed.filter(b => b.date !== today).length],
        ].map(([label, n]) => (
          <div key={label} className="flex flex-col-reverse px-4 py-4 sm:px-6 sm:py-5">
            <dt className="mt-1 text-[13px] leading-tight text-mint-muted">{label}</dt>
            <dd className="font-display text-3xl font-semibold leading-none sm:text-4xl">{n}</dd>
          </div>
        ))}
      </dl>

      {error && (
        <div role="alert" className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          {error} <button onClick={onRetry} className="ml-2 font-semibold underline">Try again</button>
        </div>
      )}

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1.35fr_1fr]">
        <section aria-labelledby="waiting-heading">
          <h3 id="waiting-heading" className="font-display text-[22px] font-semibold">Waiting for your reply</h3>
          {loading && bookings.length === 0 && <div aria-label="Loading bookings" className="mt-4 h-36 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-white/5" />}
          {!loading && !error && waiting.length === 0 && (
            <div className={`${card} mt-4 p-8 text-center`}>
              <p data-testid={bookings.length === 0 ? "no-bookings" : undefined} className="font-semibold">You&apos;re all caught up.</p>
              <p className="mt-1 text-sm text-mint-muted">New requests appear here as soon as a patient sends one.</p>
              <a href="/" className="mt-4 inline-block text-sm font-semibold underline underline-offset-4">Try a booking as a patient</a>
            </div>
          )}
          <ul className="mt-4 space-y-4">
            {waiting.map(b => (
              <li key={b.id} data-testid="booking-item" className={`${card} p-5 sm:p-6`}>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-lg font-semibold leading-tight">{b.name}</p>
                    <p className="mt-0.5 text-sm text-mint-muted">{b.service}</p>
                  </div>
                  <p className="shrink-0 text-right">
                    <span className="block font-display text-lg font-semibold leading-tight">{time(b.slot)}</span>
                    <span className="text-sm text-mint-muted">{b.date ? formatDay(b.date) : b.slot}</span>
                  </p>
                </div>
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-mint-muted">
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">{b.proposedSlot ? `Suggested ${b.proposedSlot}` : "Pending confirmation"}</span>
                  <span>Sent {waitingFor(b.createdAt)}</span><span>{b.phone}</span><span className="font-mono">{b.reference}</span>
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button disabled={busy === b.id} onClick={() => act(b.id, () => onStatus(b.reference, "confirmed"))} className="rounded-full bg-green-700 px-5 py-2 text-[13px] font-semibold text-white transition hover:bg-green-800 disabled:opacity-50">{b.proposedSlot ? "Confirm new time" : "Confirm"}</button>
                  {contact(b)}
                  <button onClick={() => { setSuggestFor(suggestFor === b.id ? "" : b.id); setSuggested(""); }} aria-expanded={suggestFor === b.id} className={quiet}>Suggest another time</button>
                  <button disabled={busy === b.id} onClick={() => act(b.id, () => onStatus(b.reference, "declined"))} className="rounded-full px-3 py-2 text-[13px] font-semibold text-red-700 hover:underline dark:text-red-400">Decline</button>
                </div>
                {suggestFor === b.id && (
                  <form className="mt-3 flex flex-wrap gap-2 rounded-2xl bg-mint-bg p-3 dark:bg-[#171715]" onSubmit={e => { e.preventDefault(); void act(b.id, () => onStatus(b.reference, "pending", suggested)); }}>
                    <label htmlFor={`suggest-${b.id}`} className="sr-only">Another time for {b.name}</label>
                    <select id={`suggest-${b.id}`} required value={suggested} onChange={e => setSuggested(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#232120]">
                      <option value="">Choose a time</option>
                      {slots.filter(s => s !== b.slot && !bookings.some(x => x.slot === s && x.status !== "declined")).map(s => <option key={s}>{s}</option>)}
                    </select>
                    <button type="submit" disabled={!suggested || busy === b.id} className="rounded-full bg-[#262626] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-[#262626]">Save suggestion</button>
                    <p className="w-full text-[13px] text-mint-muted">Then use WhatsApp to ask the patient. Nothing is confirmed until you press Confirm.</p>
                  </form>
                )}
                {b.smsLogs.length > 0 && (
                  <details className="mt-3 text-[13px] text-mint-muted">
                    <summary className="cursor-pointer">Text messages</summary>
                    <div data-testid="sms-feed" className="mt-2 space-y-2">
                      {b.smsLogs.map((m, i) => <p key={i} className="rounded-xl bg-mint-bg p-3 dark:bg-[#171715]"><strong>{m.recipient}: {m.simulated ? "not sent (texting isn't set up)" : "sent"}</strong><br />{m.body}</p>)}
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="schedule-heading" className={`${card} p-5 sm:p-6 lg:sticky lg:top-24`}>
          <h3 id="schedule-heading" className="font-display text-[22px] font-semibold">Schedule</h3>
          {days.length === 0 && <p className="mt-3 text-sm text-mint-muted">Confirmed appointments appear here, day by day.</p>}
          {days.map(day => (
            <div key={day} className="mt-5">
              <h4 className="text-sm font-semibold">{day === today ? `Today, ${formatDay(day)}` : formatDay(day)}</h4>
              <ol className="mt-2 border-l-2 border-brand/40">
                {confirmed.filter(b => (b.date || "") === day).map(b => (
                  <li key={b.id} className="py-2.5 pl-4">
                    <div className="flex gap-3"><span className="w-[4.6rem] shrink-0 text-sm font-semibold tabular-nums">{time(b.slot)}</span><span className="min-w-0 text-sm"><strong>{b.name}</strong><br /><span className="text-mint-muted">{b.service} · Confirmed</span></span></div>
                    <div className="mt-2 flex flex-wrap gap-2">{contact(b)}<button onClick={() => onCancel(b.reference, b.cancelToken)} className="px-2 text-[13px] font-semibold text-red-700 hover:underline dark:text-red-400">Cancel</button></div>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>
      </div>

      {past.length > 0 && (
        <details className="mt-8 text-sm">
          <summary className="cursor-pointer font-semibold">Declined and past ({past.length})</summary>
          <ul className="mt-3 divide-y divide-mint-border">
            {past.map(b => <li key={b.id} className="flex flex-wrap justify-between gap-2 py-2.5"><span>{b.name}, {b.service}</span><span className="text-mint-muted">{b.date ? formatDay(b.date) : b.slot} · {b.status}</span></li>)}
          </ul>
        </details>
      )}
      {bookings.length > 0 && <div className="mt-6 text-right"><button data-testid="reset-demo" onClick={() => { if (window.confirm("Delete every booking? This cannot be undone.")) onClear(); }} className="text-[13px] font-semibold text-red-700 hover:underline dark:text-red-400">Clear all bookings</button></div>}
    </div>
  );
}
