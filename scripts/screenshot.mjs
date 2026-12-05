// One-off screenshot script for the production receptionist UI.
// Run: OWNER_EMAIL=... OWNER_PASSWORD_HASH=... OWNER_SESSION_SECRET=... node scripts/screenshot.mjs
import { chromium } from "@playwright/test";

const base = "http://127.0.0.1:3000";
const browser = await chromium.launch();
const desktop = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await desktop.goto(base, { waitUntil: "networkidle" });
await desktop.waitForTimeout(1500);
await desktop.screenshot({ path: "/home/hatch/workspace/app-screenshots/receptionist-prod-desktop.png" });
// Book a slot in the chat so the confirmation + dashboard state shows
await desktop.getByRole("button", { name: "Book an appointment", exact: true }).first().click();
await desktop.getByTestId("service-Emergency Dental Visit").click();
await desktop.waitForTimeout(800);
await desktop.screenshot({ path: "/home/hatch/workspace/app-screenshots/receptionist-prod-desktop-booking.png" });
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mobile.goto(base, { waitUntil: "networkidle" });
await mobile.waitForTimeout(1500);
await mobile.screenshot({ path: "/home/hatch/workspace/app-screenshots/receptionist-prod-mobile.png" });
await browser.close();
console.log("screenshots saved");
