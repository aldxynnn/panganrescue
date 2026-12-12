# DESIGN.md — PanganRescue

> Single source of truth for visual design, tokens, typography, layout rhythm, motion, and microcopy across PanganRescue. Follow it deliberately; log every intentional exception in Section 14.

_Last updated: 2026-12-12 · Platform: Responsive Web + Installable PWA · Stack: Next.js 15, React 19, Tailwind CSS 3, Radix UI, MapLibre GL, Recharts, Framer Motion_

## 1. Product & audience

- **One-liner**: Real-time food surplus rescue dispatch connecting commercial kitchens in Jakarta, Tangerang, and Bandung with street-outreach volunteers, orphanages, food banks, and volunteer couriers before safe consumption windows close.
- **Primary user**: Hospitality kitchen coordinators posting surplus at closing time, community outreach coordinators claiming portions on a phone, and volunteer couriers navigating pickup/dropoff under time pressure.
- **Primary job**: Spot expiring surplus within reach, claim it atomically without conflict, and complete a verified QR handover before the countdown hits zero.
- **Context of use**: Mixed desktop dispatch consoles and one-handed mobile phones in kitchens, streets, and loading docks (often in evening/night shifts — dark mode matters). High urgency, zero patience for decorative fluff.
- **Language & locale**: Bilingual **Bahasa Indonesia** (default, formal-friendly operational tone) & **English**, metric units (`kg`, `km`, `porsi`), `dd MMM` dates, WIB (`Asia/Jakarta`).

## 2. Principles (with trade-offs)

1. **Dispatch clarity over SaaS decoration** — Lead immediately with live numbers, interactive corridor map, and actionable queues; never pad screens with marketing fluff or decorative icon cards.
2. **Architectural hairlines over card soup** — Separate metrics, filters, and process steps using 1px structural rules (`divide-x`, `divide-y`, surface bands) instead of nesting white cards inside cards.
3. **Field legibility over visual density** — Minimum `12px` (`text-xs`) for every piece of text, ≥ `44px` tap targets on mobile controls, and crisp contrast in both daylight alabaster and night-shift olive-graphite themes.
4. **Operational language over engineering jargon** — Public screens speak in human food-rescue terms; technical database/security terminology belongs on `/engineering`.

## 3. Aesthetic direction

- **Direction**: **Civic Dispatch Almanac** (Editorial Civic-Tech × Warm Utility).
- **Feels like**: Calm, decisive, field-ready (_tenang, tegas, siap lapangan_).
- **Never feels like**: Generic AI startup pitch deck, boxed KPI dashboard template.
- **Reference anchors (non-software)**: Indonesian railway departure boards (clear tabular countdowns, crisp hairline divisions, instant status scanning) × civic almanac print editions (editorial serif headlines on warm alabaster paper).
- **Signature elements**:
  1. **Editorial Serif × Telemetry Mono Pairing**: `Newsreader` display headlines on public narrative pages paired with `JetBrains Mono` (`tabular-nums`) for live countdowns, weights, and coordinates.
  2. **Hairline Dispatch Ledger Strips**: Continuous architectural bands with 1px rules (`divide-x` / `divide-y`) replacing floating card-soup grids for metrics, filters, and workflows.
- **Directions considered & rejected**:
  - _Cold enterprise SaaS (Inter + slate cards + blue accent)_ — anonymous and clinical.
  - _Warm playful consumer food app (rounded-3xl + illustrations + orange blobs)_ — undermines time-critical operational trust.

## 4. Typography

| Role              | Family              | Source                                  | Weights             | Fallback                  |
| ----------------- | ------------------- | --------------------------------------- | ------------------- | ------------------------- |
| Editorial Display | `Newsreader`        | `next/font/google` (`--font-editorial`) | 500, 600 (+ italic) | `Georgia, serif`          |
| UI & Body         | `Plus Jakarta Sans` | `next/font/google` (`--font-jakarta`)   | 400, 500, 600, 700  | `system-ui, sans-serif`   |
| Data & Telemetry  | `JetBrains Mono`    | `next/font/google` (`--font-jetbrains`) | 500, 600, 700       | `ui-monospace, monospace` |

Strict 7-step type scale (**no text smaller than 12px anywhere**):

