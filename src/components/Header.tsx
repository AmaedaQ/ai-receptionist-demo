import type { ClinicSettings } from "@/lib/settings";

export default function Header({ settings, link }: { settings: ClinicSettings; link: { href: string; text: string } }) {
  return (
    <>
      <p data-testid="demo-notice" className="bg-ink px-4 py-2 text-center text-[15px] text-white">Concept demo, not a clinic&apos;s real website. Please don&apos;t enter real details.</p>
      <header className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-8 gap-y-2 px-5 py-5 sm:px-8">
        <a href="/" className="text-xl font-extrabold tracking-tight">{settings.businessName || "Your Clinic"}</a>
        <nav className="flex items-center gap-6 font-semibold">
          {settings.phone && <a data-testid="chat-call-link" href={`tel:${settings.phone.replace(/[^0-9+]/g, "")}`} className="hover:underline">Call {settings.phone}</a>}
          <a href={link.href} className="hover:underline">{link.text}</a>
        </nav>
      </header>
    </>
  );
}
