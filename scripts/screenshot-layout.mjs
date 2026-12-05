// Screenshots for the multi-page layout rebuild (production/receptionist-layout).
// Run against a dev server started with the test owner env vars:
//   OWNER_EMAIL=owner@allsmiles.test OWNER_PASSWORD_HASH=<test hash> OWNER_SESSION_SECRET=<redacted> npm run dev -- -p 3000
// The script first resets settings to the verified defaults via owner login,
// then checks overflow at every promised width (light + dark) and saves
// desktop 1280 + mobile 390 shots (viewport + full page).
import { chromium } from "@playwright/test";

const base = "http://127.0.0.1:3000";
const out = "/home/hatch/workspace/app-screenshots";
const browser = await chromium.launch();

// Reset to verified defaults so the shots show real clinic data, not test seeds.
const api = await browser.newPage();
await api.request.post(`${base}/api/auth/login`, {
  data: { email: "owner@allsmiles.test", password: "owner-test-pass" },
});
const del = await api.request.delete(`${base}/api/settings`);
console.log("reset settings:", del.status());
await api.close();

// Overflow check at every width the app promises (light mode).
for (const w of [360, 390, 768, 1024, 1280]) {
  const p = await browser.newPage({ viewport: { width: w, height: 900 } });
  await p.goto(base, { waitUntil: "networkidle" });
  await p.waitForTimeout(1000);
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(`overflow light @${w}px: ${overflow}px`);
  await p.close();
}

// Desktop 1280 (viewport + full page).
const desktop = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await desktop.goto(base, { waitUntil: "networkidle" });
await desktop.waitForTimeout(1500);
await desktop.screenshot({ path: `${out}/receptionist-layout-desktop.png` });
await desktop.screenshot({ path: `${out}/receptionist-layout-desktop-full.png`, fullPage: true });

// Dark mode desktop (toggle in header).
const toggle = desktop.getByRole("button", { name: /dark|light|theme/i }).first();
if (await toggle.count()) { await toggle.click(); await desktop.waitForTimeout(600); }
await desktop.screenshot({ path: `${out}/receptionist-layout-desktop-dark.png` });
for (const w of [360, 390, 768, 1024, 1280]) {
  await desktop.setViewportSize({ width: w, height: 900 });
  await desktop.waitForTimeout(400);
  const overflow = await desktop.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(`overflow dark @${w}px: ${overflow}px`);
}

// Mobile 390 (viewport + full page, light).
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mobile.goto(base, { waitUntil: "networkidle" });
await mobile.waitForTimeout(1500);
await mobile.screenshot({ path: `${out}/receptionist-layout-mobile.png` });
await mobile.screenshot({ path: `${out}/receptionist-layout-mobile-full.png`, fullPage: true });
await browser.close();
console.log("screenshots saved");
