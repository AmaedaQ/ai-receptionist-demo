# AI Receptionist & After-Hours Booking

A working AI receptionist for a clinic: patients chat and book appointments
online, the owner sees every booking in a protected dashboard.

**Live:** https://ai-receptionist-demo-amaedas-projects.vercel.app/

## Sample clinic by default

The public demo uses an **invented clinic**. Nothing in it belongs to a real practice, and
requests sent there do not reach anyone. A private pitch deployment can set
`CLINIC_PRESET=all-smiles` to start with the verified details below instead.

## What makes it usable, not just a demo

- **Real dates.** Every request has a calendar date, so a time is blocked for that day only.
- **Clinic alerts.** Set `RESEND_API_KEY` and `ALERT_EMAIL_TO` to email the clinic about each request.
- **Reception dashboard.** Requests waiting for a reply, today's schedule, and WhatsApp messages written and ready to send.
- **Honest status.** The dashboard says so when bookings are not saved permanently or alerts are off.

## The All Smiles preset — verified, nothing invented

The defaults are the **verified facts about All Smiles Dentistry**
(checked 5 Dec 2026 on Google Maps and on the clinic's own website
dentistrylakestevens.com):

- **Address:** 9623 32nd St SE Ste B105, Lake Stevens, WA 98258, USA
- **Phone:** 425-335-1111 (the clinic's own website — Google Maps shows a
  different number, +1 425-400-2789; the conflict is unresolved, so only
  the website number is shown) · **Email:** info@dentistrylakestevens.com
- **Hours:** Mon–Thu 8 AM–5 PM, Fri–Sun Closed — the header badge is
  computed from these hours and the real clock, so it never says "Open
  now" on a closed day.
- **Rating:** 4.9 stars, 343 reviews — shown only with its source,
  "Google Maps". No invented reviews anywhere.
- **Services:** the four offerings listed on Google Maps (Cosmetic
  dentistry, Emergency services, Pediatric care, Sedation dentistry) —
  names only; no prices or durations were published anywhere, so none
  are set. The owner can add prices/durations in the dashboard.
- **Theme:** warm mint + orange, matched to the clinic's own site —
  white base, pale mint #DFF2E9, warm orange #E67E22 CTAs, charcoal
  #262626 footer. The hero photo is generic bright dental photography,
  never presented as the clinic's own team or surgery.

Everything is owner-editable in the Owner Dashboard (Clinic settings).
No prices, reviews, ratings, staff names or photos are invented.

## Booking model — requests, not confirmed appointments

The clinic has **no online self-scheduling** — its website only takes
callback requests and the office calls back. This app fills that gap
honestly: a patient picks a service + a **preferred** time, and the
result is a **booking request** ("Request received — the clinic will
call you to confirm your time"), never a confirmed appointment. Each
request has a reference ID (e.g. `BK-K7Q2X9`); the patient finds it
again with "Find my booking" — the lookup shows service, slot and
status only, never a name or phone. The owner confirms / declines /
suggests another time in the dashboard after calling the patient.
Bookings are private: the public page never shows a booking's name or
phone, and rescheduling/cancelling needs the reference + the secret
cancel token (or the owner dashboard).

Bookings made here are real records in the app's booking list (create,
list, confirm/decline, cancel, double-request protection). SMS alerts
are labelled "Simulated" unless Twilio is configured — no real text is
sent otherwise, and the app never claims one was sent.

## What it does

- **Simple by design:** one thing per screen, 3 taps to request (service → preferred time → done), big clear buttons, plain words.
- **Two pages:** `/` home (hero + chat + services) and `/owner` dashboard — the dashboard is its own route, never buried below the fold. The chat is a fixed-height flex column (dvh-based, internal scroll only) that is never cropped.
- **Owner dashboard behind sign-in:** visitors can chat and send booking requests; only the signed-in owner can see bookings, confirm/decline requests, change clinic settings, add/remove services and slots, or clear bookings. Unauthenticated requests to bookings and settings writes return 401.
- **Owner-editable clinic settings:** clinic name, tagline, owner name, phone, address, opening hours; services (name, category, duration, price, description — only the name is required, the rest show only when set); available slots (e.g. "Monday 9:00 AM"). API: `GET /api/settings`, `PUT /api/settings`, `POST/DELETE /api/settings/services`, `POST/DELETE /api/settings/slots`, `DELETE /api/settings` (reset to empty).
- **Real persistence:** Upstash Redis free tier when configured (bookings and settings survive restarts and are shared across Vercel instances); local JSON files / in-memory fallback when not.
- **Agentic AI:** Google Gemini free tier (Google AI Studio key) — the agent only gets facts the owner entered and is told to say it does not know a fact rather than invent one. Falls back to OpenAI, then to honest deterministic replies. The chat never breaks if no key is set.
- **n8n-ready:** every booking POSTs a `booking.created` event to `N8N_WEBHOOK_URL` when set, for SMS/email/CRM workflows. Fire-and-forget — it never blocks the booking.
- **Security:** scrypt-hashed owner password (env only), HMAC-signed httpOnly session cookie (12h), rate limiting on chat / booking / login, input validation on every API input, security headers (`X-Frame-Options`, `nosniff`, referrer + permissions policy).

## Tech stack

Next.js 14 (App Router) · TypeScript · React 18 · Tailwind CSS · System font stacks (Georgia serif display + system sans — `next/font/google` was removed because it fails the Vercel build when Google Fonts is unreachable) · Playwright (E2E tests) · Upstash Redis REST (optional) · Gemini 2.0 Flash (optional) · Twilio (optional, otherwise simulated SMS).

