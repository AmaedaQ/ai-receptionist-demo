import { clinicNow, nextSlotDate } from "../src/lib/hours";
import { test, expect, request as pwRequest } from "@playwright/test";

// Owner login for the dashboard. The dev server runs with test-only owner
// credentials (see playwright.config.ts): owner@allsmiles.test / owner-test-pass.
//
// NOTE: the app ships with VERIFIED clinic defaults (All Smiles Dentistry:
// real address, website phone, hours, Google Maps rating). These tests
// seed test-only values through the owner settings API before each test,
// so the booking flow can run. The seeded names/prices are test fixtures,
// not app defaults. The booking model is REQUESTS, not confirmed
// appointments: a request is "Pending confirmation" until the owner
// confirms it in /owner after calling the patient.
async function loginAsOwner(request: any) {
  const res = await request.post("/api/auth/login", {
    data: { email: "owner@allsmiles.test", password: "owner-test-pass" },
  });
  expect(res.status()).toBe(200);
}

async function seedSettings(request: any) {
  await request.delete("/api/settings");
  const put = await request.put("/api/settings", {
    data: {
      businessName: "Test Clinic",
      tagline: "Test tagline",
      hours: "Mon–Thu: 8:00 AM – 5:00 PM | Fri–Sun: Closed",
      phone: "4255550100",
      address: "1 Test Street",
    },
  });
  expect(put.status()).toBe(200);
  // The reset restores the verified defaults (4 real services) — remove
  // them first so the fixture is exactly the 4 test services below.
  // Otherwise the picker/idle list holds 8 rows and "all 4 visible"
  // assertions measure the wrong rows.
  for (const id of ["svc_cosmetic", "svc_emergency", "svc_pediatric", "svc_sedation"]) {
    const del = await request.delete(`/api/settings/services?id=${id}`);
    expect(del.status()).toBe(200);
  }
  for (const svc of [
    { name: "Routine Exam & Cleaning", category: "Check-up", duration: "45 mins", price: "$120", blurb: "Check-up, polish & X-rays" },
    { name: "Emergency Dental Visit", category: "Urgent", duration: "60 mins", price: "$95 Exam", blurb: "Same-day pain relief" },
    { name: "Dental Implants Consult", category: "Consults", duration: "45 mins", price: "Free Consult", blurb: "X-ray review & treatment plan" },
    { name: "Root Canal Treatment", category: "General", duration: "60 mins", price: "$180", blurb: "Save your natural tooth" },
  ]) {
    const r = await request.post("/api/settings/services", { data: svc });
    expect(r.status()).toBe(201);
  }
  // Reset restores the verified defaults, which already include the 28
  // Mon–Thu hourly slots — so a seed slot that is already there is fine.
  // (The duplicate check on the endpoint itself is still correct behaviour.)
  for (const slot of ["Monday 9:00 AM", "Monday 11:30 AM", "Tuesday 2:00 PM", "Wednesday 10:00 AM", "Thursday 3:30 PM"]) {
    const r = await request.post("/api/settings/slots", { data: { slot } });
    expect([201, 400]).toContain(r.status());
  }
}

test.beforeEach(async ({ request }) => {
  await loginAsOwner(request);
  await request.delete("/api/bookings");
  await seedSettings(request);
});

async function bookFlow(page: any, opts: { serviceTestId: string; slot: string; name: string; phone: string }) {
  await page.goto("/");
  await page.getByRole("button", { name: "Schedule your visit", exact: true }).first().click();
  await page.getByTestId(opts.serviceTestId).click();
  // The slot step shows one day's times at a time — tap the day first
  // (the default day is the first with a free slot, so a later day's
  // grid is hidden until its day chip is tapped).
  const day = opts.slot.split(" ")[0];
  await page.getByRole("button", { name: new RegExp(`^${day},`) }).click();
  await page.getByTestId(`slot-${opts.slot}`).click();
  await page.getByTestId("booking-name").fill(opts.name);
  await page.getByTestId("booking-phone").fill(opts.phone);
  await page.getByTestId("confirm-booking").click();
}

