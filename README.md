# Marrow Bay Dental: ask for an appointment at any hour

A booking demo for small clinics. **The calendar is a smile:** top teeth are days,
bottom teeth are times, and the one you pick turns gold.

**Live:** https://amaeda.vercel.app/demos/clinic (this copy keeps requests in your own browser)

The clinic is **invented**. The demo is hidden from search engines, and visitors are
asked not to enter real details.

## What it does

- **Patients** pick a reason, a day and a time, then send a request. They can find or
  cancel it later with a reference number.
- **Reception** sees who is waiting, confirms or suggests another time, and opens a
  WhatsApp message that is already written.
- **Nobody is told they are booked until the clinic confirms.** Suggesting a time never
  confirms it.
- **Real dates, in the clinic's own time zone.** A taken time closes for that date only,
  and a declined request opens it again.
- **Questions** about hours and services are answered from the clinic's own settings.
  Gemini or OpenAI can be connected, and both are told not to invent facts.
- **Both sides stay current.** New requests appear at reception and the answer appears for the
  patient, with no reload.
- **Private by default.** The public page never shows a patient's name or phone number.

## Run it

```bash
npm install
npm run dev
npm run test:e2e      # 22 browser tests, on port 3000
```

Copy `.env.example` to `.env.local` for reception sign-in. Create the password hash with
the script in `scripts/`.

| Variable | What it does |
|---|---|
| `OWNER_EMAIL`, `OWNER_PASSWORD_HASH`, `OWNER_SESSION_SECRET` | Reception sign-in |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Saves requests permanently. Without them, storage is temporary |
| `RESEND_API_KEY`, `ALERT_EMAIL_TO`, `ALERT_EMAIL_FROM` | Emails the clinic about each request |
| `GEMINI_API_KEY` or `OPENAI_API_KEY` | Smarter answers to questions |
| `CLINIC_PRESET=all-smiles` | Private pitch version with one real clinic's published details |

## Built with

Next.js 14, TypeScript, React 18, Tailwind CSS and Playwright.
