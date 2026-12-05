import { test, expect, request as pwRequest } from "@playwright/test";

// Owner login for the dashboard. The dev server runs with test-only owner
// credentials (see playwright.config.ts): owner@allsmiles.test / owner-test-pass.
async function loginAsOwner(request: any) {
  const res = await request.post("/api/auth/login", {
    data: { email: "owner@allsmiles.test", password: "owner-test-pass" },
  });
  expect(res.status()).toBe(200);
}

test.beforeEach(async ({ request }) => {
  await loginAsOwner(request);
  await request.delete("/api/bookings");
});

async function bookFlow(page: any, opts: { serviceTestId: string; slot: string; name: string; phone: string }) {
  await page.goto("/");
  await page.getByRole("button", { name: "Book an appointment", exact: true }).first().click();
  await page.getByTestId(opts.serviceTestId).click();
  await page.getByTestId(`slot-${opts.slot}`).click();
  await page.getByTestId("booking-name").fill(opts.name);
  await page.getByTestId("booking-phone").fill(opts.phone);
  await page.getByTestId("confirm-booking").click();
}

test("1. Page loads with business name and AI Receptionist widget visible", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("All Smiles Dentistry").first()).toBeVisible();
  await expect(page.getByTestId("chat-widget")).toBeVisible();
  await expect(page.getByText("24/7 AI Receptionist Online")).toBeVisible();
});

test("2. Asking 'What are your hours?' returns configured hours", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("chat-input").fill("What are your hours?");
  await page.getByTestId("chat-send").click();
  await expect(page.getByText(/Mon.*Thu: 8:00 AM/)).toBeVisible();
  await expect(page.getByText(/Fri–Sun: Closed/)).toBeVisible();
});

test("3. Full end-to-end booking flow with confirmation card and dashboard SMS", async ({ page }) => {
  await bookFlow(page, {
    serviceTestId: "service-Emergency Dental Visit",
    slot: "Monday 9:00 AM",
    name: "Sarah Johnson",
    phone: "4255550142",
  });
  await expect(page.getByTestId("confirmation-card")).toBeVisible();
  await expect(page.getByTestId("confirmation-card")).toContainText("Emergency Dental Visit");
  await expect(page.getByTestId("confirmation-card")).toContainText("Monday 9:00 AM");
  // Owner dashboard is behind sign-in — sign in, then the booking + SMS appear.
  await page.getByTestId("owner-email").fill("owner@allsmiles.test");
  await page.getByTestId("owner-password").fill("owner-test-pass");
  await page.getByTestId("owner-login").click();
  const dashboard = page.getByTestId("owner-dashboard");
  await expect(dashboard).toContainText("Sarah Johnson");
  await expect(dashboard).toContainText("your Emergency Dental Visit at All Smiles Dentistry is confirmed for Monday 9:00 AM");
  await expect(dashboard).toContainText("New booking at All Smiles Dentistry");
});

test("4. Double-booking the same slot shows a clear validation error", async ({ page, request }) => {
  // First booking via API
  const first = await request.post("/api/bookings", {
    data: { service: "Routine Exam & Cleaning", slot: "Tuesday 2:00 PM", name: "First Patient", phone: "4255550111" },
  });
  expect(first.status()).toBe(201);
  // Second booking same slot via API must be rejected
  const second = await request.post("/api/bookings", {
    data: { service: "Routine Exam & Cleaning", slot: "Tuesday 2:00 PM", name: "Second Patient", phone: "4255550222" },
  });
  expect(second.status()).toBe(409);
  const body = await second.json();
  expect(body.error).toContain("already booked");
  // UI: slot shows as Booked/disabled
  await page.goto("/");
  await page.getByRole("button", { name: "Book an appointment", exact: true }).first().click();
  await page.getByTestId("service-Routine Exam & Cleaning").click();
  await expect(page.getByTestId("slot-Tuesday 2:00 PM")).toBeDisabled();
});

test("5. Clicking 'Reset Demo Data' clears test bookings cleanly", async ({ page, request }) => {
  const created = await request.post("/api/bookings", {
    data: { service: "Dental Implants Consult", slot: "Wednesday 10:00 AM", name: "Reset Tester", phone: "4255550333" },
  });
  expect(created.status()).toBe(201);
  await page.goto("/");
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
  await fresh.dispose();
});