## Setup — environment variables

Copy `.env.example` to `.env.local` (local) or set them in Vercel → Project → Settings → Environment Variables (production). **Never commit real values.**

| Variable | Required? | What it does |
|---|---|---|
| `OWNER_EMAIL` | Yes, for dashboard | Owner sign-in email |
| `OWNER_PASSWORD_HASH` | Yes, for dashboard | scrypt hash from `node scripts/hash-password.mjs` — format `scrypt$<salt>$<hash>` |
| `OWNER_SESSION_SECRET` | Recommended | Long random string signing session cookies |
| `GEMINI_API_KEY` | No | Free Google AI Studio key for the agentic AI path; without it the honest fallback replies are used |
| `OPENAI_API_KEY` | No | Fallback AI if Gemini is unset |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | No | Free Upstash Redis database — bookings and settings persist across restarts/instances; without them the JSON file / memory fallback is used |
| `N8N_WEBHOOK_URL` | No | n8n webhook receiving `booking.created` events |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_PHONE_NUMBER` | No | Real SMS; otherwise SMS logs in the dashboard are labelled Simulated |
| `RESEND_API_KEY` | No | Reserved for email (not wired yet) |

Generate the owner password hash:

```bash
node scripts/hash-password.mjs
# paste the printed OWNER_PASSWORD_HASH into .env.local / Vercel env vars
```

Reset a forgotten owner password: generate a new hash the same way and replace `OWNER_PASSWORD_HASH` in Vercel (then redeploy or wait for the next deploy — env changes apply on deploy).

## First run (owner)

1. Sign in to the Owner Dashboard at `/owner` (header "Owner" link).
2. In **Clinic settings**, check the clinic name, phone, address and hours — the verified defaults are already there; change anything that is wrong.
3. Add services (name required; duration and price optional) and available slots (e.g. "Monday 9:00 AM").
4. The public page updates immediately — patients can now book.

## Run Locally
```bash
npm install
cp .env.example .env.local   # fill in OWNER_* at minimum to use the dashboard
npm run dev
# Open http://localhost:3000
```

## Run E2E Tests
```bash
npm install
npx playwright install chromium
npm run test:e2e
```
Playwright auto-starts the dev server on port 3000 with test-only owner credentials (`owner@allsmiles.test` / `owner-test-pass`, hash in `playwright.config.ts` — test-only, never a real credential). 9 tests: page load with no fake ratings, hours answer, full booking + dashboard SMS, double-booking guard, clear bookings, unauthenticated-access rejection (401, including settings writes), owner adding a service from the dashboard, honest empty state with no settings, and chat not inventing hours when none are set. Tests seed their own test-only clinic data through the owner settings API; the app itself ships empty.

## Design

- **Identity:** calm clinical — deep teal `#0E7C6B`, mint-grey `#F7FAF9`, Georgia serif display + system sans.
- **Layout:** utility bar (hours + phone, only when set) → sticky glass header → 7:5 hero + elevated chat → services → "How it works" (3 steps) → full-width Owner Dashboard (KPI cards + clinic settings + booking rows) → footer. No demo banner, no 3-column split.
- **Booking:** 4 micro-steps (Service → Slot → Details → Done) with a "Next available" shortcut; slot chips, name + phone only, confirmation card with "Add to calendar".
- **Dark + light mode:** class-based, header toggle, persisted in `localStorage`, respects `prefers-color-scheme`, no flash on load.
- **Mobile-first:** single column, chat 600px tall, slot chips ≥44px, sticky Book CTA.
- **Micro-interactions:** message fade-in, typing indicator, hover/focus states, press scale, success toast (4.5s auto-dismiss).
- **Loading / empty / error states:** dashboard skeleton, retryable error, clear empty states (no services, no slots, no bookings); chat error message if the assistant is unreachable.
- **Accessibility:** semantic landmarks, skip-to-chat link, `role="log"` + `aria-live="polite"` chat, visible focus rings, labelled fields, `aria-current="step"` progress, `prefers-reduced-motion` disables animation.

## Folder Structure
```
src/config/clientConfig.ts   # brand colours only — no clinic facts live here
src/lib/settings.ts          # clinic settings type + defaults (empty) + persistence
src/app/page.tsx             # hero + chat widget + services + owner dashboard (sign-in gated)
src/app/api/settings/route.ts            # GET public settings / PUT + DELETE (owner)
src/app/api/settings/services/route.ts   # POST + DELETE services (owner)
src/app/api/settings/slots/route.ts      # POST + DELETE slots (owner)
src/app/api/chat/route.ts    # POST /api/chat (Gemini → OpenAI → honest fallback), rate-limited
src/app/api/bookings/route.ts# GET/POST/DELETE /api/bookings (GET/DELETE owner-only), double-booking guard, n8n webhook
src/app/api/bookings/slots/route.ts # GET public taken-slot labels only (no patient data)
src/app/api/auth/login|logout|session/route.ts # owner sign-in (scrypt + HMAC cookie)
src/lib/auth.ts              # owner password verify + session tokens
src/lib/rateLimit.ts         # in-memory fixed-window limiter
src/lib/store.ts             # Upstash Redis → JSON file → memory persistence + Twilio + n8n notify
scripts/hash-password.mjs    # generate OWNER_PASSWORD_HASH
scripts/screenshot.mjs       # desktop/mobile screenshots
tests/booking-flow.spec.ts   # Playwright E2E (9 tests)
```