| Token                   | Size / line-height | Weight  | Tracking                          | Usage                                                   |
| ----------------------- | ------------------ | ------- | --------------------------------- | ------------------------------------------------------- |
| `text-xs`               | `12px / 16px`      | 500–600 | `normal` (`+0.06em` if uppercase) | Metadata, badges, eyebrows, table headers               |
| `text-sm`               | `14px / 22px`      | 400–600 | `normal`                          | Primary body copy, buttons, form controls, feed details |
| `text-base`             | `16px / 24px`      | 500–600 | `-0.01em`                         | Lead paragraphs, card/section titles                    |
| `text-lg`               | `18px / 26px`      | 600     | `-0.015em`                        | Panel titles, sub-headings                              |
| `text-xl`               | `20px / 28px`      | 600–700 | `-0.02em`                         | Section headings, auth card titles                      |
| `text-2xl`              | `24px / 30px`      | 700     | `-0.02em`                         | Operational page H1, KPI numerals                       |
| `text-3xl` / `text-4xl` | `30px–40px / 1.12` | 600–700 | `-0.025em`                        | Editorial landing & impact H1 (`font-display`)          |

Rules:

- Apply `text-wrap: balance` on `h1, h2, h3` and `text-wrap: pretty` on `p`.
- Apply `font-variant-numeric: tabular-nums` on every number, countdown, distance, weight, and coordinate.
- Any `uppercase` micro-label MUST include `tracking-wider`.
- Never use `text-[10px]`, `text-[11px]`, or `text-[15px]`.

## 5. Color

All semantic tokens are stored as space-separated RGB channels in `src/app/globals.css` and mapped via `rgb(var(--token) / <alpha-value>)` in `tailwind.config.ts` so Tailwind opacity modifiers work reliably in light and dark modes.

| Role token                | Light (Warm Alabaster)    | Dark (Olive-Graphite)     | Usage                                               |
| ------------------------- | ------------------------- | ------------------------- | --------------------------------------------------- |
| `--bg-canvas`             | `#FAFAF7` (`250 250 247`) | `#111513` (`17 21 19`)    | Main page background                                |
| `--bg-surface`            | `#FFFFFF` (`255 255 255`) | `#171C19` (`23 28 25`)    | Panels, dispatch strips, inputs                     |
| `--bg-subtle`             | `#F2F4EE` (`242 244 238`) | `#1F2622` (`31 38 34`)    | Table headers, secondary bands, skeletons           |
| `--border-default`        | `#E1E5DC` (`225 229 220`) | `#2D3631` (`45 54 49`)    | 1px hairline structural rules                       |
| `--text-primary`          | `#141A17` (`20 26 23`)    | `#F1F4F0` (`241 244 240`) | Headings, primary data values                       |
| `--text-secondary`        | `#48534D` (`72 83 77`)    | `#A6B2AA` (`166 178 170`) | Descriptions, metadata (≥ 7:1 contrast)             |
| `--brand-emerald`         | `#0F5132` (`15 81 50`)    | `#45C486` (`69 196 134`)  | Primary CTA, active selection, verified accents     |
| `--brand-emerald-hover`   | `#0B3D26` (`11 61 38`)    | `#35B276` (`53 178 118`)  | Primary button hover                                |
| `--brand-foreground`      | `#FFFFFF` (`255 255 255`) | `#09130E` (`9 19 14`)     | Text/icons on solid `bg-brand` (≥ 8.5:1 both modes) |
| `--brand-mint`            | `#EAF7F0` (`234 247 240`) | `#142E22` (`20 46 34`)    | Selected rows, positive tint                        |
| `--brand-terracotta`      | `#B83B0A` (`184 59 10`)   | `#F48049` (`244 128 73`)  | Warm food & urgent secondary accent                 |
| `--brand-terracotta-tint` | `#FFF4ED` (`255 244 237`) | `#2D1B12` (`45 27 18`)    | Warm surface & urgent badge tint                    |
| `--status-ok`             | `#15803D` (`21 128 61`)   | `#4ADE80` (`74 222 128`)  | Fresh > 4h remaining                                |
| `--status-urgent-ink`     | `#92400E` (`146 64 14`)   | `#FBBF24` (`251 191 36`)  | Expiring 2–4h                                       |
| `--status-critical-ink`   | `#B91C1C` (`185 28 28`)   | `#FCA5A5` (`252 165 165`) | Critical < 2h & errors                              |
| `--status-expired-ink`    | `#48534D` (`72 83 77`)    | `#A6B2AA` (`166 178 170`) | Locked / expired                                    |

- **Accent meaning**: Emerald (`brand`) = primary action, active selection, verified rescue. Terracotta = urgent culinary attention. Red = critical < 2h countdown or destructive/error.
- **Rules**: Never more than one solid `bg-brand` CTA per visual group. Never hardcode raw hex in JSX components except SVG brandmarks, QR canvas, and MapLibre/Recharts canvas paint configs that read CSS tokens at runtime.

## 6. Layout & spacing

