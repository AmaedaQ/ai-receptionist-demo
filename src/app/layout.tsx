import type { Metadata } from "next";
import "@fontsource-variable/gabarito";
import "./globals.css";

// The clinic is invented, so the demo stays out of search results.
export const metadata: Metadata = { title: "Ask for a dental appointment (demo)", description: "Pick a day and a time, and send the clinic a request at any hour.", robots: { index: false, follow: false } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className="font-sans antialiased">{children}</body></html>;
}
