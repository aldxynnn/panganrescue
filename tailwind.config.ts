import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        subtle: "var(--bg-subtle)",
        border: "var(--border-default)",
        ink: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
        },
        brand: {
          DEFAULT: "var(--brand-emerald)",
          hover: "var(--brand-emerald-hover)",
          mint: "var(--brand-mint)",
          terracotta: "var(--brand-terracotta)",
          terracottaTint: "var(--brand-terracotta-tint)",
        },
        status: {
          ok: "var(--status-ok)",
          urgent: "var(--status-urgent)",
          urgentInk: "var(--status-urgent-ink)",
          urgentTint: "var(--status-urgent-tint)",
          critical: "var(--status-critical)",
          criticalInk: "var(--status-critical-ink)",
          criticalTint: "var(--status-critical-tint)",
          expired: "var(--status-expired)",
          expiredInk: "var(--status-expired-ink)",
        },
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains)", "ui-monospace", "monospace"],
      },
      borderRadius: {
        lg: "0.75rem",
        md: "0.5rem",
        sm: "0.375rem",
      },
    },
  },
  plugins: [],
};

export default config;