- **Base unit**: `4px`. Container max-width: `max-w-7xl` (`1280px`) on public pages, `max-w-6xl` (`1152px`) inside dashboard shell.
- **Breakpoints**: Mobile `< 640px` (`375px` verified), Tablet `640px–1023px` (`768px` verified), Desktop `≥ 1024px` (`1280px–1440px` verified).
- **Public Header**: Desktop inline nav activates at `lg:` (`≥ 1024px`) so `768px` tablets never collide; compact secondary nav bar below `lg:`. Brand wordmark never truncates; `KORIDOR-ID` badge shows at `xl:` only.
- **Section rhythm**: Alternate open canvas typography → hairline architectural metric strips → split 60/40 map+feed workspace → flat numbered operational index. No uniform card grids.

## 7. Shape & elevation

- **Radius scale (3 tokens)**: `rounded-sm` (`4px` — micro tags/inline code), `rounded-md` (`8px` — buttons, inputs, controls), `rounded-lg` (`12px` — structural panels, cards, dialogs). `rounded-full` strictly for status dots and countdown badges.
- **Separation rule**: Crisp `1px solid rgb(var(--border-default))` + subtle surface step (`canvas` → `surface` → `subtle`). Avoid shadows except floating map popups, route overlays, and toast notifications.

## 8. Motion

- **Durations**: `150ms` micro-interactions (`transition-colors`), `200ms` sheets/drawers.
- **What animates**: Mobile detail drawer slide, active listing summary fade, subtle critical pin pulse on live map.
- **What never animates**: Card hover scale (`hover:scale-*` banned), `transition-all` (banned), bounce/float loops.
- **Reduced motion**: Wrap app in `<MotionConfig reducedMotion="user">` and disable CSS animations/transitions under `@media (prefers-reduced-motion: reduce)`.

## 9. Iconography & imagery

- **Icon set**: `lucide-react`, uniform `strokeWidth={1.75}`, sized `14px–16px` inline with text, always `aria-hidden="true"` when decorative.
- **Imagery**: Real MapLibre vector tiles, real uploaded surplus food photography (`next/image`), custom geometric `PanganRescueMark` SVG. Zero emojis, stock blobs, or AI hero illustrations.

## 10. Components

- **Buttons**: One solid primary (`bg-brand text-brand-foreground`) per section; quiet `outline` secondary; `ghost` tertiary. Minimum `44px` height on interactive touch controls.
- **Cards**: Used only for discrete selectable/actionable units (surplus listing, auth container, map shell). Never nest cards inside cards.
- **Badges**: Maximum 2 badges per listing card (countdown + 1 key attribute). Never pile 4–5 pills on a single item.
- **States**: Every async view implements `RescueFeedSkeleton`, `ActionableEmptyState`, and `OperationalErrorState`.

## 11. Voice & microcopy

- **Tone**: Calm, specific, human, field-operational.
- **Indonesian rules**: Use everyday operational Bahasa Indonesia (_batas konsumsi_, _laporan dampak_, _peta penyaluran_). Keep database/security terms (`PostGIS`, `PostgreSQL FOR UPDATE`, `RLS`) confined to `/engineering`.

## 12. Platform notes

- **Web & Mobile PWA**: Use `min-h-svh` and `dvh` instead of `min-h-screen` / `100vh`. Set `color-scheme: light dark` and dynamic theme-color support. Wrap hover effects safely; keep all mobile buttons ≥ `44px` tap targets with zero horizontal overflow at `375px` and `768px`.

## 13. Project-specific don'ts

- No purple/violet gradients, gradient text, glassmorphism cards, or decorative emojis.
- No `<12px` text (`text-[10px]`, `text-[11px]`).
- No nested cards inside cards.
- No `hover:scale-*` or `transition-all`.
- No raw hex CSS variables in Tailwind v3 (always RGB channels).

## 14. Decision log

| Date       | Decision                                                                               | Why                                                                                                                | Alternatives                                        |
| ---------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| 2026-12-12 | Switch CSS color vars to RGB channel format (`rgb(var(--x) / <alpha-value>)`)          | Fixes 94 broken Tailwind v3 opacity modifiers across map overlays, badges, and selection tints                     | Rewriting every `/opacity` class manually (fragile) |
| 2026-12-12 | Add `Newsreader` display serif on editorial public H1s                                 | Creates unmistakable Civic Dispatch Almanac identity while preserving `Plus Jakarta Sans` for dense operational UI | Single-family sans everywhere (looked generic)      |
| 2026-12-12 | Add Olive-Graphite dark mode + ThemeToggle (`light`/`dark`)                            | Couriers & outreach teams operate heavily at night; achieves full color & platform craft                           | Light-only mode                                     |
| 2026-12-12 | Preserve E2E-asserted headings/KPI labels while de-jargonizing surrounding public copy | Keeps 100% Playwright & unit test compatibility while removing AI/database jargon                                  | Breaking E2E copy contracts                         |
