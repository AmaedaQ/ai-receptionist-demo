# AI Receptionist & After-Hours Booking Prototype

White-label **demo** for **All Smiles Dentistry** — re-brand in 30 seconds via `src/config/clientConfig.ts`. This is a working prototype built to show what an AI receptionist could do for a small clinic; it is **not** a live product used by the clinic and no real patients or bookings are involved.

## Tech stack

Next.js 14 (App Router) · TypeScript · React 18 · Tailwind CSS · Playwright (E2E tests) · JSON-file persistence (`data/bookings.json`, created automatically) · OpenAI `gpt-4o-mini` when a key is set, otherwise a deterministic mock AI · Twilio when keys are set, otherwise simulated SMS logs in the Owner Dashboard.

Works 100% locally with **no paid keys**. If `OPENAI_API_KEY` is set it uses OpenAI `gpt-4o-mini`; if Twilio keys are set it sends real SMS. Otherwise it uses a deterministic fallback AI + simulated SMS logs shown in the Owner Dashboard.

## Folder Structure
```
src/config/clientConfig.ts   # single white-label config
src/app/page.tsx             # hero + chat widget + owner dashboard
src/app/api/chat/route.ts    # POST /api/chat (OpenAI or fallback)
src/app/api/bookings/route.ts# GET/POST/DELETE /api/bookings, double-booking guard
src/lib/store.ts             # data/bookings.json persistence + Twilio sender
data/bookings.json           # persisted bookings (created automatically)
tests/booking-flow.spec.ts   # Playwright E2E (5 tests)
```

## Run Locally
```bash
npm install
cp .env.example .env.local   # optional - leave keys blank for mock mode
npm run dev
# Open http://localhost:3000
```

## Run E2E Tests
```bash
npm install
npx playwright install chromium
npm run test:e2e
```
Playwright auto-starts the dev server on port 3000.

## Demo Script (60s Loom)
1. Show the closed-weekend banner + hero.
2. Ask "What are your hours?" in chat.
3. Click "Emergency tooth pain", pick Monday 9:00 AM, enter Sarah Johnson / 4255550142, confirm.
4. Toggle Owner Dashboard — show booking + patient SMS + owner alert live.
5. Hit "Reset Demo Data" before re-recording.

## Design — 2026 UI/UX

- **Design tokens:** consistent spacing / type scale and soft shadows via `tailwind.config.ts`; brand colour comes from the white-label config (`--brand` CSS variable), so re-branding keeps the whole UI in sync.
- **Dark + light mode:** class-based dark mode with a header toggle, persisted in `localStorage`, respects `prefers-color-scheme` on first visit, and an inline script in `layout.tsx` applies the theme before first paint (no flash).
- **Mobile-first:** hero, chat and dashboard stack on small screens; chat widget is 600px tall on mobile (720px on desktop); header wraps and contact details collapse below `md`.
- **Micro-interactions:** message fade-in, typing indicator while the assistant replies, hover/focus states on every control, press scale on primary buttons, success toast on booking confirmation.
- **Loading / empty / error states:** dashboard shows skeleton cards while loading, a retryable error state if the feed fails, and a clear empty state; chat shows an error message if the assistant is unreachable instead of failing silently.
- **Accessibility:** semantic landmarks, skip-to-chat link, `role="log"` + `aria-live="polite"` chat, visible focus rings, labelled form fields, `aria-current="step"` booking progress, and `prefers-reduced-motion` disables animation.
