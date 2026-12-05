import type { Metadata } from "next";
import "./globals.css";
import { clientConfig } from "@/config/clientConfig";
export const metadata: Metadata = { title: clientConfig.businessName, description: clientConfig.tagline };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body>{children}</body></html>);
}