test("1. Page loads with AI Receptionist widget visible, real rating with source, no fake reviews", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("chat-widget")).toBeVisible();
  // Compact header: clinic name + Online status + Call link (no long subtitle).
  await expect(page.getByTestId("chat-widget")).toContainText(/Online|Open now|Closed/);
  await expect(page.getByTestId("chat-call-link")).toBeVisible();
  // Input has a labelled Send button, not a tiny arrow.
  await expect(page.getByTestId("chat-send")).toHaveText("Send");
  // Real rating WITH its source is allowed (verified Google Maps data).
  await expect(page.getByText("4.9 · 343 reviews on Google Maps").first()).toBeVisible();
  // No invented reviews, patient counts or fake urgency anywhere.
  await expect(page.getByText("900+ patients")).toHaveCount(0);
  await expect(page.getByText("What patients say")).toHaveCount(0);
  await expect(page.getByText("Sarah J.")).toHaveCount(0);
  await expect(page.getByText("Marcus T.")).toHaveCount(0);
  await expect(page.getByText("Priya K.")).toHaveCount(0);
  await expect(page.getByText("POPULAR RIGHT NOW")).toHaveCount(0);
  await expect(page.getByText("5 slots left")).toHaveCount(0);
});

test("2. Asking 'What are your hours?' returns the owner's configured hours", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("chat-input").fill("What are your hours?");
  await page.getByTestId("chat-send").click();
  // Scope to the chat log: the same hours also appear in the utility bar
  // and footer, so an unscoped getByText matches more than one element.
  const chat = page.getByTestId("chat-widget");
  await expect(chat.getByText(/Mon.*Thu: 8:00 AM/)).toBeVisible();
  await expect(chat.getByText(/Fri–Sun: Closed/)).toBeVisible();
});

test("3. Full booking-request flow: reference ID, pending status, owner can confirm", async ({ page }) => {
  await bookFlow(page, {
    serviceTestId: "service-Emergency Dental Visit",
    slot: "Monday 9:00 AM",
    name: "Sarah Johnson",
    phone: "4255550142",
  });
  // Confirmation is a REQUEST, never a confirmed appointment, never an SMS claim.
  await expect(page.getByTestId("confirmation-card")).toBeVisible();
  await expect(page.getByTestId("confirmation-card")).toContainText("Request received");
  await expect(page.getByTestId("confirmation-card")).toContainText("will call you to confirm");
  await expect(page.getByTestId("confirmation-card")).not.toContainText("You're booked");
  const ref = await page.getByTestId("booking-reference").textContent();
  expect(ref).toMatch(/^BK-[A-Z0-9]{6}$/);
  // Owner dashboard is its own route (/owner) behind sign-in.
  await page.goto("/owner");
  await page.getByTestId("owner-email").fill("owner@allsmiles.test");
  await page.getByTestId("owner-password").fill("owner-test-pass");
  await page.getByTestId("owner-login").click();
  const dashboard = page.getByTestId("owner-dashboard");
  await expect(dashboard).toContainText("Sarah Johnson");
  await expect(dashboard).toContainText("Pending confirmation");
  await expect(dashboard).toContainText(ref as string);
  await expect(dashboard).toContainText("your request for Emergency Dental Visit at Test Clinic on Monday 9:00 AM was received");
  // Owner confirms the request after calling the patient.
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(dashboard).toContainText("Confirmed");
});

