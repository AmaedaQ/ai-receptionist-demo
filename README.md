# AI Receptionist & After-Hours Booking — All Smiles Dentistry

White-label **production-ready demo** for **All Smiles Dentistry** — re-brand in 30 seconds via `src/config/clientConfig.ts`. This is a working product demo built to show what an AI receptionist could do for a small clinic; it is **not** a live product used by the clinic and no real patients or bookings are involved.

**Live:** https://ai-receptionist-demo-amaedas-projects.vercel.app/

## What makes this production-level

- **Simple by design:** one thing per screen, 3 taps to book (service → slot → done), big clear buttons, plain words. Nobody should have to think to use it.
- **Owner dashboard behind sign-in:** visitors can chat and book; only the signed-in owner can see bookings, SMS logs, or reset data. Unauthenticated requests to the bookings list return 401.
- **Real persistence:** Upstash Redis free tier when configured (bookings survive restarts and are shared across Vercel instances); local JSON file / in-memory fallback when not.
- **Agentic AI:** Google Gemini free tier (Google AI Studio key) — the agent understands booking intent and asks one clarifying question at a time. Falls back to OpenAI, then to deterministic mock replies. The chat never breaks if no key is set.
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
| `GEMINI_API_KEY` | No | Free Google AI Studio key for the agentic AI path; without it the mock replies are used |
| `OPENAI_API_KEY` | No | Fallback AI if Gemini is unset |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | No | Free Upstash Redis database — bookings persist across restarts/instances; without them the JSON file / memory fallback is used |
| `N8N_WEBHOOK_URL` | No | n8n webhook receiving `booking.created` events |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_PHONE_NUMBER` | No | Real SMS; otherwise simulated SMS logs in the dashboard |
| `RESEND_API_KEY` | No | Reserved for email (not wired yet) |

Generate the owner password hash:

```bash
node scripts/hash-password.mjs
# paste the printed OWNER_PASSWORD_HASH into .env.local / Vercel env vars
```

Reset a forgotten owner password: generate a new hash the same way and replace `OWNER_PASSWORD_HASH` in Vercel (then redeploy or wait for the next deploy — env changes apply on deploy).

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
Playwright auto-starts the dev server on port 3000 with test-only owner credentials (`owner@allsmiles.test` / `owner-test-pass`, hash in `playwright.config.ts` — test-only, never a real credential). 6 tests: page load, hours answer, full booking + dashboard SMS, double-booking guard, reset, and unauthenticated-access rejection (401).

## Demo Script (60s)
1. Show the trust pill + hero, tap a service card.
2. Ask "What are your hours?" in chat.
3. Click "Emergency tooth pain", pick Monday 9:00 AM, enter Sarah Johnson / 4255550142, confirm.
4. Sign in to the Owner Dashboard (owner email + password) — show booking + patient SMS + owner alert live.
5. Hit "Reset Demo Data" before re-recording.

## Design — 2026 UI/UX (production rebuild)

- **Identity:** calm clinical — deep teal `#0E7C6B`, mint-grey `#F7FAF9`, Fraunces display + Inter body, real surgery photo in the hero.
- **Layout:** utility bar (open hours + phone) → sticky glass header → 7:5 hero + elevated chat → "How it works" (3 steps) → full-width Owner Dashboard (KPI cards + booking rows) → footer. No black demo banner, no 3-column split, no developer controls in the header.
- **Booking:** 4 micro-steps (Service → Slot → Details → Done) with a "Next available" shortcut; slot chips, name + phone only, confirmation card with "Book another".
- **Dark + light mode:** class-based, header toggle, persisted in `localStorage`, respects `prefers-color-scheme`, no flash on load.
- **Mobile-first:** single column, chat 600px tall, slot chips ≥44px, sticky Book CTA.
- **Micro-interactions:** message fade-in, typing indicator, hover/focus states, press scale, success toast (4.5s auto-dismiss).
- **Loading / empty / error states:** dashboard skeleton, retryable error, clear empty state; chat error message if the assistant is unreachable.
- **Accessibility:** semantic landmarks, skip-to-chat link, `role="log"` + `aria-live="polite"` chat, visible focus rings, labelled fields, `aria-current="step"` progress, `prefers-reduced-motion` disables animation.

## Folder Structure
```
src/config/clientConfig.ts   # single white-label config
src/app/page.tsx             # hero + chat widget + owner dashboard (sign-in gated)
src/app/api/chat/route.ts    # POST /api/chat (Gemini → OpenAI → mock fallback), rate-limited
src/app/api/bookings/route.ts# GET/POST/DELETE /api/bookings (GET/DELETE owner-only), double-booking guard, n8n webhook
src/app/api/bookings/slots/route.ts # GET public taken-slot labels only (no patient data)
src/app/api/auth/login|logout|session/route.ts # owner sign-in (scrypt + HMAC cookie)
src/lib/auth.ts              # owner password verify + session tokens
src/lib/rateLimit.ts         # in-memory fixed-window limiter
src/lib/store.ts             # Upstash Redis → JSON file → memory persistence + Twilio + n8n notify
scripts/hash-password.mjs    # generate OWNER_PASSWORD_HASH
scripts/screenshot.mjs       # desktop/mobile screenshots
tests/booking-flow.spec.ts   # Playwright E2E (6 tests)
```
