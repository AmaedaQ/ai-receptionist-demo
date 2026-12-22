import { NextRequest, NextResponse } from "next/server";
import { isOwnerRequest } from "@/lib/auth";
import { emailAlertsConfigured, storageIsPermanent } from "@/lib/store";

export const dynamic = "force-dynamic";

// Owner only: tells the dashboard whether bookings are really saved and alerts really sent.
export async function GET(req: NextRequest) {
  if (!isOwnerRequest(req)) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  return NextResponse.json({ savedPermanently: storageIsPermanent(), emailAlerts: emailAlertsConfigured() });
}
