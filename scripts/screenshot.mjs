// Screenshots of the real-data receptionist (empty state — no services yet).
// Run against a dev server started with the test owner env vars:
//   OWNER_EMAIL=owner@allsmiles.test OWNER_PASSWORD_HASH=<test hash> OWNER_SESSION_SECRET=test-only-session-secret npm run dev
//   OWNER_EMAIL=owner@allsmiles.test OWNER_PASSWORD=owner-test-pass node scripts/screenshot.mjs
import { chromium } from "@playwright/test";

const base = "http://127.0.0.1:3000";
const browser = await chromium.launch();

// Overflow check at every width the app promises (light mode).
for (const w of [360, 390, 768, 1024, 1280]) {
  const p = await browser.newPage({ viewport: { width: w, height: 900 } });
  await p.goto(base, { waitUntil: "networkidle" });
  await p.waitForTimeout(1200);
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(`overflow @${w}px: ${overflow}px`);
  await p.close();
}

const desktop = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await desktop.goto(base, { waitUntil: "networkidle" });
await desktop.waitForTimeout(1500);
await desktop.screenshot({ path: "/home/hatch/workspace/app-screenshots/receptionist-real-desktop.png" });

// Owner dashboard settings panel (where the owner adds real services).
if (process.env.OWNER_EMAIL && process.env.OWNER_PASSWORD) {
  await desktop.goto(`${base}/#dashboard`, { waitUntil: "networkidle" });
  await desktop.getByTestId("owner-email").fill(process.env.OWNER_EMAIL);
  await desktop.getByTestId("owner-password").fill(process.env.OWNER_PASSWORD);
  await desktop.getByTestId("owner-login").click();
  await desktop.waitForTimeout(1500);
  await desktop.getByTestId("clinic-settings").scrollIntoViewIfNeeded();
  await desktop.waitForTimeout(500);
  await desktop.screenshot({ path: "/home/hatch/workspace/app-screenshots/receptionist-real-desktop-dashboard.png" });
}

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mobile.goto(base, { waitUntil: "networkidle" });
await mobile.waitForTimeout(1500);
await mobile.screenshot({ path: "/home/hatch/workspace/app-screenshots/receptionist-real-mobile.png" });
await browser.close();
console.log("screenshots saved");
