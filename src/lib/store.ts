import fs from "fs";
import path from "path";

export type SmsLog = { to: string; recipient: string; body: string; at: string; simulated: boolean };
export type Booking = {
  id: string; service: string; slot: string; name: string; phone: string;
  createdAt: string; smsLogs: SmsLog[];
};

const file = path.join(process.cwd(), "data", "bookings.json");
function ensure() { if (!fs.existsSync(path.dirname(file))) fs.mkdirSync(path.dirname(file), { recursive: true }); if (!fs.existsSync(file)) fs.writeFileSync(file, "[]"); }
export function readBookings(): Booking[] { ensure(); try { return JSON.parse(fs.readFileSync(file, "utf-8")); } catch { return []; } }
export function writeBookings(b: Booking[]) { ensure(); fs.writeFileSync(file, JSON.stringify(b, null, 2)); }
export async function sendSms(to: string, body: string): Promise<boolean> {
  // Real Twilio path if keys exist, otherwise simulated (returns false = simulated)
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER) {
    try {
      const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64");
      await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`, {
        method: "POST",
        headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ To: to, From: process.env.TWILIO_PHONE_NUMBER, Body: body }),
      });
      return true;
    } catch { return false; }
  }
  return false;
}
