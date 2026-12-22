import Receptionist from "@/components/Receptionist";
import { readSettings } from "@/lib/settings";

// Settings are read per request, so the first paint already has the clinic's details.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  return <Receptionist view="home" initialSettings={await readSettings()} />;
}
