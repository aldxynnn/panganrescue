# PanganRescue

Real-time food surplus rescue and redistribution platform connecting commercial kitchens with social organizations, food banks, and volunteer couriers.

[![CI](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml/badge.svg)](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0F5132.svg)](./LICENSE)
![Next.js 15](https://img.shields.io/badge/Next.js-15-111827?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-0F5132?logo=typescript&logoColor=white)
![Supabase PostGIS](https://img.shields.io/badge/Supabase-PostGIS-0F5132?logo=supabase&logoColor=white)

**Live Demo:** [panganrescue.vercel.app](https://panganrescue.vercel.app/) · **Rescue Map:** [/rescue](https://panganrescue.vercel.app/rescue) · **1-Click 4-Role Demo Login:** [/login](https://panganrescue.vercel.app/login)

---

## Overview & Key Engineering Decisions

Commercial kitchens, bakeries, and restaurants discard edible surplus food daily while nearby orphanages and food banks operate within tight evening distribution windows. Coordinating rescue pickups quickly — without double-booking or letting expired food slip through — is primarily a concurrency and geospatial problem.

- **Atomic claim locking (`SELECT ... FOR UPDATE`):** Claiming a surplus listing runs inside a `SECURITY DEFINER` PostgreSQL RPC with row-level locking and a partial unique index (`claims_one_active_per_listing_idx`), guaranteeing two recipients cannot claim the same batch simultaneously.
- **PostGIS geospatial matching & delivery verification:** `find_nearby_surplus_listings` queries GiST-indexed `geography(Point, 4326)` columns (`ST_DWithin`), and `confirm_claim_delivery` enforces a server-side `<= 250 m` Proof of Delivery geofence via `ST_Distance`.
- **Database-enforced security (`FORCE ROW LEVEL SECURITY`):** Every public table enforces strict RLS policies per role, paired with strict `Content-Security-Policy` headers, Zod v4 validation (`jitless: true`), magic-byte image upload validation, and PII-redacted structured logging.

---

## Screenshots

### Landing & Live Rescue Map
![PanganRescue Landing Page](docs/screenshots/landing-desktop.png)

| Desktop Split-Screen Map & Feed | Mobile Field View (PWA) |
| :---: | :---: |
| ![PanganRescue Desktop Rescue Map](docs/screenshots/rescue-map-desktop.png) | <img src="docs/screenshots/rescue-mobile.png" alt="PanganRescue Mobile Rescue View" width="280" /> |

<details>
<summary>Additional screenshots (Impact Dashboard & Concurrency Simulator)</summary>

![PanganRescue Public Impact Dashboard](docs/screenshots/impact-dashboard.png)
![PanganRescue Concurrency Simulator](docs/screenshots/engineering-showcase.png)

</details>

---

## Core Features

- **Time-bounded surplus listings:** Donors post available food with automatic expiry states (`available → urgent → locked expired`).
- **Clustered live rescue map:** MapLibre GL vector map with native GeoJSON clustering, multi-tier tile fallback, and OSRM driving ETA (with Haversine fallback).
- **Race-safe claiming & handover:** Atomic claiming, courier assignment, pickup confirmation, and geofenced Proof of Delivery photo uploads.
- **4-role dashboards & instant demo:** Role-isolated views for **Donor**, **Recipient**, **Courier**, and **Admin**, with a built-in 1-click demo login panel at `/login` and `ID | EN` localization.
- **Realtime urgent alerts:** Opt-in Supabase Realtime notifications when urgent surplus (`<= 2h`) appears within radius.

---

## System Architecture

```mermaid
flowchart TB
  subgraph Client["Next.js 15 App Router + PWA"]
    UI["Landing, /rescue, /dashboard, /login"]
    Map["MapLibre GL Map + GeoJSON Clustering"]
    Alerts["Supabase Realtime Urgent Alerts"]
  end

  subgraph Edge["API Route Handlers & Security Layer"]
    Headers["Strict CSP · HSTS · Auth Guards · Zod Validation · Rate Limiter"]
    APIs["/api/listings, /claims, /route-eta, /ai, /health, /admin/audit-logs"]
  end

  subgraph Data["Supabase PostgreSQL + PostGIS + Storage (Migrations 001–008)"]
    PostGIS["PostGIS GiST Geography (ST_DWithin + <= 250m POD Geofence)"]
    RPCs["SECURITY DEFINER FOR UPDATE RPCs"]
    Audit["Append-Only audit_logs (FORCE RLS Admin-Only)"]
    Storage["Supabase Storage (Magic-Byte <= 5MB + UUID Paths)"]
  end

  Client -->|HTTPS| Headers --> APIs
  APIs -->|RLS + RPCs| PostGIS
  APIs -->|Atomic Transactions| RPCs
  APIs -->|Admin Read| Audit
  APIs -->|Scoped Upload| Storage
  PostGIS -->|postgres_changes| Alerts
```

Full architectural design, migration breakdown, and security controls are in [ARCHITECTURE.md](ARCHITECTURE.md) and [SECURITY.md](SECURITY.md).

---

## Repository Structure

```text
panganrescue/
├── .github/workflows/ci.yml    # Lint, typecheck, Vitest, Next.js build & Playwright E2E/WCAG
├── src/
│   ├── app/                    # Next.js 15 App Router pages & /api/* route handlers
│   ├── components/             # MapLibre map, dashboards, auth, handover & UI primitives
│   ├── hooks/                  # Client state, Realtime alerts & geolocation hooks
│   └── lib/                    # Supabase clients, Zod schemas, rate limiter, logger, OSRM/AI fallbacks
├── supabase/
│   ├── migrations/             # Sequential SQL migrations (001–008: PostGIS, RLS, RPCs, audit logs)
│   └── seed.sql                # Jabodetabek & Bandung corridor demo seed
├── tests/                      # Vitest unit/domain tests & Playwright E2E/WCAG suites
├── docs/screenshots/           # Desktop & mobile screenshots
├── ARCHITECTURE.md             # System architecture & migration index
├── SECURITY.md                 # Security controls & disclosure policy
└── CHANGELOG.md                # Release history
```

---

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript (`strict: true`), Tailwind CSS, Radix UI, TanStack Query v5, MapLibre GL JS
- **Backend & Geospatial:** Supabase (PostgreSQL, PostGIS, Auth, Realtime, Storage, `FORCE RLS`, SQL RPCs), Zod v4
- **Testing & CI:** Vitest, Playwright (`@axe-core/playwright`), ESLint 9, Prettier, GitHub Actions, Vercel

---

## Local Setup & Migrations

```bash
git clone https://github.com/aldxynnn/panganrescue.git
cd panganrescue
npm install
cp .env.example .env.local
```

Apply SQL migrations in `supabase/migrations/` (`001`–`008`) in order via Supabase CLI (`supabase db push`) or the SQL Editor, followed by `supabase/seed.sql`.

> **Demo Fallback Mode:** If `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are omitted, public routes run in deterministic Jakarta/Tangerang/Bandung demo mode.

```bash
npm run dev
```

---

## Verification & Testing

```bash
npm run lint                # ESLint (--max-warnings=0)
npx tsc --noEmit            # Strict TypeScript check
npm run test                # Vitest unit & domain test suite
npm run format:check        # Prettier formatting check
npm run build               # Next.js production build
npm run test:e2e            # Playwright E2E, CSP & WCAG 2.1 AA tests
```

---

## Additional / Experimental Features

- **Interactive concurrency demo ([/engineering](https://panganrescue.vercel.app/engineering)):** Live sandbox demonstrating the `SELECT ... FOR UPDATE` race-condition probe (`200 OK` vs `409 Conflict`) and PostGIS latency telemetry.
- **Public impact ledger ([/impact](https://panganrescue.vercel.app/impact)):** Aggregated rescued weight, portions, and estimated `CO2e` charts with zero PII.
- **ESG PDF certificates:** Client-side `jsPDF` export summarizing completed food rescues.
- **AI photo-to-listing helper:** Optional Gemini Vision endpoint (`/api/ai/analyze-food`) with deterministic local heuristic fallback.
- **WebRTC / jsQR handover & field sandbox ([/demo](https://panganrescue.vercel.app/demo)):** Camera QR scanner modal and interactive demo utilities.

## License

MIT — see [LICENSE](LICENSE).
