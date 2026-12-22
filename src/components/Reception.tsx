"use client";
import { useCallback, useEffect, useState } from "react";
import Header from "@/components/Header";
import OwnerBoard, { type SystemStatus } from "@/components/OwnerBoard";
import type { ClinicSettings } from "@/lib/settings";
import { useLive } from "@/lib/useLive";

type Bookings = React.ComponentProps<typeof OwnerBoard>["bookings"];
const send = (url: string, method: string, body?: object) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
const CLINIC = [["businessName", "Clinic name"], ["tagline", "Tagline"], ["ownerName", "Owner name"], ["phone", "Phone"], ["email", "Email"], ["address", "Address"], ["hours", "Opening hours, e.g. Mon–Thu 8 AM–5 PM · Fri–Sun Closed"], ["rating", "Rating, e.g. 4.9"], ["reviewCount", "Number of reviews"], ["ratingSource", "Where the rating is from"]] as const;
const SERVICE = [["name", "Name"], ["category", "Category"], ["duration", "Length, e.g. 45 mins"], ["price", "Price"], ["blurb", "Short description"]] as const;
const EMPTY = { name: "", category: "", duration: "", price: "", blurb: "" };

export default function Reception({ initial }: { initial: ClinicSettings }) {
  const [settings, setSettings] = useState(initial);
  const [form, setForm] = useState(initial);
  const [state, setState] = useState<"checking" | "out" | "in" | "off">("checking");
  const [bookings, setBookings] = useState<Bookings>([]);
  const [system, setSystem] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [login, setLogin] = useState({ email: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [service, setService] = useState(EMPTY);
  const [slot, setSlot] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const r = await fetch("/api/bookings");
      if (r.status === 401) { setState("out"); return; }
      if (!r.ok) throw new Error();
      setBookings((await r.json()).bookings || []); setState("in");
      const y = await fetch("/api/system"); if (y.ok) setSystem(await y.json());
    } catch { setError("The requests didn't load."); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    fetch("/api/auth/session").then((r) => r.json()).then((d) => { if (d.authenticated) void load(); else setState(d.configured === false ? "off" : "out"); }).catch(() => setState("out"));
  }, [load]);

  useLive(load, state === "in");

  async function signIn(e: React.FormEvent) {
    e.preventDefault(); setLoginError("");
    const r = await send("/api/auth/login", "POST", login).catch(() => null);
    if (r?.ok) { setLogin({ email: "", password: "" }); await load(); } else setLoginError((await r?.json().catch(() => null))?.error || "Those details don't match.");
  }
  async function change(url: string, body: object) {
    const r = await send(url, "POST", body);
    if (r.ok) await load(); else setError((await r.json().catch(() => ({}))).error || "That change wasn't saved.");
  }
  async function save(url: string, method: string, body: object | undefined, done: string) {
    setNote("");
    const r = await send(url, method, body), d = await r.json().catch(() => ({}));
    if (!r.ok) { setNote(d.error || "That wasn't saved."); return false; }
    const n = await (await fetch("/api/settings")).json(); setSettings(n.settings); setNote(done);
    return true;
  }

  return (
    <div className="min-h-screen">
      <div className="bg-paste"><Header settings={settings} link={{ href: "/", text: "Patient page" }} /></div>
      <main data-testid="owner-dashboard" className="mx-auto max-w-[1240px] px-5 pb-24 pt-10 sm:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h1 className="text-5xl font-extrabold">Reception desk</h1>
          {state === "in" && <button data-testid="owner-logout" className="font-semibold underline underline-offset-4" onClick={async () => { await send("/api/auth/logout", "POST"); setBookings([]); setState("out"); }}>Sign out</button>}
        </div>
        {state === "off" && <p className="mt-6 max-w-prose">Reception sign-in isn&apos;t set up on this deployment yet. The README explains how.</p>}
        {state === "out" && (
          <form data-testid="owner-login-form" onSubmit={signIn} className="mt-8 max-w-sm">
            <label className="block font-semibold">Email<input data-testid="owner-email" type="email" required autoComplete="email" className="field" value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} /></label>
            <label className="mt-4 block font-semibold">Password<input data-testid="owner-password" type="password" required autoComplete="current-password" className="field" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} /></label>
            {loginError && <p data-testid="login-error" role="alert" className="mt-4 font-semibold text-[#B3122F]">{loginError}</p>}
            <button data-testid="owner-login" className="btn mt-6">Sign in</button>
          </form>
        )}
        {state === "in" && (
          <>
            <OwnerBoard bookings={bookings} clinicName={settings.businessName || "Your Clinic"} slots={settings.availableSlots} system={system} loading={loading} error={error} onRetry={load}
              onStatus={(reference, status, proposedSlot) => change("/api/bookings/status", { reference, status, proposedSlot: proposedSlot || "" })}
              onCancel={(reference, token) => change("/api/bookings/cancel", { reference, token })}
              onClear={async () => { await send("/api/bookings", "DELETE"); await load(); }} />
            <details data-testid="clinic-settings" className="mt-14 border-t-2 border-line pt-6">
              <summary data-testid="settings-toggle" className="cursor-pointer text-2xl font-extrabold">Clinic details, services and times</summary>
              <p role="status" data-testid="settings-message" className="mt-3 min-h-6 font-semibold">{note}</p>
              <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void save("/api/settings", "PUT", Object.fromEntries(CLINIC.map(([k]) => [k, form[k]])), "Clinic details saved."); }}>
                {CLINIC.map(([k, label]) => <label key={k} className="block font-semibold">{label}<input data-testid={`clinic-${k}`} className="field" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>)}
                <div className="sm:col-span-2"><button data-testid="save-clinic" className="btn">Save clinic details</button></div>
              </form>
              <h2 className="mt-12 text-2xl font-extrabold">Services</h2>
              <ul className="mt-3 border-t-2 border-line">{settings.services.map((v) => <li key={v.id} data-testid={`settings-service-${v.name}`} className="flex justify-between gap-4 border-b-2 border-line py-3"><span><b>{v.name}</b> <span className="text-soft">{[v.duration, v.price].filter(Boolean).join(", ")}</span></span><button className="font-semibold underline underline-offset-4" onClick={() => save(`/api/settings/services?id=${encodeURIComponent(v.id)}`, "DELETE", undefined, `${v.name} removed.`)}>Remove<span className="sr-only"> {v.name}</span></button></li>)}</ul>
              <form className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5" onSubmit={async (e) => { e.preventDefault(); if (await save("/api/settings/services", "POST", service, `${service.name} added.`)) setService(EMPTY); }}>
                {SERVICE.map(([k, label]) => <label key={k} className="block font-semibold">{label}<input data-testid={`svc-${k}`} required={k === "name"} className="field" value={service[k]} onChange={(e) => setService({ ...service, [k]: e.target.value })} /></label>)}
                <div className="sm:col-span-2 lg:col-span-5"><button data-testid="add-service" className="btn">Add service</button></div>
              </form>
              <h2 className="mt-12 text-2xl font-extrabold">Times patients can ask for</h2>
              <ul className="mt-4 flex flex-wrap gap-2">{settings.availableSlots.map((x) => <li key={x} data-testid={`settings-slot-${x}`} className="flex gap-3 rounded-full border-2 border-line px-4 py-1.5">{x}<button aria-label={`Remove ${x}`} className="font-bold" onClick={() => save(`/api/settings/slots?slot=${encodeURIComponent(x)}`, "DELETE", undefined, `${x} removed.`)}>×</button></li>)}</ul>
              <form className="mt-5 flex max-w-md items-end gap-3" onSubmit={async (e) => { e.preventDefault(); if (await save("/api/settings/slots", "POST", { slot }, `${slot} added.`)) setSlot(""); }}>
                <label className="block flex-1 font-semibold">New time<input data-testid="slot-input" required className="field" value={slot} onChange={(e) => setSlot(e.target.value)} placeholder="Monday 9:00 AM" /></label><button data-testid="add-slot" className="btn shrink-0">Add time</button>
              </form>
            </details>
          </>
        )}
      </main>
    </div>
  );
}
