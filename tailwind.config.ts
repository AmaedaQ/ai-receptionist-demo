import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ['"Gabarito Variable"', "system-ui", "sans-serif"], display: ['"Gabarito Variable"', "system-ui", "sans-serif"] },
      colors: {
        ink: "#0A3A40", paste: "#BDEBE1", lip: "#E8415A", mouth: "#7D1230", gold: "#FFC93C", soft: "#3F666A", line: "#C9DEDB",
        // Names used by the reception dashboard.
        brand: { DEFAULT: "#0A3A40", dark: "#0A3A40", soft: "#E3F6F2" },
        mint: { bg: "#E3F6F2", surface: "#fff", text: "#0A3A40", muted: "#3F666A", border: "#C9DEDB" },
      },
      boxShadow: { card: "none", soft: "none", lift: "none" },
    },
  },
} satisfies Config;
