import type { Config } from "tailwindcss";
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-body)", "ui-sans-system", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Inter", "sans-serif"],
        display: ["var(--font-display)", "Georgia", "serif"],
      },
      colors: {
        brand: { DEFAULT: "#0E7C6B", dark: "#0A5F53", soft: "#E6F4F1" },
        mint: { bg: "#F7FAF9", surface: "#FFFFFF", text: "#12211E", muted: "#5B6B67", border: "#DCE6E3" },
      },
      boxShadow: {
        soft: "0 1px 2px rgb(16 24 40 / .06), 0 4px 16px rgb(16 24 40 / .08)",
        lift: "0 12px 32px rgb(16 24 40 / .12)",
      },
      borderRadius: { "4xl": "2rem" },
    },
  },
  plugins: [],
};
export default config;
