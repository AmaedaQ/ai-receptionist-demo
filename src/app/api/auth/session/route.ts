import { NextRequest, NextResponse } from "next/server";
import { getOwnerEmail, ownerAuthConfigured } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const email = getOwnerEmail(req);
  return NextResponse.json({ authenticated: email !== null, email, configured: ownerAuthConfigured() });
}
