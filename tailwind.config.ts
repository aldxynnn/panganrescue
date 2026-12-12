import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--bg-canvas) / <alpha-value>)",
        surface: "rgb(var(--bg-surface) / <alpha-value>)",
        subtle: "rgb(var(--bg-subtle) / <alpha-value>)",
        scrim: "rgb(var(--bg-scrim) / <alpha-value>)",
        border: "rgb(var(--border-default) / <alpha-value>)",
        ink: {
          primary: "rgb(var(--text-primary) / <alpha-value>)",
          secondary: "rgb(var(--text-secondary) / <alpha-value>)",
        },
        brand: {
          DEFAULT: "rgb(var(--brand-emerald) / <alpha-value>)",
          hover: "rgb(var(--brand-emerald-hover) / <alpha-value>)",
          foreground: "rgb(var(--brand-foreground) / <alpha-value>)",
          mint: "rgb(var(--brand-mint) / <alpha-value>)",
          terracotta: "rgb(var(--brand-terracotta) / <alpha-value>)",
          terracottaTint: "rgb(var(--brand-terracotta-tint) / <alpha-value>)",
        },
        status: {
          ok: "rgb(var(--status-ok) / <alpha-value>)",
          urgent: "rgb(var(--status-urgent) / <alpha-value>)",
          urgentInk: "rgb(var(--status-urgent-ink) / <alpha-value>)",
          urgentTint: "rgb(var(--status-urgent-tint) / <alpha-value>)",
          critical: "rgb(var(--status-critical) / <alpha-value>)",
          criticalInk: "rgb(var(--status-critical-ink) / <alpha-value>)",
          criticalTint: "rgb(var(--status-critical-tint) / <alpha-value>)",
          expired: "rgb(var(--status-expired) / <alpha-value>)",
          expiredInk: "rgb(var(--status-expired-ink) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
        display: ["var(--font-editorial)", "Georgia", "serif"],
        mono: ["var(--font-jetbrains)", "ui-monospace", "monospace"],
      },
      borderRadius: {
        lg: "0.75rem",
        md: "0.5rem",
        sm: "0.25rem",
      },
    },
  },
  plugins: [],
};

export default config;
