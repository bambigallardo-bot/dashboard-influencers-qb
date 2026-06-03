import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: "#111827", accent: "#6366f1" },
      },
    },
  },
  plugins: [],
} satisfies Config;
