# PanganRescue — Design System & UI/UX Contract

This document is the single source of truth for all visual design, layout, typography, and UX decisions in **PanganRescue**. Every page, component, and phase must strictly adhere to these rules.

## 1. Visual Direction: Editorial Civic-Tech / Warm Utility

PanganRescue is a real-time, time-critical food rescue platform. The interface must feel **calm, trustworthy, operational, and fast**—inspired by modern utility products like _Linear_, _Stripe_, and _Too Good To Go_.

## 2. Color Tokens

Use these exact semantic tokens (define as CSS variables in `globals.css` and map in Tailwind):

| Role              | Token                     | Hex       | Usage                                                                      |
| :---------------- | :------------------------ | :-------- | :------------------------------------------------------------------------- |
| Canvas Background | `--bg-canvas`             | `#FAFAF7` | Main warm alabaster page background                                        |
| Surface / Card    | `--bg-surface`            | `#FFFFFF` | Cards, panels, drawers, modals                                             |
| Subtle Surface    | `--bg-subtle`             | `#F3F4F0` | Table headers, secondary panels, skeletons                                 |
| Border Default    | `--border-default`        | `#E5E7EB` | 1px crisp structural dividers and card borders                             |
| Primary Ink       | `--text-primary`          | `#111827` | Headings, primary data values                                              |
| Secondary Ink     | `--text-secondary`        | `#4B5563` | Descriptions, labels, metadata                                             |
| Brand Primary     | `--brand-emerald`         | `#0F5132` | Primary CTAs, active nav, verified badges                                  |
| Brand Hover       | `--brand-emerald-hover`   | `#0B3D26` | Primary button hover state                                                 |
| Brand Tint        | `--brand-mint`            | `#ECFDF5` | Subtle positive highlights, impact badges                                  |
| Brand Accent      | `--brand-terracotta`      | `#C2410C` | Secondary warm food accents, subtle category & urgent highlights (WCAG AA) |
| Brand Accent Tint | `--brand-terracotta-tint` | `#FFF7ED` | Subtle warm food surface & badge tint                                      |
| Status Available  | `--status-ok`             | `#15803D` | Fresh surplus (> 4h remaining)                                             |
| Status Urgent     | `--status-urgent`         | `#D97706` | Expiring soon (2h–4h remaining)                                            |
| Status Critical   | `--status-critical`       | `#DC2626` | Critical rescue (< 2h remaining) & errors                                  |
| Status Expired    | `--status-expired`        | `#6B7280` | Locked/expired or cancelled items                                          |

## 3. Typography

- **Primary UI & Display Font:** `Plus Jakarta Sans` (via `next/font/google`)
  - Headings: `font-semibold` or `font-bold`, tight letter-spacing (`tracking-tight` / `-0.02em`).
  - Body: `14px`–`15px` (`text-sm` / `text-[15px]`), `leading-relaxed`.
- **Data & Telemetry Font:** `JetBrains Mono` (via `next/font/google`)
  - Mandatory for all live countdown timers, portion counts, weights (`kg`), CO₂ metrics, distances (`km`), GPS coordinates, and QR handover codes.
  - Always apply `tabular-nums` so countdowns never jitter horizontally.

## 4. Responsive Web + Mobile-First PWA Layout

PanganRescue ships as a **single responsive Web App + Installable PWA**:

- **Desktop (`>= 1024px`):** Clean top header or slim left sidebar (`240px`) + spacious content canvas. On `/rescue`, use a **split-screen layout**: interactive `MapLibre GL` map (60% width) paired with a scrollable live rescue feed (40% width).
- **Mobile (`< 768px`):** Thumb-friendly layout optimized for field couriers and street-outreach volunteers:
  - Fixed bottom navigation bar (4 items max, `min-h-[44px]` touch targets).
  - Map + slide-up bottom sheet for listing details and one-tap claim/QR handover.
  - Installable PWA via `manifest.webmanifest` with app icons and offline fallback page.

## 5. Strict Anti-AI-Slop Rules (Mandatory)

- **NO** purple, indigo, or neon-cyan gradients anywhere in the UI.
- **NO** decorative emojis in headings, buttons, navigation, or status badges—use crisp `lucide-react` icons (`strokeWidth={1.75}`) exclusively.
- **NO** generic 3-column marketing hero cards filled with fluffy buzzwords. Lead the landing page with **live impact metrics + an interactive rescue map preview** and a clear action path.
- **NO** heavy drop shadows or frosted glassmorphism over busy content; rely on crisp `1px solid #E5E7EB` borders, subtle surface contrast, and generous spacing.
- **Motion discipline:** Use `framer-motion` only for purposeful micro-interactions (drawer transitions, subtle list entry, live status pulse)—never distracting bounce or floating animations.
- **Complete UI states:** Every async view MUST implement intentional **Skeleton Loading**, **Actionable Empty State**, and **Clear Error State** components.
- **Accessibility:** WCAG AA contrast minimum, keyboard-navigable Radix/shadcn primitives, visible focus rings, and `aria-label` on all icon-only buttons.
