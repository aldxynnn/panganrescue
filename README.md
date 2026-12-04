# PanganRescue

**Real-time civic-tech food surplus rescue and redistribution platform** connecting verified commercial kitchens with street-outreach volunteer teams, orphanages, food banks, and volunteer couriers across Indonesia.

[![CI](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml/badge.svg)](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml)
![Next.js 15](https://img.shields.io/badge/Next.js-15-111827?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-0F5132?logo=typescript&logoColor=white)
![Supabase PostGIS](https://img.shields.io/badge/Supabase-PostGIS-0F5132?logo=supabase&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-0F5132.svg)

**Live Demo:** [https://panganrescue.vercel.app](https://panganrescue.vercel.app)

---

## Product Screenshots

### Landing & Corridor Dispatch Preview (Desktop)

![PanganRescue Landing Page](docs/screenshots/landing-desktop.png)

### Live PostGIS Split-Screen Rescue Map & Mobile View

|           Desktop Split-Screen (`60%` MapLibre / `40%` Live Feed)           |                           Mobile Field Dispatch (`390x844` PWA Viewport)                           |
| :-------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------: |
| ![PanganRescue Desktop Rescue Map](docs/screenshots/rescue-map-desktop.png) | <img src="docs/screenshots/rescue-mobile.png" alt="PanganRescue Mobile Rescue View" width="280" /> |

### Zero-PII Public Impact Ledger (Desktop)

![PanganRescue Public Impact Dashboard](docs/screenshots/impact-dashboard.png)

---

## Problem Statement

Commercial hospitality kitchens, bakeries, and supermarkets discard safe, edible food daily because conventional donation channels lack **real-time expiry enforcement**, **geospatial courier matching**, and **chain-of-custody food safety verification**. Meanwhile, street-outreach volunteers, community food banks, and orphanages operate on thin margins and tight evening distribution windows across dense metro corridors such as Jakarta, Tangerang, and Bandung.

**PanganRescue** closes that gap within strict food-safety time windows (`available` -> `urgent` -> hard-locked `expired`) using PostgreSQL concurrency locks, PostGIS radius queries, and QR-verified courier handovers.

---

## Key Engineering Highlights

1. **Atomic `FOR UPDATE` Claiming (`claim_surplus_listing`)**
   - Claims run inside a PostgreSQL `SECURITY DEFINER` transaction that locks the target `surplus_listings` row (`FOR UPDATE`), verifies `safe_until > now()`, prevents donor self-claims, and enforces a partial unique index (`claims_one_active_per_listing_idx`) so concurrent recipients can never double-claim the same surplus batch.
2. **Server-Enforced Expiry State Machine**
   - Remaining safe consumption time is evaluated both on the server and in live `JetBrains Mono` (`tabular-nums`) countdown badges:
     - `> 2 hours` remaining: `available` (`> 4h` green, `2h–4h` amber urgent tier)
     - `<= 2 hours` remaining: `urgent` (auto-prioritized at the top of geospatial feeds)
     - `<= 0` remaining: `expired` (hard-locked at the DB trigger and RPC layer; cannot be claimed, picked up, or revived)
3. **Magic-Byte Upload Validation & Trusted Storage URLs**
   - `/api/uploads/listing-image` enforces a `5 MB` cap, MIME allowlist (`image/jpeg`, `image/png`, `image/webp`), file header magic-byte inspection (`verifyImageMagicBytes`), UUID-scoped storage paths, and Zod `isTrustedStorageUrl` checks to prevent `Content-Type` spoofing and arbitrary external URL injection.
4. **PostGIS `ST_DWithin` Geospatial Matching**
   - `find_nearby_surplus_listings` uses a `geography(Point, 4326)` GiST index with `ST_DWithin` and `ST_Distance` to match active surplus within a configurable `3–25 km` radius, ranking urgent rescue windows first and distance second, paired with an interactive MapLibre GL vector/raster map and Supabase Realtime invalidation.
5. **Zero-PII Public Impact RPC (`get_public_impact_summary`)**
   - Public `/` and `/impact` telemetry aggregates rescued weight (`kg`), delivered portions, and category-weighted `CO2e` savings while stripping personal email, phone numbers, exact street addresses, and individual names at the database boundary.
6. **Installable Mobile-First PWA**
   - Ships with `public/manifest.webmanifest`, service worker offline fallback (`/offline`), `44px+` thumb-friendly touch targets, and a mobile Map/List toggle + slide-up detail sheet for field couriers and street-outreach coordinators.

---

## Architecture Diagram

```mermaid
flowchart LR
  User["Donor / Recipient / Courier Browser (PWA)"] -->|HTTPS + Zod Forms| NextApp["Next.js 15 App Router"]
  NextApp -->|Page Guards: redirect| SSR["Server Components"]
  NextApp -->|API Guards: JSON 401/403| API["Route Handlers (/api/*)"]
  API -->|Zod + Magic Bytes| Svc["Service & Domain Layer"]
  Svc -->|RLS + RPCs| SupaDB["Supabase PostgreSQL + PostGIS"]
  Svc -->|Signed Upload| SupaStorage["Supabase Storage (listing-images)"]
  SupaDB -->|postgres_changes| Realtime["Supabase Realtime -> TanStack Query"]
  API -.->|No Supabase Env| Demo["Deterministic Corridor Demo Fallback"]
```

---

## Tech Stack

| Layer                    | Technologies                                                                   |
| :----------------------- | :----------------------------------------------------------------------------- |
| **Framework & Language** | Next.js 15 (App Router), React 19, TypeScript (`strict: true`)                 |
| **Styling & UI**         | Tailwind CSS, Radix UI primitives (shadcn/ui), Framer Motion, Lucide Icons     |
| **Maps & Visualization** | MapLibre GL JS (OpenFreeMap / CARTO Positron), Recharts                        |
| **Backend & Geospatial** | Supabase (PostgreSQL + PostGIS + Auth + Realtime + Storage)                    |
| **State & Validation**   | TanStack Query v5, React Hook Form, Zod                                        |
| **Testing & Quality**    | Vitest, Playwright, `@axe-core/playwright`, ESLint 9, Prettier, GitHub Actions |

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

> **Demo Fallback Mode:** If `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are left blank or set to placeholders, public routes (`/`, `/rescue`, `/impact`, `/api/listings/nearby`, `/api/impact`) automatically run in deterministic Jakarta/Tangerang/Bandung demo mode, while `/dashboard` redirects to `/login` and protected `/api/*` endpoints return JSON `401`.

### 3. Apply Supabase SQL migrations (in order)

Run the four migrations in the Supabase SQL Editor or via Supabase CLI (`supabase db push` / `supabase db reset`), followed by the seed dataset:

1. [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql) — PostGIS extension, core tables, GiST & concurrency indexes, initial RLS, `claim_surplus_listing`
2. [`supabase/migrations/002_handover_and_storage.sql`](./supabase/migrations/002_handover_and_storage.sql) — `listing-images` storage bucket policies, `assign_courier_to_claim`, `confirm_claim_pickup`, `confirm_claim_delivery`, `cancel_claim`
3. [`supabase/migrations/003_geospatial_matching_and_impact.sql`](./supabase/migrations/003_geospatial_matching_and_impact.sql) — `find_nearby_surplus_listings`, `get_public_impact_summary`, Supabase Realtime publication
4. [`supabase/migrations/004_rls_hardening.sql`](./supabase/migrations/004_rls_hardening.sql) — Non-recursive RLS helpers, direct `claims` mutation lock, listing expiry trigger guard, scoped counterparty `profiles` PII isolation, zero-PII impact hardening
5. [`supabase/seed.sql`](./supabase/seed.sql) — Realistic Indonesian corridor demo dataset

### 4. Start the development server

```bash
npm run dev
```

---

## Testing

PanganRescue enforces unit tests (domain logic, Zod schemas, auth guards, storage validation) and end-to-end browser + WCAG 2.1 AA accessibility tests:

```bash
# Unit & domain logic suite (Vitest)
npm run test

# Production build (required before Playwright E2E)
npm run build

# End-to-end critical flows + axe-core WCAG AA checks (Playwright)
npm run test:e2e
```

Full quality gate (must all exit with code `0`):

```bash
npm run lint
npx tsc --noEmit
npm run test
npm run format:check
npm run build
npm run test:e2e
```

---

## Vercel Deployment Guide

1. Push this repository to GitHub and import it in **Vercel** (Node.js `22.x`).
2. Add environment variables in Vercel Project Settings:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_APP_URL` (e.g., `https://panganrescue.vercel.app`)
3. In **Supabase Auth -> URL Configuration**, add your production domain and `/login` / `/dashboard` callback URLs.
4. Security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`) are pre-configured in [`next.config.ts`](./next.config.ts).

---

## Documentation & Governance

- Design System & UI/UX Contract: [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md)
- Architecture & Engineering Standards: [`ARCHITECTURE.md`](./ARCHITECTURE.md)
- Contribution Guidelines: [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- Security Policy & Disclosure: [`SECURITY.md`](./SECURITY.md)
- License: [`LICENSE`](./LICENSE) (MIT)
