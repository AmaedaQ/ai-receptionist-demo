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
  for (const svc of [
    { name: "Routine Exam & Cleaning", category: "Check-up", duration: "45 mins", price: "$120", blurb: "Check-up, polish & X-rays" },
    { name: "Emergency Dental Visit", category: "Urgent", duration: "60 mins", price: "$95 Exam", blurb: "Same-day pain relief" },
    { name: "Dental Implants Consult", category: "Consults", duration: "45 mins", price: "Free Consult", blurb: "X-ray review & treatment plan" },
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
  await expect(page.getByTestId("chat-widget")).toContainText("Online");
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
  expect(ref).toMatch(/^ASM-[A-Z0-9]{6}$/);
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
  const status = await fresh.post("/api/bookings/status", { data: { reference: "ASM-AAAAAA", status: "confirmed" } });
  expect(status.status()).toBe(401);
  await fresh.dispose();
});

test("7. Owner can add a service from the dashboard and it appears publicly", async ({ page }) => {
  await page.goto("/owner");
  await page.getByTestId("owner-email").fill("owner@allsmiles.test");
  await page.getByTestId("owner-password").fill("owner-test-pass");
  await page.getByTestId("owner-login").click();
  await page.getByTestId("svc-name").fill("Teeth Whitening");
  await page.getByTestId("svc-duration").fill("60 mins");
  await page.getByTestId("svc-price").fill("$150");
  await page.getByTestId("add-service").click();
  await expect(page.getByTestId("settings-service-Teeth Whitening")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("service-card-Teeth Whitening")).toBeVisible();
  await expect(page.getByTestId("service-card-Teeth Whitening")).toContainText("$150");
});

test("8. Reset settings show the real verified clinic data, no fake reviews", async ({ page, request }) => {
  await request.delete("/api/settings");
  await request.delete("/api/bookings");
  await page.goto("/");
  await expect(page.getByText("All Smiles Dentistry").first()).toBeVisible();
  await expect(page.getByText("9623 32nd St SE Ste B105, Lake Stevens, WA 98258, USA").first()).toBeVisible();
  await expect(page.getByText("425-842-7127").first()).toBeVisible();
  await expect(page.getByText("4.9 · 343 reviews on Google Maps").first()).toBeVisible();
  // The four services listed on Google Maps are there; no prices invented.
  await expect(page.getByTestId("service-card-Cosmetic dentistry")).toBeVisible();
  await expect(page.getByTestId("service-card-Emergency services")).toBeVisible();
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
  expect(booking.reference).toMatch(/^ASM-[A-Z0-9]{6}$/);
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
  expect(ref).toMatch(/^ASM-[A-Z0-9]{6}$/);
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
  const now = new Date();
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

test("17. Service picker rows all fit inside the chat panel (no cropping)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("chat-widget").getByRole("button", { name: "Book an appointment", exact: true }).click();
  const chatBox = await page.getByTestId("chat-widget").boundingBox();
  expect(chatBox).not.toBeNull();
  for (const name of ["Routine Exam & Cleaning", "Emergency Dental Visit", "Dental Implants Consult"]) {
    const row = page.getByTestId(`service-${name}`);
    await expect(row).toBeVisible();
    const rowBox = await row.boundingBox();
    expect(rowBox).not.toBeNull();
    expect(rowBox!.y).toBeGreaterThanOrEqual(chatBox!.y);
    expect(rowBox!.y + rowBox!.height).toBeLessThanOrEqual(chatBox!.y + chatBox!.height);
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
  expect(ref).toMatch(/^ASM-[A-Z0-9]{6}$/);
  // After finishing, the stepper shows Step 4 of 4 · Done.
  await expect(page.getByTestId("chat-widget").getByText("Step 4 of 4 · Done")).toBeVisible();
});