test("4. Double-requesting the same preferred time shows a clear validation error", async ({ page, request }) => {
  // First request via API
  const first = await request.post("/api/bookings", {
    data: { service: "Routine Exam & Cleaning", slot: "Tuesday 2:00 PM", name: "First Patient", phone: "4255550111" },
  });
  expect(first.status()).toBe(201);
  // Second request same slot via API must be rejected
  const second = await request.post("/api/bookings", {
    data: { service: "Routine Exam & Cleaning", slot: "Tuesday 2:00 PM", name: "Second Patient", phone: "4255550222" },
  });
  expect(second.status()).toBe(409);
  const body = await second.json();
  expect(body.error).toContain("already been requested");
  // UI: slot shows as Requested/disabled
  await page.goto("/");
  await page.getByRole("button", { name: "Schedule your visit", exact: true }).first().click();
  await page.getByTestId("service-Routine Exam & Cleaning").click();
  await expect(page.getByTestId("slot-Tuesday 2:00 PM")).toBeDisabled();
});

test("5. Clicking 'Clear all bookings' clears test requests cleanly", async ({ page, request }) => {
  const created = await request.post("/api/bookings", {
    data: { service: "Dental Implants Consult", slot: "Wednesday 10:00 AM", name: "Reset Tester", phone: "4255550333" },
  });
  expect(created.status()).toBe(201);
  await page.goto("/owner");
  await page.getByTestId("owner-email").fill("owner@allsmiles.test");
  await page.getByTestId("owner-password").fill("owner-test-pass");
  await page.getByTestId("owner-login").click();
  await expect(page.getByTestId("owner-dashboard")).toContainText("Reset Tester");
  page.once("dialog", d => d.accept());
  await page.getByTestId("reset-demo").click();
  await expect(page.getByTestId("no-bookings")).toBeVisible();
  await expect(page.getByTestId("owner-dashboard")).not.toContainText("Reset Tester");
  const after = await (await request.get("/api/bookings")).json();
  expect(after.bookings).toHaveLength(0);
});

test("6. Bookings list and reset reject unauthenticated requests", async ({ request }) => {
  // Fresh unauthenticated context — no login cookie here.
  const fresh = await pwRequest.newContext({ baseURL: "http://127.0.0.1:3000" });
  const list = await fresh.get("/api/bookings");
  expect(list.status()).toBe(401);
  const del = await fresh.delete("/api/bookings");
  expect(del.status()).toBe(401);
  const badLogin = await fresh.post("/api/auth/login", {
    data: { email: "owner@allsmiles.test", password: "wrong-password" },
  });
  expect(badLogin.status()).toBe(401);
  // Settings writes also reject unauthenticated requests.
  const put = await fresh.put("/api/settings", { data: { businessName: "Hacker Clinic" } });
  expect(put.status()).toBe(401);
  const addSvc = await fresh.post("/api/settings/services", { data: { name: "Fake Service" } });
  expect(addSvc.status()).toBe(401);
  const status = await fresh.post("/api/bookings/status", { data: { reference: "BK-AAAAAA", status: "confirmed" } });
  expect(status.status()).toBe(401);
  await fresh.dispose();
});

test("7. Owner can add a service from the dashboard and it appears publicly", async ({ page }) => {
  await page.goto("/owner");
  await page.getByTestId("owner-email").fill("owner@allsmiles.test");
  await page.getByTestId("owner-password").fill("owner-test-pass");
  await page.getByTestId("owner-login").click();
  await page.getByTestId("settings-toggle").click();
  await page.getByTestId("svc-name").fill("Teeth Whitening");
  await page.getByTestId("svc-duration").fill("60 mins");
  await page.getByTestId("svc-price").fill("$150");
  await page.getByTestId("add-service").click();
  await expect(page.getByTestId("settings-service-Teeth Whitening")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("service-row-Teeth Whitening")).toBeVisible();
  await expect(page.getByTestId("service-row-Teeth Whitening")).toContainText("$150");
});

