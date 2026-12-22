"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Header from "@/components/Header";
import type { ClinicSettings } from "@/lib/settings";
import { useLive } from "@/lib/useLive";
import { formatDay, isDayOpen, nextSlotDate, openStatus, parseHours, parseSlot } from "@/lib/hours";

type Mine = { reference: string; service: string; slot: string; date?: string; status: "pending" | "confirmed" | "declined"; proposedSlot?: string | null };

const timeOf = (slot: string) => slot.slice(slot.indexOf(" ") + 1);
const STATUS = { pending: "Waiting for the clinic", confirmed: "Confirmed", declined: "The clinic can't do this time" };

/** Teeth at the sides sit higher, so each row curves like a smile. */
const curve = (n: number, count: number, depth: number) => ({ "--rise": `${-depth * Math.pow((n - (count - 1) / 2) / Math.max(1, (count - 1) / 2), 2)}px` }) as React.CSSProperties;

export default function SmileBooking({ settings: s }: { settings: ClinicSettings }) {
  const [taken, setTaken] = useState<string[] | null>(null);
  const [day, setDay] = useState("");
  const [slot, setSlot] = useState("");
  const [service, setService] = useState(s.services[0]?.name || "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [mine, setMine] = useState<Mine | null>(null);
  const [token, setToken] = useState("");
  const [justSent, setJustSent] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const face = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  // On a phone the answer replaces a long form, so bring it into view.
  useEffect(() => { if (mine && justSent) card.current?.scrollIntoView({ block: "nearest" }); }, [justSent, mine?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadTaken = useCallback(async () => {
    try { setTaken((await (await fetch("/api/bookings/slots")).json()).taken || []); }
    catch { setTaken([]); } // The booking API still refuses a time that is taken.
  }, []);
  useEffect(() => { void loadTaken(); setOpen(openStatus(s.hours)?.label ?? null); }, [loadTaken, s.hours]);

  // The patient's own request, remembered on this device only.
  const loadMine = useCallback(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("myBooking") || "null") as { reference: string; token: string } | null;
      if (!saved?.reference) return;
      fetch(`/api/bookings/lookup?reference=${encodeURIComponent(saved.reference)}`).then(async (r) => {
        if (r.ok) { setMine((await r.json()).booking); setToken(saved.token); }
        else if (r.status === 404) localStorage.removeItem("myBooking");
      }).catch(() => {});
    } catch { /* storage unavailable */ }
  }, []);
  useEffect(loadMine, [loadMine]);
  // The clinic's answer, and times other people take, appear without a reload.
  useLive(useCallback(() => { void loadTaken(); loadMine(); }, [loadTaken, loadMine]), true);

  // Real dates depend on the current time, so they are worked out in the browser only.
  const days = useMemo(() => {
    if (!taken) return [];
    const hours = parseHours(s.hours), map = new Map<string, string[]>();
    for (const x of s.availableSlots) {
      const at = parseSlot(x);
      if (!at || (hours && !isDayOpen(hours, at.weekday))) continue;
      const date = nextSlotDate(x);
      map.set(date, [...(map.get(date) || []), x]);
    }
    return Array.from(map).sort((a, b) => a[0].localeCompare(b[0])).slice(0, 7)
      .map(([date, slots]) => ({ date, slots: slots.sort((a, b) => parseSlot(a)!.minutes - parseSlot(b)!.minutes) }));
  }, [taken, s.availableSlots, s.hours]);
  const free = (list: string[]) => list.filter((x) => !taken?.includes(x)).length;
  const shown = days.find((d) => d.date === day) || days.find((d) => free(d.slots)) || days[0];
  const chosen = slot && shown?.slots.includes(slot) ? slot : "";

  // The eyes follow the pointer.
  function look(e: React.PointerEvent) {
    face.current?.querySelectorAll<HTMLElement>(".pupil").forEach((p) => {
      const r = p.parentElement!.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, d = Math.hypot(x, y) || 1, m = Math.min(r.width * 0.24, d / 6);
      p.style.transform = `translate(${(x / d) * m}px, ${(y / d) * m}px)`;
    });
  }

  async function send(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (!chosen) { setError("Pick a time on the smile first."); return; }
    if (name.trim().length < 2) { setError("Enter your full name."); return; }
    if (phone.replace(/\D/g, "").length < 7) { setError("Enter a phone number the clinic can call."); return; }
    setSending(true);
    try {
      const r = await fetch("/api/bookings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ service, slot: chosen, name, phone }) });
      const d = await r.json();
      if (!r.ok) { setError(d.error || "That time has gone. Pick another tooth."); setSlot(""); await loadTaken(); return; }
      const b = d.booking;
      setMine({ reference: b.reference, service: b.service, slot: b.slot, date: b.date, status: b.status || "pending" }); setToken(b.cancelToken); setJustSent(true); setSlot("");
      try { localStorage.setItem("myBooking", JSON.stringify({ reference: b.reference, token: b.cancelToken })); } catch { /* still shown on this page */ }
      await loadTaken();
    } catch { setError("You seem to be offline. Your details are still here, so try again in a moment."); }
    finally { setSending(false); }
  }

  async function cancel() {
    if (!mine) return;
    const r = await fetch("/api/bookings/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference: mine.reference, token }) }).catch(() => null);
    if (!r?.ok) { setError("The request wasn't cancelled. Try again, or call the clinic."); return; }
    try { localStorage.removeItem("myBooking"); } catch { /* nothing stored */ }
    setMine(null); setToken(""); setJustSent(false); setError(""); await loadTaken();
  }

  const rating = s.rating && s.reviewCount && s.ratingSource ? `★ ${s.rating} · ${s.reviewCount} reviews on ${s.ratingSource}` : "";

  return (
    <div onPointerMove={look}>
      <div className="bg-paste pb-16 sm:pb-24">
        <Header settings={s} link={{ href: "/owner", text: "Reception desk" }} />
        <main className="mx-auto max-w-[1240px] px-5 pt-4 sm:px-8 sm:pt-6">
          <div id="book" className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[1.4fr_1fr]">
            <div>
          <h1 className="max-w-[13ch] text-[clamp(2.9rem,5.6vw,5.2rem)] font-extrabold leading-[0.95] tracking-[-0.035em]">Pick a tooth to pick your time.</h1>
          <p className="mt-5 max-w-[36rem] text-xl leading-snug">Top teeth are days. Bottom teeth are times. Ask at any hour, and the clinic replies to confirm.</p>
          {(open || rating) && <p className="mt-3 flex flex-wrap gap-x-6 font-semibold">{open && <span>{open}</span>}{rating && <span>{rating}</span>}</p>}

            <section aria-label="Choose a day and time" data-testid="slot-picker" ref={face} className={`mt-6 ${mine ? "happy" : ""}`}>
              <div aria-hidden="true" className="mb-5 flex justify-center gap-[18%]"><span className="eye"><span className="pupil" /></span><span className="eye"><span className="pupil" /></span></div>
              <div className="mouth">
                {!taken ? <p className="py-32 text-center text-lg text-white">Loading times</p> : !days.length ? <p className="px-6 py-32 text-center text-lg text-white">No times are open online right now. Please call the clinic.</p> : (
                  <>
                    <div className="teeth" role="group" aria-label="Day">
                      {days.map((d, n) => (
                        <button key={d.date} type="button" className="tooth tooth-top" style={curve(n, days.length, 12)} disabled={!free(d.slots)} aria-pressed={d === shown} aria-label={`${d.slots[0].split(" ")[0]}, ${formatDay(d.date)}, ${free(d.slots)} free`} onClick={() => { setDay(d.date); setSlot(""); setError(""); }}>
                          <span className="text-[17px]">{formatDay(d.date).split(" ")[0]}</span><span className="text-[22px] font-extrabold">{formatDay(d.date).split(" ")[1]}</span><span className="text-[14px] font-medium">{formatDay(d.date).split(" ")[2]}</span>
                        </button>
                      ))}
                    </div>
                    <div className="teeth teeth-bottom mt-12 sm:mt-16" role="group" aria-label="Time">
                      {shown?.slots.map((x, n, all) => {
                        const gone = taken.includes(x);
                        return (
                          <button key={x} type="button" data-testid={`slot-${x}`} className="tooth tooth-bottom" style={curve(n, all.length, 12)} disabled={gone} aria-pressed={x === chosen} aria-label={`${timeOf(x)}${gone ? ", taken" : ""}`} onClick={() => { setDay(shown.date); setSlot(x); setError(""); }}>
                            <span className="text-[19px] font-extrabold tabular-nums">{timeOf(x).split(" ")[0]}</span><span className="text-[14px] font-medium">{gone ? "taken" : timeOf(x).split(" ")[1]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </section>
            </div>

            {mine ? (
              <section ref={card} role="status" data-testid={justSent ? "confirmation-card" : "my-booking-card"} className="rounded-[28px] bg-white p-6 sm:p-8">
                <h2 className="text-3xl font-extrabold leading-tight">{mine.status === "confirmed" ? "You're booked" : mine.status === "declined" ? "Pick another time" : "Request received"}</h2>
                <p className="mt-3 text-lg">{mine.service}<br />{mine.date ? formatDay(mine.date) : mine.slot.split(" ")[0]} at {timeOf(mine.slot)}</p>
                {mine.status === "pending" && <p className="mt-3 text-soft">{mine.proposedSlot ? `The clinic can do ${mine.proposedSlot} instead. Please call or message them to agree it.` : "It isn't confirmed yet. The clinic will call you to confirm."}</p>}
                <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-t-2 border-line pt-5"><dt className="text-soft">Reference</dt><dd data-testid="booking-reference" className="font-bold tracking-wide">{mine.reference}</dd><dt className="text-soft">Status</dt><dd className="font-bold">{STATUS[mine.status]}</dd></dl>
                {error && <p role="alert" className="mt-4 font-semibold text-[#B3122F]">{error}</p>}
                <p className="mt-6 flex flex-wrap gap-x-6 gap-y-3 font-semibold">
                  {mine.status === "confirmed" && mine.date && <a className="underline underline-offset-4" download="appointment.ics" href={ics(mine, s)}>Add to my calendar</a>}
                  <button type="button" data-testid="cancel-my-booking" onClick={cancel} className="underline underline-offset-4">{mine.status === "declined" ? "Clear and start again" : "Cancel this request"}</button>
                </p>
              </section>
            ) : (
              <form onSubmit={send} noValidate className="rounded-[28px] bg-white p-6 sm:p-8" data-testid="details-form">
                {s.services.length ? (
                  <fieldset>
                    <legend className="text-xl font-bold">What&apos;s it for?</legend>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {s.services.map((v) => (
                        <label key={v.id} data-testid={`service-${v.name}`} className={`cursor-pointer rounded-full border-2 px-4 py-2 font-semibold transition-colors focus-within:ring-4 focus-within:ring-paste ${service === v.name ? "border-ink bg-ink text-white" : "border-[#7fa5a5] hover:border-ink"}`}>
                          <input type="radio" name="service" className="sr-only" checked={service === v.name} onChange={() => setService(v.name)} />{v.name}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : <p data-testid="no-services">The clinic hasn&apos;t added its services yet, so requests aren&apos;t open.</p>}
                <p aria-live="polite" data-testid="chosen-time" className={`mt-6 rounded-2xl px-4 py-3 text-lg font-bold ${chosen ? "bg-gold" : "bg-[#E3F6F2]"}`}>{chosen && shown ? `${formatDay(shown.date)} at ${timeOf(chosen)}` : "No time picked yet"}</p>
                <label className="mt-5 block font-semibold">Your name<input data-testid="booking-name" className="field" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
                <label className="mt-4 block font-semibold">Your phone<input data-testid="booking-phone" className="field" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
                {error && <p role="alert" data-testid="booking-error" className="mt-4 font-semibold text-[#B3122F]">{error}</p>}
                <button data-testid="confirm-booking" disabled={sending || !s.services.length} className="btn mt-6 w-full text-lg">{sending ? "Sending" : "Send request"}</button>
              </form>
            )}
          </div>
        </main>
      </div>

      <div className="mx-auto grid max-w-[1240px] gap-x-16 gap-y-16 px-5 py-20 sm:px-8 lg:grid-cols-2">
        <section>
          <h2 className="text-4xl font-extrabold">What we do</h2>
          <ul className="mt-6 border-t-2 border-line">
            {s.services.map((v) => (
              <li key={v.id} data-testid={`service-row-${v.name}`} className="grid grid-cols-[1fr_auto] items-baseline gap-x-8 gap-y-1 border-b-2 border-line py-4 sm:grid-cols-[1fr_6rem_auto]">
                <span><span className="block text-lg font-bold">{v.name}</span>{v.blurb && <span className="text-soft">{v.blurb}</span>}</span>
                <span className="text-soft">{[v.duration, v.price].filter(Boolean).join(", ")}</span>
                <a href="#book" onClick={() => setService(v.name)} className="font-semibold underline underline-offset-4">Ask for this<span className="sr-only">: {v.name}</span></a>
              </li>
            ))}
          </ul>
        </section>
        <div className="space-y-14">
          <Ask />
          <section>
            <h2 className="text-2xl font-extrabold">Before you come</h2>
            <dl className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-[7rem_1fr]">
              <dt className="text-soft">Hours</dt><dd>{s.hours || "Not listed yet"}</dd>
              {s.address && <><dt className="text-soft">Address</dt><dd>{s.address}</dd></>}
              {s.phone && <><dt className="text-soft">Phone</dt><dd>{s.phone}</dd></>}
              {s.email && <><dt className="text-soft">Email</dt><dd>{s.email}</dd></>}
              <dt className="text-soft">Bring</dt><dd>Photo ID, your insurance card if you have one, and a list of any medicines you take</dd>
            </dl>
          </section>
          <Lookup onFound={(b) => { setMine(b); setToken(""); setJustSent(false); document.getElementById("book")?.scrollIntoView(); }} />
        </div>
      </div>
      <footer className="bg-ink px-5 py-8 text-white sm:px-8"><div className="mx-auto flex max-w-[1240px] flex-wrap justify-between gap-4"><p>{s.tagline || s.businessName}</p><p>Built by <a className="underline underline-offset-4" href="https://amaeda.vercel.app">Amaeda Qureshi</a></p></div></footer>
    </div>
  );
}

function ics(b: Mine, s: ClinicSettings): string {
  const m = parseSlot(b.slot)?.minutes ?? 540, p = (n: number) => String(n).padStart(2, "0"), d = b.date!.replace(/-/g, "");
  const length = parseInt(s.services.find((v) => v.name === b.service)?.duration || "30", 10) || 30, end = m + length;
  const at = (n: number) => `${d}T${p(Math.floor(n / 60))}${p(n % 60)}00`;
  return `data:text/calendar;charset=utf8,${encodeURIComponent(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Smile booking//EN", "BEGIN:VEVENT", `UID:${b.reference}`, `DTSTART:${at(m)}`, `DTEND:${at(end)}`, `SUMMARY:${b.service}, ${s.businessName}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n"))}`;
}

function Ask() {
  const [q, setQ] = useState("");
  const [a, setA] = useState<{ q: string; a: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function ask(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true); setQ("");
    try {
      const d = await (await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text }) })).json();
      setA({ q: text, a: d.reply || d.error });
    } catch { setA({ q: text, a: "The answer didn't load. Try again in a moment." }); }
    finally { setBusy(false); }
  }
  return (
    <section data-testid="ask">
      <h2 className="text-2xl font-extrabold">Ask a question</h2>
      <form onSubmit={(e) => { e.preventDefault(); void ask(q); }} className="mt-4 flex gap-3">
        <label className="sr-only" htmlFor="ask-input">Your question</label>
        <input id="ask-input" data-testid="chat-input" className="field !mt-0" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder="Are you open on Sundays?" />
        <button data-testid="chat-send" className="btn shrink-0" disabled={busy || !q.trim()}>{busy ? "Asking" : "Ask"}</button>
      </form>
      <div role="status" data-testid="answer">{a && <p className="mt-4 rounded-2xl bg-[#E3F6F2] px-4 py-3"><span className="block font-bold">{a.q}</span>{a.a}</p>}</div>
    </section>
  );
}

function Lookup({ onFound }: { onFound: (b: Mine) => void }) {
  const [ref, setRef] = useState("");
  const [msg, setMsg] = useState("");
  async function find(e: React.FormEvent) {
    e.preventDefault(); setMsg("");
    try {
      const r = await fetch(`/api/bookings/lookup?reference=${encodeURIComponent(ref.trim().toUpperCase())}`), d = await r.json();
      if (r.ok) onFound(d.booking); else setMsg(d.error);
    } catch { setMsg("The request didn't load. Try again in a moment."); }
  }
  return (
    <section>
      <h2 className="text-2xl font-extrabold">Already sent a request?</h2>
      <form onSubmit={find} className="mt-4 flex gap-3" data-testid="booking-lookup">
        <label className="sr-only" htmlFor="lookup-ref">Your reference</label>
        <input id="lookup-ref" data-testid="lookup-ref" className="field !mt-0 uppercase" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="BK-K7Q2X9" autoComplete="off" />
        <button data-testid="lookup-submit" className="btn shrink-0">Find it</button>
      </form>
      {msg && <p role="alert" className="mt-3 font-semibold text-[#B3122F]">{msg}</p>}
    </section>
  );
}
