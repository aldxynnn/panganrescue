# PanganRescue

**Real-time civic-tech food surplus rescue and redistribution platform** connecting verified commercial kitchens with street-outreach volunteer teams, orphanages, food banks, and volunteer couriers across Indonesia.

[![CI](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml/badge.svg)](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml)
[![Release v2.0.0](https://img.shields.io/badge/Release-v2.0.0-0F5132)](https://github.com/aldxynnn/panganrescue/releases/tag/v2.0.0)
[![License: MIT](https://img.shields.io/badge/License-MIT-0F5132.svg)](./LICENSE)
![Next.js 15](https://img.shields.io/badge/Next.js-15-111827?logo=nextdotjs&logoColor=white)
![TypeScript Strict](https://img.shields.io/badge/TypeScript-Strict-0F5132?logo=typescript&logoColor=white)
![Supabase PostGIS](https://img.shields.io/badge/Supabase-PostGIS-0F5132?logo=supabase&logoColor=white)
![Vitest 106 Unit Tests](https://img.shields.io/badge/Vitest-106%20unit%20tests-0F5132?logo=vitest&logoColor=white)
![Playwright 27 E2E + WCAG 2.1 AA](https://img.shields.io/badge/Playwright-27%20E2E%20%2B%20WCAG%202.1%20AA-0F5132?logo=playwright&logoColor=white)
![Prod Audit: 0 Vulnerabilities](https://img.shields.io/badge/Prod%20Audit-0%20vulnerabilities-15803D)

### Quick Links & Live Demo

| Experience                         | Live URL                                                                           | Highlights                                                                                                          |
| :--------------------------------- | :--------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| **Landing & Corridor Overview**    | [panganrescue.vercel.app](https://panganrescue.vercel.app/)                        | Live PostGIS corridor map, real-time urgency queue, zero-PII KPIs, zero-flicker `ID \| EN` i18n                     |
| **Live Rescue Map**                | [panganrescue.vercel.app/rescue](https://panganrescue.vercel.app/rescue)           | Native MapLibre GeoJSON clustering, OSRM road ETA polylines, opt-in Realtime urgent surplus alerts (`<= 2h`)        |
| **Public Impact Ledger**           | [panganrescue.vercel.app/impact](https://panganrescue.vercel.app/impact)           | Zero-PII rescued kg, portions, category-weighted `CO2e` charts, anonymized delivery ledger                          |
| **Interactive Engineering Portal** | [panganrescue.vercel.app/engineering](https://panganrescue.vercel.app/engineering) | Live `SELECT ... FOR UPDATE` race-condition simulator (`200 OK` vs `409 Conflict`), PostGIS latency & health probes |
| **1-Click 4-Role Demo Login**      | [panganrescue.vercel.app/login](https://panganrescue.vercel.app/login)             | Built-in Quick Demo panel auto-filling **Donor**, **Recipient**, **Courier**, and **Admin** accounts in 1 click     |
| **Interactive Field Sandbox**      | [panganrescue.vercel.app/demo](https://panganrescue.vercel.app/demo)               | Try AI Photo-to-Listing fallback, WebRTC/jsQR handover modal, POD geofence verification, and ESG PDF export         |

---

## Product Screenshots (`v2.0.0`)

### 1. Landing Page & Live Corridor Dispatch (`1440x900`)

![PanganRescue Landing Page](docs/screenshots/landing-desktop.png)

### 2. Live PostGIS Rescue Map (Native Clustering + OSRM Route ETA) & Mobile PWA

|                Desktop Split-Screen (`60%` Clustered MapLibre / `40%` Feed)                 |                           Mobile Field Dispatch (`390x844` PWA Viewport)                           |
| :-----------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------: |
| ![PanganRescue Desktop Rescue Map with Clustering](docs/screenshots/rescue-map-desktop.png) | <img src="docs/screenshots/rescue-mobile.png" alt="PanganRescue Mobile Rescue View" width="280" /> |

### 3. Zero-PII Public Impact Dashboard (`1440x900`)

![PanganRescue Public Impact Dashboard](docs/screenshots/impact-dashboard.png)

### 4. Interactive Engineering Showcase — Concurrency Race Simulator & PostGIS Telemetry (`1440x900`)

![PanganRescue Interactive Engineering Showcase](docs/screenshots/engineering-showcase.png)

---

## Problem Statement

Commercial hospitality kitchens, bakeries, restaurants, and supermarkets discard safe, edible food daily because conventional donation channels lack **real-time expiry enforcement**, **geospatial courier matching**, **chain-of-custody verification**, and **measurable ESG/CSR reporting**. Meanwhile, street-outreach volunteer communities, food banks, and orphanages operate on thin margins and narrow evening distribution windows across dense Indonesian metro corridors (Jakarta, Tangerang/BSD, and Bandung).

**PanganRescue v2.0.0** closes that gap inside strict food-safety time windows (`available` -> `urgent` -> hard-locked `expired`) using PostgreSQL `SELECT ... FOR UPDATE` locks, PostGIS radius queries, native MapLibre clustering, AI photo-assisted intake, WebRTC QR + geofenced Proof of Delivery (POD), automated ESG PDF certificates, and full defense-in-depth security controls.

---

## Architecture Diagram (`v2.0.0`)

```mermaid
flowchart TB
  subgraph Client["Client & Mobile-First PWA (Next.js 15 + React 19)"]
    UI["Landing, /rescue, /impact, /engineering, /dashboard"]
    Map["MapLibre GL Vector Map (Native GeoJSON Clustering + OSRM Polylines)"]
    Alerts["Supabase Realtime Urgent Alerts + WhatsApp wa.me Coordination"]
    Scanner["WebRTC Camera / jsQR Modal Scanner + GPS POD Capture"]
    PDF["Client-Side jsPDF ESG/CSR Impact Certificate Generator"]
  end

  subgraph Edge["Next.js 15 App Router & Security Layer"]
    Headers["Strict CSP + HSTS + X-Frame-Options: DENY + Permissions-Policy"]
    Guards["Separate Page Guards (redirect) vs API Guards (JSON 401/403)"]
    Validation["Jitless Zod v4 Schemas + Sliding-Window Rate Limiter"]
    Logger["PII-Redacted Structured JSON Logger"]
    APIs["Route Handlers (/api/listings, /claims, /ai, /route-eta, /health, /admin/audit-logs)"]
    Cron["Vercel Cron 4h (/api/cron/reseed-demo, Constant-Time CRON_SECRET)"]
    Sim["/api/engineering/simulate-concurrency (FOR UPDATE Race Probe)"]
  end

  subgraph External["External Services (Graceful Deterministic Fallbacks)"]
    Gemini["Gemini Vision AI (Photo-to-Listing -> Heuristic Fallback)"]
    OSRM["OSRM Driving Route ETA (120s Cache -> Haversine Fallback)"]
    Geo["Photon / Nominatim Geocoding (Register Map Pin Picker)"]
  end

  subgraph Data["Supabase PostgreSQL + PostGIS + Storage (Migrations 001-008)"]
    PostGIS["PostGIS GiST Geography (ST_DWithin Matching + <= 250m POD Geofence)"]
    RPCs["SECURITY DEFINER FOR UPDATE RPCs (Atomic Claims & Handover)"]
    Audit["Append-Only audit_logs (FORCE RLS Admin-Only + Auto Triggers)"]
    Storage["Supabase Storage listing-images (Magic-Byte <= 5MB + UUID Paths)"]
    Reseed["reseed_demo_corridor_listings() (service_role Only)"]
  end

  Client -->|HTTPS| Headers --> Guards --> Validation --> APIs
  Validation --> Sim
  APIs --> Logger
  APIs -->|Magic-Byte Checked Photo| Gemini
  APIs --> OSRM
  APIs --> Geo
  APIs -->|RLS + RPCs| PostGIS
  APIs -->|Atomic Transactions| RPCs
  APIs -->|Admin Read| Audit
  APIs -->|Scoped Upload| Storage
  Sim -->|Isolated Scratch Table / Mutex| RPCs
  Cron -->|Bearer TimingSafeEqual| Reseed
  RPCs -->|Automatic Triggers| Audit
  PostGIS -->|postgres_changes| Alerts
```

---

## Engineering & Security Highlights (Verified Metrics)

All figures below come directly from executed test suites, static checks, and production audits on `v2.0.0`:

| Domain                     | Verified Control / Implementation                                                                                                                               | Proof / Gate Result                                    |
| :------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------- |
| **Unit & Domain Suite**    | Domain logic (expiry state machine, CO2e math, handover FSM, POD geofence, OSRM ETA, AI fallback, WhatsApp, ESG PDF `%PDF-`, cron guard, PII redaction, health) | **106 passing tests** across **17 Vitest files**       |
| **E2E, CSP & A11y Suite**  | Critical flows, mobile/tablet zero-overflow (`390x844`, `768x1024`), security headers + zero `securitypolicyviolation` events, and `@axe-core/playwright`       | **27 passing Playwright tests** (15 E2E + 12 WCAG)     |
| **WCAG 2.1 AA Compliance** | Automated `axe-core` audit across `/`, `/rescue`, `/impact`, `/engineering`, `/privacy`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/demo`  | **0 critical / serious violations**                    |
| **Supply Chain Security**  | `npm audit --omit=dev` against production dependency tree                                                                                                       | **0 production vulnerabilities**                       |
| **Strict CSP + Jitless**   | Strict `Content-Security-Policy` (no `'unsafe-eval'` in prod) paired with `z.config({ jitless: true })` in `src/lib/zod.ts` so Zod v4 never uses `new Function` | Verified by E2E zero-CSP-violation listener            |
| **Atomic Concurrency**     | `claim_surplus_listing` locks rows with `SELECT ... FOR UPDATE` + partial unique index `claims_one_active_per_listing_idx`                                      | Live interactive proof on `/engineering` (`200`+`409`) |
| **Database RLS & Audit**   | `FORCE ROW LEVEL SECURITY` on `profiles`, `surplus_listings`, `claims`, `impact_events`, and append-only admin-only `audit_logs` (migrations `001`–`008`)       | Zero direct client writes to `claims`/`audit_logs`     |
| **Rate Limiting & Cron**   | Sliding-window `checkRateLimit` / `checkCompositeRateLimit` on 8 API routes; constant-time SHA-256 + `crypto.timingSafeEqual` on `/api/cron/reseed-demo`        | Unit-tested 429 + `Retry-After` & fail-closed 401      |
| **Geofenced POD & Upload** | Server-authoritative PostGIS `<= 250 m` delivery geofence (`confirm_claim_delivery`); magic-byte (`JPEG`/`PNG`/`WebP`) + `5 MB` cap + UUID folder isolation     | Enforced at API, Storage RLS, and SQL RPC layers       |
| **Zero-PII Observability** | Structured JSON logger (`src/lib/observability/logger.ts`) redacting Bearer tokens, JWTs, API keys, emails, phone numbers, and street addresses                 | Verified by dedicated logger & audit-log tests         |

---

## Key Features (`v2.0.0`)

- **PostGIS Geospatial Matching & Native Clustering:** `find_nearby_surplus_listings` queries `geography(Point, 4326)` GiST indexes (`ST_DWithin`) with urgent-first sorting (`<= 2h`), rendered on a stabilized MapLibre GL vector map with 3-tier style fallback (OpenFreeMap -> CARTO Vector -> CARTO Raster) and native GeoJSON marker clustering (`clusterRadius: 52`, `clusterMaxZoom: 14`).
- **Gemini Vision AI Photo-to-Listing Assistant:** Donors upload a food photo to `/api/ai/analyze-food` for automatic title, food category, portion/weight estimate, storage tier, safe window, and allergen suggestions — falling back deterministically to local heuristics when `GEMINI_API_KEY` is omitted or upstream times out.
- **OSRM Driving Route ETA & Map Polylines:** `/api/route-eta` fetches real road geometry and driving ETA from OSRM with a 120-second in-memory cache and instant Haversine road-factor fallback (`1.3x`) so couriers always see distance and ETA.
- **WebRTC / jsQR Handover & PostGIS Geofenced POD:** Volunteer couriers verify pickup via live camera QR scan (`jsQR` + manual fallback) and a 3-point Food Safety Checklist, then submit Proof of Delivery photos verified server-side within `<= 250 m` via PostGIS `ST_Distance`.
- **Automated ESG / CSR Impact Certificates (PDF):** Donors generate branded, transaction-backed single-rescue or portfolio summary PDF certificates (`jsPDF`) with verified weight (`kg`), portions, and category-weighted `CO2e` savings in Indonesian or English.
- **Realtime Urgent Alerts & WhatsApp Coordination:** Opt-in Supabase Realtime + Web Notification/toast alerts notify nearby volunteers when urgent surplus (`<= 2h`) drops within radius, paired with 1-tap prefilled Indonesian `wa.me` coordination and Google Maps directions.
- **Self-Healing 4-Hour Corridor Demo Cron:** Vercel Cron (`0 */4 * * *`) invokes `/api/cron/reseed-demo` with constant-time `CRON_SECRET` auth to run `reseed_demo_corridor_listings()`, cleaning junk test rows and ensuring `>= 6` fresh Jabodetabek & Bandung listings stay live around the clock.
- **Admin Operations Audit Console & `/engineering` Showcase:** Admins inspect append-only, zero-PII `audit_logs` in `/dashboard/admin`, while anyone can benchmark live PostGIS latency and run the isolated `SELECT ... FOR UPDATE` race simulator on `/engineering`.

---

## Tech Stack

| Layer                    | Technologies                                                                                   |
| :----------------------- | :--------------------------------------------------------------------------------------------- |
| **Framework & Language** | Next.js 15 (App Router), React 19, TypeScript (`strict: true`, zero `any`)                     |
| **Styling & UI**         | Tailwind CSS, Radix UI primitives (shadcn/ui), Framer Motion, Lucide Icons                     |
| **Maps, Routing & Data** | MapLibre GL JS (OpenFreeMap / CARTO Positron), OSRM, Photon / Nominatim, Recharts              |
| **AI, QR & PDF**         | Google Gemini Vision API (heuristic fallback), `jsqr` + WebRTC, `qrcode.react`, `jspdf`        |
| **Backend & Geospatial** | Supabase (PostgreSQL + PostGIS + Auth + Realtime + Storage + `FORCE RLS` + SQL RPCs)           |
| **State & Validation**   | TanStack Query v5, React Hook Form, Zod v4 (`jitless: true`)                                   |
| **Testing & CI/CD**      | Vitest, Playwright, `@axe-core/playwright`, ESLint 9, Prettier, GitHub Actions, Vercel + Crons |

---

## Local Setup & Supabase Migrations

### 1. Clone and install dependencies

```bash
git clone https://github.com/aldxynnn/panganrescue.git
cd panganrescue
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env.local
```

See [`.env.example`](./.env.example) for full documentation of client-safe (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`) and server-only (`SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL`) variables.

> **Demo Fallback Mode:** If `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are left blank or set to placeholders, public routes (`/`, `/rescue`, `/impact`, `/engineering`, `/demo`, `/api/listings/nearby`, `/api/impact`, `/api/health`) automatically run in deterministic Jakarta/Tangerang/Bandung demo mode, while `/dashboard` redirects to `/login` and protected `/api/*` endpoints return JSON `401`.

### 3. Apply Supabase SQL migrations (`001`–`008`, in order)

Apply migrations via Supabase CLI (`supabase db push` / `supabase db reset`) or the SQL Editor, followed by the seed dataset:

1. [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql) — PostGIS extension, core tables, GiST & partial unique concurrency indexes, initial RLS, `claim_surplus_listing`
2. [`supabase/migrations/002_handover_and_storage.sql`](./supabase/migrations/002_handover_and_storage.sql) — `listing-images` storage bucket policies, `assign_courier_to_claim`, `confirm_claim_pickup`, `confirm_claim_delivery`, `cancel_claim`
3. [`supabase/migrations/003_geospatial_matching_and_impact.sql`](./supabase/migrations/003_geospatial_matching_and_impact.sql) — `find_nearby_surplus_listings`, `get_public_impact_summary`, Supabase Realtime publication
4. [`supabase/migrations/004_rls_hardening.sql`](./supabase/migrations/004_rls_hardening.sql) — Non-recursive `SECURITY DEFINER` RLS helpers, direct `claims` mutation lock, expiry trigger guard, scoped counterparty `profiles` PII isolation, zero-PII impact hardening
5. [`supabase/migrations/005_auto_reseed_demo.sql`](./supabase/migrations/005_auto_reseed_demo.sql) — Idempotent `reseed_demo_corridor_listings()` (`service_role` only) for junk test cleanup and 4-hour corridor reseed
6. [`supabase/migrations/006_profile_signup_location.sql`](./supabase/migrations/006_profile_signup_location.sql) — Persists verified `geography(Point, 4326)` coordinates from signup metadata in `handle_new_user()`
7. [`supabase/migrations/007_pod_geofence.sql`](./supabase/migrations/007_pod_geofence.sql) — POD geofence columns + range/pairing constraints, courier/recipient POD storage RLS, and authoritative PostGIS `<= 250 m` `confirm_claim_delivery()` upgrade
8. [`supabase/migrations/008_audit_logs_and_showcase.sql`](./supabase/migrations/008_audit_logs_and_showcase.sql) — Append-only `audit_logs` (`FORCE ROW LEVEL SECURITY`, admin-only `SELECT`), automated zero-PII audit triggers, `get_system_health_telemetry()`, and isolated `private.concurrency_simulation_slots` `FOR UPDATE` lock probe
9. [`supabase/seed.sql`](./supabase/seed.sql) — Realistic Jabodetabek & Bandung corridor demo dataset

### 4. Start the development server

```bash
npm run dev
```

---

## Verification & Quality Gates

Every release must pass all 7 verification commands with exit code `0`:

```bash
npm run lint                # ESLint 9 (--max-warnings=0)
npx tsc --noEmit            # Strict TypeScript check
npm run test                # 106 Vitest unit tests (17 files)
npm run format:check        # Prettier formatting check
npm run build               # Next.js 15 production build
npm run test:e2e            # 27 Playwright E2E, CSP & WCAG 2.1 AA tests
npm audit --omit=dev        # 0 production vulnerabilities
```

To regenerate portfolio screenshots in `docs/screenshots/` against a running local production server (`http://127.0.0.1:3100`):

```bash
npm run docs:screenshots
```

---

## Vercel Deployment Guide

1. Push this repository to GitHub and import it in **Vercel** (Node.js `22.x`).
2. Configure environment variables in Vercel Project Settings:
   - Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`
   - Recommended for full v2.0.0 automation: `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` (4h Vercel Cron in [`vercel.json`](./vercel.json))
   - Optional AI Vision: `GEMINI_API_KEY`, `GEMINI_MODEL` (e.g., `gemini-4-hydrogen`; defaults to `gemini-2.5-flash`, with deterministic heuristic fallback when unset)
3. In **Supabase Auth -> URL Configuration**, add your production domain and `/auth/callback`, `/login`, `/reset-password`, and `/dashboard` redirect URLs.
4. Security headers (strict `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`) are pre-configured in [`next.config.ts`](./next.config.ts).

---

## Documentation & Governance

- Changelog (v1.0.0 -> v2.0.0): [`CHANGELOG.md`](./CHANGELOG.md)
- Architecture & Engineering Standards: [`ARCHITECTURE.md`](./ARCHITECTURE.md)
- Security Policy & Controls: [`SECURITY.md`](./SECURITY.md)
- Design System & UI/UX Contract: [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md)
- Contribution Guidelines: [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- License: [`LICENSE`](./LICENSE) (MIT)