test("8. Reset settings show the real verified clinic data, no fake reviews", async ({ page, request }) => {
  await request.delete("/api/settings");
  await request.delete("/api/bookings");
  await page.goto("/");
  await expect(page.getByText("All Smiles Dentistry").first()).toBeVisible();
  await expect(page.getByText("9623 32nd St SE Ste B105, Lake Stevens, WA 98258, USA").first()).toBeVisible();
  await expect(page.getByText("425-335-1111").first()).toBeVisible();
  await expect(page.getByText("4.9 · 343 reviews on Google Maps").first()).toBeVisible();
  // The four services listed on Google Maps are there; no prices invented.
  await expect(page.getByTestId("service-row-Cosmetic dentistry")).toBeVisible();
  await expect(page.getByTestId("service-row-Emergency services")).toBeVisible();
  // No invented reviews or patient counts anywhere.
  await expect(page.getByText("Sarah J.")).toHaveCount(0);
  await expect(page.getByText("What patients say")).toHaveCount(0);
  await expect(page.getByText("900+ patients")).toHaveCount(0);
});

test("9. Chat does not invent hours when none are set", async ({ page, request }) => {
  await request.put("/api/settings", { data: { hours: "" } });
  await page.goto("/");
  await page.getByTestId("chat-input").fill("What are your hours?");
  await page.getByTestId("chat-send").click();
  await expect(page.getByText(/hasn't shared its opening hours yet/)).toBeVisible();
});

test("10. A booking is private: homepage never shows the patient's name/phone, lookup reveals only service/slot/status", async ({ page, request }) => {
  const created = await request.post("/api/bookings", {
    data: { service: "Routine Exam & Cleaning", slot: "Thursday 3:30 PM", name: "Private Patient", phone: "4255550999" },
  });
  expect(created.status()).toBe(201);
  const booking = (await created.json()).booking;
  expect(booking.reference).toMatch(/^BK-[A-Z0-9]{6}$/);
  // The public homepage must not contain the patient's name or phone.
  const html = await (await request.get("/")).text();
  expect(html).not.toContain("Private Patient");
  expect(html).not.toContain("4255550999");
  // Lookup by reference returns service/slot/status only — no name/phone.
  const lookup = await request.get(`/api/bookings/lookup?reference=${booking.reference}`);
  expect(lookup.status()).toBe(200);
  const found = (await lookup.json()).booking;
  expect(found.service).toBe("Routine Exam & Cleaning");
  expect(found.slot).toBe("Thursday 3:30 PM");
  expect(found.status).toBe("pending");
  expect(JSON.stringify(found)).not.toContain("Private Patient");
  expect(JSON.stringify(found)).not.toContain("4255550999");
  // Cancelling needs the secret token, not just the reference.
  const badCancel = await request.post("/api/bookings/cancel", { data: { reference: booking.reference, token: "wrong-token" } });
  expect(badCancel.status()).toBe(403);
  const goodCancel = await request.post("/api/bookings/cancel", { data: { reference: booking.reference, token: booking.cancelToken } });
  expect(goodCancel.status()).toBe(200);
});

test("11. A booking request survives a reload — 'My booking' shows by reference", async ({ page }) => {
  await bookFlow(page, {
    serviceTestId: "service-Routine Exam & Cleaning",
    slot: "Monday 11:30 AM",
    name: "Reload Tester",
    phone: "4255550777",
  });
  const ref = await page.getByTestId("booking-reference").textContent();
  expect(ref).toMatch(/^BK-[A-Z0-9]{6}$/);
  await page.reload();
  await expect(page.getByTestId("my-booking-card")).toBeVisible();
  await expect(page.getByTestId("my-booking-card")).toContainText("Routine Exam & Cleaning");
  await expect(page.getByTestId("my-booking-card")).toContainText("Monday 11:30 AM");
  await expect(page.getByTestId("my-booking-card")).toContainText(ref as string);
  await expect(page.getByTestId("my-booking-card")).toContainText("Pending confirmation");
  // ...and never the patient's name or phone.
  await expect(page.getByTestId("my-booking-card")).not.toContainText("Reload Tester");
  await expect(page.getByTestId("my-booking-card")).not.toContainText("4255550777");
});

test("12. Open-now badge reflects the real hours and the real day", async ({ page }) => {
  // Seeded hours: Mon–Thu 8:00 AM–5:00 PM, Fri–Sun Closed.
  const now = clinicNow(); // clinic wall time, not the machine's
  const day = now.getDay();
  const hour = now.getHours() + now.getMinutes() / 60;
  let expected: string;
  if (day >= 1 && day <= 4 && hour >= 8 && hour < 17) expected = "Open now";
  else if (day >= 1 && day <= 4 && hour < 8) expected = "Opens 8 AM today";
  else if ((day >= 1 && day <= 3 && hour >= 17) || day === 0) expected = "Opens 8 AM tomorrow";
  else expected = "Opens 8 AM Mon";
  await page.goto("/");
  await expect(page.getByText(expected, { exact: false }).first()).toBeVisible();
  // It must never claim "Open now" on a closed day (Fri–Sun).
  if (day === 0 || day === 5 || day === 6) {
    await expect(page.getByText("Open now", { exact: false })).toHaveCount(0);
  }
});

test("13. Chat is fully visible at 390px without scrolling the page", async ({ page }) => {
  for (const [width, height] of [[390, 844], [360, 800]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const chat = page.getByTestId("chat-widget");
    await expect(chat).toBeVisible();
    const box = await chat.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    // The whole panel — including its pinned input — must end above the
    // fixed bottom nav (60px), so the input is usable without page scroll.
    expect(box!.y + box!.height).toBeLessThanOrEqual(height - 60);
    const input = page.getByTestId("chat-input");
    const inputBox = await input.boundingBox();
    expect(inputBox).not.toBeNull();
    expect(inputBox!.y + inputBox!.height).toBeLessThanOrEqual(height - 60);
    expect(inputBox!.y).toBeGreaterThanOrEqual(0);
    // And the page must not scroll horizontally at this width.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
  }
});

test("14. Chat answers a Sunday walk-in question honestly from the hours", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("chat-input").fill("Do you take walk-ins on Sunday?");
  await page.getByTestId("chat-send").click();
  await expect(page.getByText(/closed on Sundays/i)).toBeVisible();
});

test("15. Stepper shows the current step and Back returns to the previous step", async ({ page }) => {
  await page.goto("/");
  const chat = page.getByTestId("chat-widget");
  await chat.getByRole("button", { name: "Book an appointment", exact: true }).click();
  await expect(page.getByTestId("service-picker")).toBeVisible();
  await expect(chat.getByText("Step 1 of 4 · Service")).toBeVisible();
  await page.getByTestId("service-Routine Exam & Cleaning").click();
  await expect(page.getByTestId("slot-picker")).toBeVisible();
  await expect(chat.getByText("Step 2 of 4 · Slot")).toBeVisible();
  // Back returns to the service step — nothing is lost, no page reload.
  await page.getByTestId("chat-back").click();
  await expect(page.getByTestId("service-picker")).toBeVisible();
  await expect(chat.getByText("Step 1 of 4 · Service")).toBeVisible();
});

test("16. Quick replies stay on one horizontal row (no wrapping mess)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const chips = page.getByRole("group", { name: "Quick replies" });
  await expect(chips).toBeVisible();
  const tops = await chips.locator("button").evaluateAll(els => els.map(e => e.getBoundingClientRect().top));
  expect(tops.length).toBe(3);
  // All three chips share one row — same top edge within 2px.
  for (const t of tops) expect(Math.abs(t - tops[0])).toBeLessThanOrEqual(2);
});

test("17. Service picker rows all fit inside the chat log (no cropping)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("chat-widget").getByRole("button", { name: "Book an appointment", exact: true }).click();
  const logBox = await page.locator('[role="log"]').boundingBox();
  expect(logBox).not.toBeNull();
  for (const name of ["Routine Exam & Cleaning", "Emergency Dental Visit", "Dental Implants Consult", "Root Canal Treatment"]) {
    const row = page.getByTestId(`service-${name}`);
    await expect(row).toBeVisible();
    const rowBox = await row.boundingBox();
    expect(rowBox).not.toBeNull();
    // Inside the log's visible area — not just inside the panel.
    expect(rowBox!.y).toBeGreaterThanOrEqual(logBox!.y - 1);
    expect(rowBox!.y + rowBox!.height).toBeLessThanOrEqual(logBox!.y + logBox!.height + 1);
  }
});

