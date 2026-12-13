# PanganRescue

**Real-time food surplus rescue and redistribution web app (PWA)** connecting commercial kitchens with street-outreach volunteers, orphanages, food banks, and volunteer couriers across Indonesia (Jabodetabek & Bandung corridors).

[![CI](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml/badge.svg)](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml)
[![Release v2.0.0](https://img.shields.io/badge/Release-v2.0.0-0F5132)](https://github.com/aldxynnn/panganrescue/releases/tag/v2.0.0)
[![License: MIT](https://img.shields.io/badge/License-MIT-0F5132.svg)](./LICENSE)
![Next.js 15](https://img.shields.io/badge/Next.js-15-111827?logo=nextdotjs&logoColor=white)
![TypeScript Strict](https://img.shields.io/badge/TypeScript-Strict-0F5132?logo=typescript&logoColor=white)
![Supabase PostGIS](https://img.shields.io/badge/Supabase-PostGIS-0F5132?logo=supabase&logoColor=white)
![Vitest 106 Unit Tests](https://img.shields.io/badge/Vitest-106%20unit%20tests-0F5132?logo=vitest&logoColor=white)
![Playwright 27 E2E + WCAG 2.1 AA](https://img.shields.io/badge/Playwright-27%20E2E%20%2B%20WCAG%202.1%20AA-0F5132?logo=playwright&logoColor=white)
![Prod Audit: 0 Vulnerabilities](https://img.shields.io/badge/Prod%20Audit-0%20vulnerabilities-15803D)

---

## Live Routes

| Route                           | Live URL                                                                           | Purpose                                                                                                 |
| :------------------------------ | :--------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------ |
| **Landing & Corridor Overview** | [panganrescue.vercel.app](https://panganrescue.vercel.app/)                        | Live PostGIS corridor map, urgency queue, anonymized KPIs, `ID \| EN` i18n                              |
| **Live Rescue Map**             | [panganrescue.vercel.app/rescue](https://panganrescue.vercel.app/rescue)           | MapLibre GeoJSON clustering, OSRM road ETA polylines, opt-in Realtime urgent alerts (`<= 2h`)           |
| **Public Impact Ledger**        | [panganrescue.vercel.app/impact](https://panganrescue.vercel.app/impact)           | Zero-PII rescued weight (`kg`), portions, category-weighted `CO2e` charts, anonymized delivery ledger   |
| **Concurrency & Health Probe**  | [panganrescue.vercel.app/engineering](https://panganrescue.vercel.app/engineering) | Live `SELECT ... FOR UPDATE` race test (`200 OK` vs `409 Conflict`) and PostGIS latency telemetry       |
| **Demo Sign-In**                | [panganrescue.vercel.app/login](https://panganrescue.vercel.app/login)             | Quick role switcher pre-filling **Donor**, **Recipient**, **Courier**, and **Admin** demo accounts      |
| **Interactive Field Sandbox**   | [panganrescue.vercel.app/demo](https://panganrescue.vercel.app/demo)               | Synthetic sandbox for AI Photo-to-Listing fallback, QR handover modal, POD geofence, and ESG PDF export |

---

## Screenshots

### Landing & Live Corridor Dispatch (`1440x900`)

![PanganRescue Landing Page](docs/screenshots/landing-desktop.png)

### Live PostGIS Rescue Map & Mobile PWA (`390x844`)

|        Desktop Split-Screen (`60%` Clustered MapLibre / `40%` Feed)         |                               Mobile Field Dispatch (`390x844` PWA)                                |
| :-------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------: |
| ![PanganRescue Desktop Rescue Map](docs/screenshots/rescue-map-desktop.png) | <img src="docs/screenshots/rescue-mobile.png" alt="PanganRescue Mobile Rescue View" width="280" /> |

### Public Impact Ledger & Concurrency Simulator

|                            Public Impact Dashboard                             |                 Concurrency & PostGIS Telemetry (`/engineering`)                 |
| :----------------------------------------------------------------------------: | :------------------------------------------------------------------------------: |
| ![PanganRescue Public Impact Dashboard](docs/screenshots/impact-dashboard.png) | ![PanganRescue Engineering Telemetry](docs/screenshots/engineering-showcase.png) |

---

## Problem & Core System Design

Commercial kitchens, bakeries, restaurants, and supermarkets discard safe surplus food daily because manual coordination fails under short expiry windows, lacks geospatial courier matching, and offers no verified chain-of-custody or impact reporting.

PanganRescue models food rescue around strict shelf-life windows (`available` -> `urgent` -> hard-locked `expired`) enforced at the database layer:

- **Geospatial Matching & Map Clustering**: `find_nearby_surplus_listings` queries PostGIS `geography(Point, 4326)` GiST indexes (`ST_DWithin`) ordered by urgency (`<= 2h` first), rendered with MapLibre GL native GeoJSON clustering (`clusterRadius: 52`, `clusterMaxZoom: 14`) and a 3-tier tile style fallback (OpenFreeMap -> CARTO Vector -> CARTO Raster).
- **Atomic Claim Concurrency**: `claim_surplus_listing` (`SECURITY DEFINER`) locks the target listing with `SELECT ... FOR UPDATE`, verifies `status IN ('available', 'urgent') AND safe_until > now()`, and is backed by partial unique index `claims_one_active_per_listing_idx` so concurrent claims resolve deterministically (`200 OK` + `409 Conflict`).
- **Handover & Geofenced Proof of Delivery (POD)**: Couriers complete a 3-point food safety checklist and QR scan (`jsQR` + manual fallback), then upload POD photos verified server-side within `<= 250 m` using PostGIS `ST_Distance` (`confirm_claim_delivery`).
- **Optional AI Intake, Routing & ESG Reports**: `/api/ai/analyze-food` uses Gemini Vision with a deterministic local heuristic fallback; `/api/route-eta` caches OSRM driving geometry for 120 seconds and falls back to Haversine road-factor estimation (`1.3x`); donors export transaction-backed ESG PDF certificates via `jsPDF`.
- **Automated Demo Hygiene**: A 4-hour Vercel Cron (`0 */4 * * *`) calls `/api/cron/reseed-demo` (guarded by SHA-256 + `crypto.timingSafeEqual` on `CRON_SECRET`) to execute `reseed_demo_corridor_listings()` via `service_role`.

---

## System Architecture

```mermaid
flowchart TB
  subgraph Client["Next.js 15 + React 19 PWA"]
    UI["Landing, /rescue, /impact, /engineering, /demo, /dashboard"]
    Map["MapLibre GL (GeoJSON Clustering + OSRM Polylines)"]
    Alerts["Supabase Realtime Urgent Alerts + wa.me Links"]
    Scanner["WebRTC / jsQR Scanner + GPS POD Capture"]
    PDF["Client-Side jsPDF ESG Certificate Generator"]
  end

  subgraph Edge["Next.js 15 App Router & Security Layer"]
    Headers["Strict CSP (no unsafe-eval) + HSTS + X-Frame-Options: DENY"]
    Guards["Separate Page Guards (redirect) vs API Guards (JSON 401/403)"]
    Validation["Jitless Zod v4 (src/lib/zod.ts) + Sliding-Window Rate Limiter"]
    Logger["PII-Redacted Structured JSON Logger"]
    APIs["Route Handlers (/api/listings, /claims, /ai, /route-eta, /health, /admin/audit-logs)"]
    Cron["Vercel Cron 4h (/api/cron/reseed-demo)"]
    Sim["/api/engineering/simulate-concurrency (FOR UPDATE Probe)"]
  end

  subgraph External["External APIs (Graceful Fallbacks)"]
    Gemini["Gemini Vision AI -> Local Heuristic Fallback"]
    OSRM["OSRM Driving ETA (120s Cache) -> Haversine Fallback"]
    Geo["Photon / Nominatim Geocoding"]
  end

  subgraph Data["Supabase PostgreSQL + PostGIS + Storage (Migrations 001-008)"]
    PostGIS["PostGIS GiST Geography (ST_DWithin + <= 250m POD Geofence)"]
    RPCs["SECURITY DEFINER FOR UPDATE RPCs"]
    Audit["Append-Only audit_logs (FORCE RLS Admin-Only + Triggers)"]
    Storage["Supabase Storage listing-images (Magic-Byte <= 5MB + UUID Paths)"]
  end

  Client -->|HTTPS| Headers --> Guards --> Validation --> APIs
  Validation --> Sim
  APIs --> Logger
  APIs --> Gemini
  APIs --> OSRM
  APIs --> Geo
  APIs --> PostGIS
  APIs --> RPCs
  APIs --> Audit
  APIs --> Storage
  Sim -->|Isolated Scratch Table| RPCs
  Cron -->|TimingSafeEqual Bearer| PostGIS
  RPCs -->|Triggers| Audit
  PostGIS -->|postgres_changes| Alerts
```

---

## Architecture Decisions & Trade-offs

| Decision                                                   | Rationale                                                                                                                                                | Trade-off                                                                                                                                                                        |
| :--------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Database-enforced FSM & `SELECT ... FOR UPDATE` RPCs**   | Prevents race conditions (double claims) and expired-food pickups even if multiple requests hit serverless instances concurrently.                       | Business transition rules live partly in PL/pgSQL migrations (`001`–`008`), requiring careful migration versioning alongside TypeScript domain code.                             |
| **Strict CSP without `'unsafe-eval'` + Jitless Zod v4**    | Eliminates eval-based script execution vectors while keeping Zod v4 runtime validation functional via `z.config({ jitless: true })` in `src/lib/zod.ts`. | Every schema module must import `z` from `@/lib/zod` instead of directly from `zod`, and jitless parsing is slightly slower than JIT compilation (negligible for HTTP payloads). |
| **Next.js App Router monolith over separate API server**   | Keeps UI, SSR, auth cookie middleware, and API handlers in one TypeScript repo with zero cross-origin CORS overhead on Vercel.                           | Serverless function cold starts and in-memory caches (rate-limit windows, OSRM 120s cache) do not share state across concurrent Vercel lambda instances.                         |
| **Deterministic fallbacks for Supabase, Gemini, and OSRM** | Keeps `/`, `/rescue`, `/impact`, `/demo`, and CI Playwright suites functional without external API keys or live third-party uptime.                      | Heuristic food estimates and Haversine ETAs are approximations compared to live vision inference and road-graph routing.                                                         |
| **Append-only `audit_logs` via PostgreSQL triggers**       | Captures listing, claim, verification, and reseed events automatically with zero PII even when invoked through RPCs.                                     | Adds minor write latency on transactional mutations and requires `FORCE ROW LEVEL SECURITY` admin-only read policies to keep operational logs isolated.                          |

---

## Known Limitations

- **In-memory rate limiting & OSRM cache**: `src/lib/security/rate-limit.ts` and the 120-second OSRM ETA cache store state in process memory. Under high-concurrency multi-instance serverless scaling, they should be backed by a distributed store such as Upstash Redis.
- **Client-supplied GPS coordinates for POD**: PostGIS verifies that submitted POD coordinates fall within `<= 250 m` of the recipient's registered address, but browsers cannot cryptographically attest against spoofed device GPS.
- **Public OSRM & Photon endpoints**: The default routing and geocoding integrations query public community instances; production traffic at scale should self-host OSRM/Photon or use a commercial routing SLA.
- **No external malware scanning on uploads**: Uploaded images are checked for magic bytes (`JPEG`/`PNG`/`WebP`), MIME type, `5 MB` cap, and UUID path isolation, without an antivirus scanning pipeline.
- **Demo data auto-reset**: Demo corridor listings are periodically cleaned and reseeded every 4 hours by the scheduled cron job.

---

## Security & Quality Summary

| Area                         | Control / Verification                                                                                                                                                        | Result                                                                                    |
| :--------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------- |
| **Unit Tests**               | Expiry FSM, CO2e math, handover FSM, POD geofence, OSRM ETA, AI fallback, WhatsApp, ESG PDF `%PDF-`, cron guard, PII redaction, health                                        | **106 passing Vitest tests** (`17` files)                                                 |
| **E2E, CSP & Accessibility** | Critical flows, mobile/tablet overflow checks (`390x844`, `768x1024`), zero `securitypolicyviolation` events, `@axe-core/playwright` WCAG 2.1 AA                              | **27 passing Playwright tests** (`15` E2E + `12` WCAG, **0 critical/serious violations**) |
| **Row Level Security**       | `ENABLE` + `FORCE ROW LEVEL SECURITY` across `profiles`, `surplus_listings`, `claims`, `impact_events`, and `audit_logs`; no direct client mutations on `claims`/`audit_logs` | Verified in migrations `001`–`008`                                                        |
| **Auth & Cron Separation**   | Page guards redirect (`requirePageUser`); API guards return JSON `401`/`403` (`requireApiUser`); cron uses SHA-256 + `crypto.timingSafeEqual`                                 | Unit & E2E verified                                                                       |
| **PII-Redacted Logging**     | `src/lib/observability/logger.ts` strips tokens, JWTs, emails, phone numbers, and street addresses from structured logs                                                       | Unit verified                                                                             |
| **Dependency Audit**         | `npm audit --omit=dev`                                                                                                                                                        | **0 production vulnerabilities**                                                          |

---

## Tech Stack

| Layer                      | Technologies                                                                            |
| :------------------------- | :-------------------------------------------------------------------------------------- |
| **Framework & Language**   | Next.js 15 (App Router), React 19, TypeScript (`strict: true`)                          |
| **UI & Styling**           | Tailwind CSS, Radix UI primitives, Framer Motion, Lucide Icons                          |
| **Maps, Routing & Charts** | MapLibre GL JS, OSRM, Photon / Nominatim, Recharts                                      |
| **AI, QR & PDF**           | Google Gemini Vision API (heuristic fallback), `jsqr` + WebRTC, `qrcode.react`, `jspdf` |
| **Backend & Geospatial**   | Supabase (PostgreSQL + PostGIS + Auth + Realtime + Storage + `FORCE RLS` + SQL RPCs)    |
| **State & Validation**     | TanStack Query v5, React Hook Form, Zod v4 (`jitless: true`)                            |
| **Testing & CI**           | Vitest, Playwright, `@axe-core/playwright`, ESLint 9, Prettier, GitHub Actions, Vercel  |

---

## Local Setup & Migrations

### 1. Install dependencies & configure env

```bash
git clone https://github.com/aldxynnn/panganrescue.git
cd panganrescue
npm install
cp .env.example .env.local
```

> **Demo Fallback Mode:** Leaving `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` blank runs public routes (`/`, `/rescue`, `/impact`, `/engineering`, `/demo`, `/api/listings/nearby`, `/api/impact`, `/api/health`) on synthetic Jabodetabek/Bandung corridor data, while `/dashboard` redirects to `/login` and protected APIs return JSON `401`.

### 2. Apply Supabase SQL migrations (`001`–`008`)

Run migrations in order via Supabase CLI (`supabase db push`) or SQL Editor, then optionally load `supabase/seed.sql`:

1. [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql) — PostGIS, core tables, GiST & partial unique indexes, `claim_surplus_listing`
2. [`supabase/migrations/002_handover_and_storage.sql`](./supabase/migrations/002_handover_and_storage.sql) — `listing-images` bucket RLS, courier/pickup/delivery/cancel RPCs
3. [`supabase/migrations/003_geospatial_matching_and_impact.sql`](./supabase/migrations/003_geospatial_matching_and_impact.sql) — `find_nearby_surplus_listings`, `get_public_impact_summary`, Realtime publication
4. [`supabase/migrations/004_rls_hardening.sql`](./supabase/migrations/004_rls_hardening.sql) — Non-recursive RLS helpers, direct `claims` mutation lock, expiry trigger guard, PII isolation
5. [`supabase/migrations/005_auto_reseed_demo.sql`](./supabase/migrations/005_auto_reseed_demo.sql) — `service_role`-only `reseed_demo_corridor_listings()`
6. [`supabase/migrations/006_profile_signup_location.sql`](./supabase/migrations/006_profile_signup_location.sql) — Persists signup PostGIS coordinates in `handle_new_user()`
7. [`supabase/migrations/007_pod_geofence.sql`](./supabase/migrations/007_pod_geofence.sql) — POD geofence columns, storage RLS, server-authoritative `<= 250 m` `confirm_claim_delivery()`
8. [`supabase/migrations/008_audit_logs_and_showcase.sql`](./supabase/migrations/008_audit_logs_and_showcase.sql) — Append-only `audit_logs` (`FORCE RLS`), triggers, health telemetry & isolated concurrency probe RPCs
9. [`supabase/seed.sql`](./supabase/seed.sql) — Corridor seed dataset

### 3. Start local dev server

```bash
npm run dev
```

---

## Verification Commands

```bash
npm run lint                # ESLint 9 (--max-warnings=0)
npx tsc --noEmit            # Strict TypeScript check
npm run test                # 106 Vitest unit tests (17 files)
npm run format:check        # Prettier formatting check
npm run build               # Next.js 15 production build
npm run test:e2e            # 27 Playwright E2E, CSP & WCAG 2.1 AA tests
npm audit --omit=dev        # Production dependency audit
```

---

## Documentation & License

- Architecture: [`ARCHITECTURE.md`](./ARCHITECTURE.md)
- Security Policy: [`SECURITY.md`](./SECURITY.md)
- Changelog: [`CHANGELOG.md`](./CHANGELOG.md)
- Contributing: [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- License: [`LICENSE`](./LICENSE) (MIT)
