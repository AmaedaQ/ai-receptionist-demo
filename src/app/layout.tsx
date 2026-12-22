import type { Metadata } from "next";
import "./globals.css";
import "./fonts-inter.css";
import "./fonts-fraunces.css";
import "./fonts-fraunces-italic.css";

export const metadata: Metadata = { title: "AI Receptionist — Book an appointment online", description: "Book an appointment online with the clinic's AI receptionist.", robots: { index: false, follow: false } };

// Runs before first paint: applies the saved theme (or the OS preference)
// so the page never flashes the wrong colour scheme.
const themeInitScript = `try{var t=localStorage.getItem("theme");if(t==="dark"||(!t&&window.matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.classList.add("dark")}}catch(e){}`;

// NOTE: fonts are embedded as base64 data URIs in the sibling CSS
// files imported above (Fraunces + Inter, latin subsets) — editorial
// type with no runtime CDN and no binary files in the repo.
// next/font/google was removed: it fails the Vercel build when the build
// sandbox cannot reach Google Fonts. (hero-photo.css is no longer
// imported — the stock X-ray photo was removed from the page.)

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {children}
      </body>
    </html>
  );
}