test("18. Booking flow completes to a request with a reference ID from the chat", async ({ page }) => {
  await bookFlow(page, {
    serviceTestId: "service-Dental Implants Consult",
    slot: "Wednesday 10:00 AM",
    name: "Chat Redesign Tester",
    phone: "4255550888",
  });
  await expect(page.getByTestId("confirmation-card")).toBeVisible();
  await expect(page.getByTestId("confirmation-card")).toContainText("Request received");
  const ref = await page.getByTestId("booking-reference").textContent();
  expect(ref).toMatch(/^BK-[A-Z0-9]{6}$/);
  // After finishing, the stepper shows Step 4 of 4 · Done.
  await expect(page.getByTestId("chat-widget").getByText("Step 4 of 4 · Done")).toBeVisible();
});

// --- Chat height / clipping fix (production/receptionist-chat-height-fix):
// the widget must fit the viewport on arrival at laptop and desktop
// heights, with the input + Send fully visible and no page scroll. ---

async function logBox(page: any) {
  const box = await page.locator('[role="log"]').boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

async function lastBotWithinLog(page: any) {
  const log = await logBox(page);
  const bot = page.locator('[data-msg="bot"]').last();
  await expect(bot).toBeVisible();
  const box = await bot.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(log.y - 1);
  expect(box!.y + box!.height).toBeLessThanOrEqual(log.y + log.height + 1);
}

test("19. Chat widget + input + Send fit the viewport on first load (1920x827 and 1366x768)", async ({ page }) => {
  for (const [width, height] of [[1920, 827], [1366, 768]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const widget = await page.getByTestId("chat-widget").boundingBox();
    expect(widget).not.toBeNull();
    expect(widget!.y).toBeGreaterThanOrEqual(0);
    expect(widget!.y + widget!.height).toBeLessThanOrEqual(height);
    const input = await page.getByTestId("chat-input").boundingBox();
    expect(input).not.toBeNull();
    expect(input!.y).toBeGreaterThanOrEqual(0);
    expect(input!.y + input!.height).toBeLessThanOrEqual(height);
    const send = await page.getByTestId("chat-send").boundingBox();
    expect(send).not.toBeNull();
    expect(send!.y + send!.height).toBeLessThanOrEqual(height);
    // No page scroll was needed to see the input.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // Disabled Send is a solid dark orange, not pale peach.
    const sendStyle = await page.getByTestId("chat-send").evaluate(el => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, opacity: cs.opacity };
    });
    expect(sendStyle.bg).toBe("rgb(184, 92, 20)");
    expect(sendStyle.opacity).toBe("1");
  }
});

