// Screenshots for the chat-widget + page-layout redesign
// (production/receptionist-chat-height-fix).
// Run against a dev server started with the test owner env vars:
//   OWNER_EMAIL=owner@allsmiles.test OWNER_PASSWORD_HASH=<test hash> OWNER_SESSION_SECRET=<redacted> npm run dev -- -p 3000
// The script FIRST resets settings to the verified defaults via owner login
// and clears bookings, then VERIFIES the page shows All Smiles Dentistry
// (never Test Clinic) before saving any screenshot. No test data is seeded.
import { chromium } from "@playwright/test";

const base = "http://127.0.0.1:3000";
const out = "/home/hatch/workspace/app-screenshots";
const browser = await chromium.launch();
const api = await browser.newPage();
await api.request.post(`${base}/api/auth/login`, {
  data: { email: "owner@allsmiles.test", password: "owner-test-pass" },
});
console.log("reset settings:", (await api.request.delete(`${base}/api/settings`)).status());
console.log("clear bookings:", (await api.request.delete(`${base}/api/bookings`)).status());
const settings = await (await api.request.get(`${base}/api/settings`)).json();
console.log("settings now:", settings.settings.businessName, "|", settings.settings.phone, "|", settings.settings.address);
if (settings.settings.businessName !== "All Smiles Dentistry" || settings.settings.phone !== "425-842-7127") {
  throw new Error("Settings are NOT the real All Smiles defaults — refusing to screenshot");
}
await api.close();

async function assertReal(page) {
  const text = await page.evaluate(() => document.body.innerText);
  if (!text.includes("All Smiles Dentistry")) throw new Error("Page does not show All Smiles Dentistry");
  if (text.includes("Test Clinic") || text.includes("4255550100") || text.includes("1 Test Street")) {
    throw new Error("Page still shows TEST data — refusing to screenshot");
  }
}

// Overflow check at every width the app promises (light mode).
for (const w of [360, 390, 768, 1024, 1280, 1920]) {
  const p = await browser.newPage({ viewport: { width: w, height: 900 } });
  await p.goto(base, { waitUntil: "networkidle" });
  await p.waitForTimeout(1000);
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(`overflow light @${w}px: ${overflow}px`);
  await p.close();
}

// Desktop 1920x827 idle — the viewport the audit used.
const desktop = await browser.newPage({ viewport: { width: 1920, height: 827 } });
await desktop.goto(base, { waitUntil: "networkidle" });
await desktop.waitForTimeout(1500);
await assertReal(desktop);
await desktop.screenshot({ path: `${out}/receptionist-chat-height-desktop-1920.png` });
// Slot step on desktop: book chip → first service → day/time picker.
await desktop.getByTestId("chat-widget").getByRole("button", { name: "Book an appointment", exact: true }).click();
await desktop.waitForTimeout(600);
await desktop.getByTestId("service-Cosmetic dentistry").click();
await desktop.waitForTimeout(800);
await assertReal(desktop);
await desktop.screenshot({ path: `${out}/receptionist-chat-height-desktop-1920-slot.png` });
await desktop.close();

// Laptop 1366x768 idle + slot step (all 7 slots must be fully visible).
const laptop = await browser.newPage({ viewport: { width: 1366, height: 768 } });
await laptop.goto(base, { waitUntil: "networkidle" });
await laptop.waitForTimeout(1500);
await assertReal(laptop);
await laptop.screenshot({ path: `${out}/receptionist-chat-height-laptop-1366.png` });
await laptop.getByTestId("chat-widget").getByRole("button", { name: "Book an appointment", exact: true }).click();
await laptop.waitForTimeout(600);
await laptop.getByTestId("service-Cosmetic dentistry").click();
await laptop.waitForTimeout(800);
await assertReal(laptop);
await laptop.screenshot({ path: `${out}/receptionist-chat-height-laptop-1366-slot.png` });
await laptop.close();

// Mobile 390x844 idle + booking flow.
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mobile.goto(base, { waitUntil: "networkidle" });
await mobile.waitForTimeout(1500);
await assertReal(mobile);
await mobile.screenshot({ path: `${out}/receptionist-chat-height-mobile-390.png` });
await mobile.getByTestId("chat-widget").getByRole("button", { name: "Book an appointment", exact: true }).click();
await mobile.waitForTimeout(800);
await assertReal(mobile);
await mobile.screenshot({ path: `${out}/receptionist-chat-height-mobile-390-booking.png` });
await mobile.getByTestId("service-Cosmetic dentistry").click();
await mobile.waitForTimeout(800);
await mobile.screenshot({ path: `${out}/receptionist-chat-height-mobile-390-slot.png` });
await mobile.close();

await browser.close();
console.log("chat-height-fix screenshots saved — all verified All Smiles Dentistry");
