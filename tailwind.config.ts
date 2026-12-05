import type { Config } from "tailwindcss";
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "var(--font-body)", "ui-sans-system", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        display: ["Fraunces", "var(--font-display)", "Georgia", "serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      colors: {
        brand: { DEFAULT: "#E67E22", dark: "#B85C14", soft: "#DFF2E9" },
        mint: { bg: "#FAFBF9", surface: "#FFFFFF", text: "#262626", muted: "#5C6B64", border: "#E4EBE7" },
      },
      boxShadow: {
        soft: "0 1px 2px rgb(16 24 40 / .06), 0 4px 16px rgb(16 24 40 / .08)",
        card: "0 1px 2px rgb(16 24 40 / .05), 0 8px 24px rgb(16 24 40 / .06)",
        lift: "0 12px 32px rgb(16 24 40 / .12)",
      },
      borderRadius: { "4xl": "2rem" },
    },
  },
  plugins: [],
};
export default config;