test("20. All four idle service rows are visible without scrolling (1920x827 and 1366x768)", async ({ page }) => {
  for (const [width, height] of [[1920, 827], [1366, 768]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const log = await logBox(page);
    for (const name of ["Routine Exam & Cleaning", "Emergency Dental Visit", "Dental Implants Consult", "Root Canal Treatment"]) {
      const row = page.getByTestId(`idle-service-${name}`);
      await expect(row).toBeVisible();
      const box = await row.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(log.y - 1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(log.y + log.height + 1);
    }
  }
});

test("21. Newest bot message stays fully visible after every booking step", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 827 });
  await page.goto("/");
  const chat = page.getByTestId("chat-widget");
  await chat.getByRole("button", { name: "Book an appointment", exact: true }).click();
  await lastBotWithinLog(page);
  await page.getByTestId("service-Routine Exam & Cleaning").click();
  await lastBotWithinLog(page);
  await page.getByRole("button", { name: /^Monday,/ }).click();
  await page.getByTestId("slot-Monday 9:00 AM").click();
  await lastBotWithinLog(page);
  await page.getByTestId("booking-name").fill("Height Fix Tester");
  await page.getByTestId("booking-phone").fill("4255550666");
  await page.getByTestId("confirm-booking").click();
  // The confirmation card starts inside the log — fully visible at its top.
  const log = await logBox(page);
  const card = await page.getByTestId("confirmation-card").boundingBox();
  expect(card).not.toBeNull();
  expect(card!.y).toBeGreaterThanOrEqual(log.y - 1);
  expect(card!.y).toBeLessThanOrEqual(log.y + log.height);
  // And the toast sits at the top of the screen, never over the input.
  const toast = await page.locator(".toast-in").boundingBox();
  expect(toast).not.toBeNull();
  const input = await page.getByTestId("chat-input").boundingBox();
  expect(toast!.y + toast!.height).toBeLessThanOrEqual(input!.y);
});

