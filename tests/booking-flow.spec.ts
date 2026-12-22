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
  await page.getByTestId(opts.serviceTestId).click();
  // Top teeth are days, bottom teeth are times.
  await page.getByRole("button", { name: new RegExp(`^${opts.slot.split(" ")[0]},`) }).last().click();
  await page.getByTestId(`slot-${opts.slot}`).click();
  await page.getByTestId("booking-name").fill(opts.name);
  await page.getByTestId("booking-phone").fill(opts.phone);
  await page.getByTestId("confirm-booking").click();
}

test("1. The smile calendar loads with the clinic's rating and source, and no invented reviews", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("slot-picker").getByRole("group", { name: "Day" }).getByRole("button").first()).toBeVisible();
  await expect(page.getByTestId("chat-call-link")).toBeVisible();
  await expect(page.getByText("4.9 · 343 reviews on Google Maps")).toBeVisible();
  for (const fake of ["900+ patients", "What patients say", "Sarah J.", "POPULAR RIGHT NOW", "5 slots left"]) await expect(page.getByText(fake)).toHaveCount(0);
});

test("2. Asking 'What are your hours?' returns the owner's configured hours", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("chat-input").fill("What are your hours?");
  await page.getByTestId("chat-send").click();
  // Scope to the chat log: the same hours also appear in the utility bar
  // and footer, so an unscoped getByText matches more than one element.
  const chat = page.getByTestId("answer");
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
  // UI: the tooth is missing
  await page.goto("/");
  await page.getByRole("button", { name: /^Tuesday,/ }).last().click();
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
  await expect(page.getByTestId("my-booking-card")).toContainText("11:30 AM");
  await expect(page.getByTestId("my-booking-card")).toContainText(ref as string);
  await expect(page.getByTestId("my-booking-card")).toContainText("Waiting for the clinic");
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

test("13. Chat answers a Sunday walk-in question honestly from the hours", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("chat-input").fill("Do you take walk-ins on Sunday?");
  await page.getByTestId("chat-send").click();
  await expect(page.getByText(/closed on Sundays/i)).toBeVisible();
});

test("14. Sending asks for a time first, and keeps what was typed", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("booking-name").fill("Zoë O'Brien");
  await page.getByTestId("booking-phone").fill("4255550888");
  await page.getByTestId("confirm-booking").click();
  await expect(page.getByTestId("booking-error")).toHaveText("Pick a time on the smile first.");
  await expect(page.getByTestId("booking-name")).toHaveValue("Zoë O'Brien");
});

test("15. Teeth work from the keyboard, and the choice is written out in words", async ({ page }) => {
  await page.goto("/");
  const day = page.getByRole("button", { name: /^Wednesday,/ }).last();
  await day.focus(); await page.keyboard.press("Enter");
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("slot-Wednesday 10:00 AM").focus(); await page.keyboard.press("Space");
  await expect(page.getByTestId("chosen-time")).toHaveText(/^Wed \d+ \w+ at 10:00 AM$/);
});

test("16. No sideways scroll at any width, and no tooth is hidden or overlapping", async ({ page }) => {
  for (const width of [360, 390, 768, 915, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: /^Monday,/ }).last().click();
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    const boxes = await page.locator(".tooth-bottom").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    const mouth = (await page.locator(".mouth").boundingBox())!;
    boxes.forEach((a, i) => {
      expect(a[0]).toBeGreaterThanOrEqual(mouth.x); expect(a[2]).toBeLessThanOrEqual(mouth.x + mouth.width);
      for (const b of boxes.slice(i + 1)) expect(a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1, `teeth overlap at ${width}`).toBe(false);
    });
  }
});

test("17. A closed day (Friday) never appears in the date strip and cannot be booked", async ({ page, request }) => {
  // The owner adds a Friday slot by mistake — the picker must still hide it.
  const add = await request.post("/api/settings/slots", { data: { slot: "Friday 10:00 AM" } });
  expect(add.status()).toBe(201);
  await page.setViewportSize({ width: 1920, height: 827 });
  await page.goto("/");
  await page.locator(".tooth-top").first().waitFor();
  const picker = page.getByTestId("slot-picker");
  await expect(picker).toBeVisible();
  await expect(picker.getByRole("button", { name: /^Friday,/ })).toHaveCount(0);
  await expect(page.getByTestId("slot-Friday 10:00 AM")).toHaveCount(0);
  // And the API refuses it outright.
  const res = await request.post("/api/bookings", { data: { service: "Routine Exam & Cleaning", slot: "Friday 10:00 AM", name: "Friday Patient", phone: "4255550444" } });
  expect(res.status()).toBe(400);
});

test("18. A booking has a real date, blocks only that date, and a declined one frees the time", async ({ request }) => {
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

test("19. Weekly slots roll to the next real date once their time has passed", () => {
  const tuesdayNoon = new Date(2026, 11, 22, 12, 0);
  expect(nextSlotDate("Tuesday 2:00 PM", tuesdayNoon)).toBe("2026-12-22");
  expect(nextSlotDate("Tuesday 9:00 AM", tuesdayNoon)).toBe("2026-12-29");
  expect(nextSlotDate("Monday 9:00 AM", new Date(2026, 11, 31, 12, 0))).toBe("2027-01-04");
});

test("20. Suggesting another time never marks the booking as confirmed", async ({ request }) => {
  const { booking } = await (await request.post("/api/bookings", { data: { service: "Routine Exam & Cleaning", slot: "Monday 9:00 AM", name: "Suggest Tester", phone: "4255550124" } })).json();
  const res = await (await request.post("/api/bookings/status", { data: { reference: booking.reference, status: "confirmed", proposedSlot: "Tuesday 2:00 PM" } })).json();
  expect(res.booking.status).toBe("pending");
  expect(res.booking.proposedSlot).toBe("Tuesday 2:00 PM");
  // Once the patient agrees, confirming moves the booking to the suggested time.
  const done = await (await request.post("/api/bookings/status", { data: { reference: booking.reference, status: "confirmed" } })).json();
  expect(done.booking).toMatchObject({ status: "confirmed", slot: "Tuesday 2:00 PM", date: nextSlotDate("Tuesday 2:00 PM") });
});

test("21. A patient can cancel their own request, and the tooth comes back", async ({ page }) => {
  await bookFlow(page, { serviceTestId: "service-Root Canal Treatment", slot: "Wednesday 11:00 AM", name: "Cancel Tester", phone: "4255550889" });
  await page.getByTestId("confirmation-card").waitFor();
  await page.getByRole("button", { name: /^Wednesday,/ }).last().click();
  await expect(page.getByTestId("slot-Wednesday 11:00 AM")).toBeDisabled();
  await page.getByTestId("cancel-my-booking").click();
  await expect(page.getByTestId("details-form")).toBeVisible();
  await expect(page.getByTestId("slot-Wednesday 11:00 AM")).toBeEnabled();
});

test("22. The patient sees the clinic's answer without reloading", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await bookFlow(page, { serviceTestId: "service-Root Canal Treatment", slot: "Wednesday 11:00 AM", name: "Live Tester", phone: "4255550890" });
  await page.getByTestId("confirmation-card").waitFor();
  const reference = await page.getByTestId("booking-reference").innerText();
  await request.post("/api/bookings/status", { data: { reference, status: "confirmed" } });
  await page.evaluate(() => window.dispatchEvent(new Event("requests-changed")));
  await expect(page.getByRole("heading", { name: "You're booked" })).toBeInViewport();
});
