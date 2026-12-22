import Reception from "@/components/Reception";
import { readSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reception desk" };

export default async function OwnerPage() {
  return <Reception initial={await readSettings()} />;
}