test("22. Date chips show real dates and closed days are explained", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 827 });
  await page.goto("/");
  await page.getByTestId("chat-widget").getByRole("button", { name: "Book an appointment", exact: true }).click();
  await page.getByTestId("service-Routine Exam & Cleaning").click();
  const picker = page.getByTestId("slot-picker");
  await expect(picker).toBeVisible();
  // Real dates with month, not weekday names alone (e.g. "7 Dec").
  await expect(picker.getByText(/Dec/).first()).toBeVisible();
  await expect(page.getByTestId("closed-days-note")).toContainText("No appointments on Friday, Saturday, Sunday");
});

test("23. All time slots for the selected day are fully visible when the slot step opens", async ({ page }) => {
  // At both desktop sizes, all slots must be fully inside the visible log
  // on arrival at the slot step — no inner scrolling by the user — and the
  // input + Send must stay fully visible in the viewport.
  for (const [width, height] of [[1920, 827], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.getByTestId("chat-widget").getByRole("button", { name: "Book an appointment", exact: true }).click();
    await page.getByTestId("service-Routine Exam & Cleaning").click();
    // The soonest day opens first, so pick Monday (the day with the most times).
    await page.getByRole("button", { name: /^Monday,/ }).click();
    const log = await logBox(page);
    const slots = page.locator('[data-testid^="slot-Monday"]');
    expect(await slots.count()).toBeGreaterThan(0);
    for (const slot of await slots.all()) {
      const box = await slot.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(log.y - 1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(log.y + log.height + 1);
    }
    const input = await page.getByTestId("chat-input").boundingBox();
    expect(input).not.toBeNull();
    expect(input!.y + input!.height).toBeLessThanOrEqual(height + 1);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
});

test("25. Scrolling inside the chat log never scrolls the page", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 827 });
  await page.goto("/");
  await page.getByTestId("chat-widget").getByRole("button", { name: "Book an appointment", exact: true }).click();
  await page.getByTestId("service-Routine Exam & Cleaning").click();
  const log = await logBox(page);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  // Wheel hard inside the log: the log may scroll, the page must not move.
  await page.mouse.move(log.x + log.width / 2, log.y + log.height / 2);
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("26. A closed day (Friday) never appears in the date strip and cannot be booked", async ({ page, request }) => {
  // The owner adds a Friday slot by mistake — the picker must still hide it.
  const add = await request.post("/api/settings/slots", { data: { slot: "Friday 10:00 AM" } });
  expect(add.status()).toBe(201);
  await page.setViewportSize({ width: 1920, height: 827 });
  await page.goto("/");
  await page.getByTestId("chat-widget").getByRole("button", { name: "Book an appointment", exact: true }).click();
  await page.getByTestId("service-Routine Exam & Cleaning").click();
  const picker = page.getByTestId("slot-picker");
  await expect(picker).toBeVisible();
  await expect(picker.getByRole("button", { name: /^Friday,/ })).toHaveCount(0);
  await expect(page.getByTestId("slot-Friday 10:00 AM")).toHaveCount(0);
  await expect(page.getByTestId("closed-days-note")).toContainText("Friday");
  // And the API refuses it outright.
  const res = await request.post("/api/bookings", { data: { service: "Routine Exam & Cleaning", slot: "Friday 10:00 AM", name: "Friday Patient", phone: "4255550444" } });
  expect(res.status()).toBe(400);
});

test("24. Page layout: booking widget leads on the left, no horizontal overflow at any width, light + dark", async ({ page }) => {
  // Desktop: the chat widget sits LEFT of the intro (booking leads).
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const chatBox = await page.getByTestId("chat-widget").boundingBox();
  const headingBox = await page.getByRole("heading", { name: /Request an appointment/ }).boundingBox();
  expect(chatBox).not.toBeNull();
  expect(headingBox).not.toBeNull();
  expect(chatBox!.x + chatBox!.width).toBeLessThanOrEqual(headingBox!.x);
  // Services live in the right rail next to the chat, not below the fold.
  await expect(page.getByTestId("service-row-Routine Exam & Cleaning")).toBeVisible();
  // No horizontal overflow anywhere, light and dark.
  for (const width of [360, 390, 768, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html.dark")).toHaveCount(1);
  const darkOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(darkOverflow).toBe(0);
  await expect(page.getByTestId("chat-widget")).toBeVisible();
});

test("27. A booking has a real date, blocks only that date, and a declined one frees the time", async ({ request }) => {
  const make = () => request.post("/api/bookings", { data: { service: "Routine Exam & Cleaning", slot: "Wednesday 10:00 AM", name: "Date Tester", phone: "4255550123" } });
  const { booking } = await (await make()).json();
  expect(booking.date).toBe(nextSlotDate("Wednesday 10:00 AM"));
  expect((await make()).status()).toBe(409);
  const taken = async () => (await (await request.get("/api/bookings/slots")).json()).taken;
  expect(await taken()).toContain("Wednesday 10:00 AM");
  await request.post("/api/bookings/status", { data: { reference: booking.reference, status: "declined" } });
  expect(await taken()).not.toContain("Wednesday 10:00 AM");
  expect((await make()).status()).toBe(201);
});

test("28. Weekly slots roll to the next real date once their time has passed", () => {
  const tuesdayNoon = new Date(2026, 11, 22, 12, 0);
  expect(nextSlotDate("Tuesday 2:00 PM", tuesdayNoon)).toBe("2026-12-22");
  expect(nextSlotDate("Tuesday 9:00 AM", tuesdayNoon)).toBe("2026-12-29");
  expect(nextSlotDate("Monday 9:00 AM", new Date(2026, 11, 31, 12, 0))).toBe("2027-01-04");
});

test("29. Suggesting another time never marks the booking as confirmed", async ({ request }) => {
  const { booking } = await (await request.post("/api/bookings", { data: { service: "Routine Exam & Cleaning", slot: "Monday 9:00 AM", name: "Suggest Tester", phone: "4255550124" } })).json();
  const res = await (await request.post("/api/bookings/status", { data: { reference: booking.reference, status: "confirmed", proposedSlot: "Tuesday 2:00 PM" } })).json();
  expect(res.booking.status).toBe("pending");
  expect(res.booking.proposedSlot).toBe("Tuesday 2:00 PM");
  // Once the patient agrees, confirming moves the booking to the suggested time.
  const done = await (await request.post("/api/bookings/status", { data: { reference: booking.reference, status: "confirmed" } })).json();
  expect(done.booking).toMatchObject({ status: "confirmed", slot: "Tuesday 2:00 PM", date: nextSlotDate("Tuesday 2:00 PM") });
});
