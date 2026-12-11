# PanganRescue

Rescuing surplus restaurant food before it's wasted.

[![CI](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml/badge.svg)](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0F5132.svg)](./LICENSE)
![Next.js 15](https://img.shields.io/badge/Next.js-15-111827?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-0F5132?logo=typescript&logoColor=white)
![Supabase PostGIS](https://img.shields.io/badge/Supabase-PostGIS-0F5132?logo=supabase&logoColor=white)

**Links:** [Live Demo](https://panganrescue.vercel.app/) · [Live Rescue Map](https://panganrescue.vercel.app/rescue) · [1-Click 4-Role Demo Login](https://panganrescue.vercel.app/login) · [Releases](https://github.com/aldxynnn/panganrescue/releases)

---

**What:** A platform where restaurants post surplus food, social organizations claim it, and volunteer couriers deliver it.

**Why:** A lot of edible food from restaurants is thrown away, while orphanages and food banks nearby need it. The hard part is coordinating quickly before the food expires.

**Key decisions**
- **Row locking (`SELECT ... FOR UPDATE`) when claiming food** — so two recipients can never claim the same donation at the same moment.
- **PostGIS** — to find nearby food and to confirm delivery only when the courier is within 250 m of the destination.
- **Row Level Security in Supabase** — access rules live in the database (`FORCE ROW LEVEL SECURITY`), so a bug in the frontend can't leak another user's data.

**What I learned**
- How race conditions actually happen and how to test for them.
- Putting security rules in the database instead of only in the app.
- Cutting scope: the core flow (post → claim → deliver) matters most.

**How I built this:** AI-assisted development. I owned the product flow, data model, and security rules, and I reviewed and tested everything shipped.

---

## Screenshots

### Landing & Live Rescue Map
![PanganRescue Landing Page](docs/screenshots/landing-desktop.png)

| Desktop Split-Screen Map & Feed | Mobile Field View |
| :---: | :---: |
| ![PanganRescue Desktop Rescue Map](docs/screenshots/rescue-map-desktop.png) | <img src="docs/screenshots/rescue-mobile.png" alt="PanganRescue Mobile Rescue View" width="280" /> |

<details>
<summary>More screenshots (Impact dashboard & concurrency demo)</summary>

![PanganRescue Public Impact Dashboard](docs/screenshots/impact-dashboard.png)
![PanganRescue Concurrency Demo](docs/screenshots/engineering-showcase.png)

</details>

---

## Core Features

- **Post surplus food:** Donors list available food with safe pickup windows (`available` → `urgent` → locked `expired`).
- **Live map of nearby food:** PostGIS radius queries (`ST_DWithin`) rendered on MapLibre GL with marker clustering and OSRM driving ETA (with Haversine fallback).
- **Claim with conflict protection:** Atomic `claim_surplus_listing` SQL RPC using `SELECT ... FOR UPDATE` and a partial unique index to prevent double claims.
- **Courier pickup & delivery check:** Couriers confirm pickup and submit Proof of Delivery verified server-side within `<= 250 m` via PostGIS `ST_Distance`.
- **Role-based dashboards:** Separate workflows for **Donor**, **Recipient**, **Courier**, and **Admin**, plus a 1-click demo login panel at `/login`.
- **Indonesian & English UI:** Built-in `ID | EN` language switcher and mobile-friendly PWA layout.

---

## Architecture

```mermaid
flowchart TB
  subgraph Client["Next.js 15 App Router + PWA"]
    UI["Landing, /rescue, /dashboard, /login"]
    Map["MapLibre GL Map + Clustering"]
    Alerts["Supabase Realtime Urgent Alerts"]
  end

  subgraph Server["API Route Handlers & Security"]
    Guards["Strict CSP, Auth Guards, Zod Validation, Rate Limiter"]
    APIs["/api/listings, /claims, /route-eta, /health"]
  end

  subgraph Data["Supabase PostgreSQL + PostGIS + Storage"]
    PostGIS["PostGIS Geography (ST_DWithin + <= 250m POD Geofence)"]
    RPCs["FOR UPDATE SQL RPCs (Atomic Claims & Handover)"]
    Storage["Supabase Storage (MIME/magic-byte & size checks)"]
  end

  Client -->|HTTPS| Guards --> APIs
  APIs -->|RLS + RPCs| PostGIS
  APIs -->|Atomic Transactions| RPCs
  APIs -->|Scoped Upload| Storage
  PostGIS -->|postgres_changes| Alerts
```

Full architecture, security controls, and migration notes are in [ARCHITECTURE.md](ARCHITECTURE.md) and [SECURITY.md](SECURITY.md).

---

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS, Radix UI, TanStack Query, MapLibre GL
- **Backend & Data:** Supabase (PostgreSQL, PostGIS, Auth, Realtime, Storage, Row Level Security), Zod
- **Testing & CI:** Vitest, Playwright (`@axe-core/playwright`), ESLint, Prettier, GitHub Actions, Vercel

---

## Getting Started

```bash
git clone https://github.com/aldxynnn/panganrescue.git
cd panganrescue
npm install
cp .env.example .env.local
```

Apply SQL migrations in `supabase/migrations/` (`001`–`008`) in order via Supabase CLI (`supabase db push`) or the SQL Editor, then optionally load `supabase/seed.sql`.

> **Demo mode without Supabase:** If `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are left blank, public routes run with deterministic demo data.

```bash
npm run dev
```

---

## Testing

```bash
npm run lint
npx tsc --noEmit
npm run test          # Vitest unit tests
npm run build
npm run test:e2e      # Playwright E2E, CSP & accessibility tests
```

---

## Extras / Experimental

- **Interactive concurrency demo ([/engineering](https://panganrescue.vercel.app/engineering)):** An interactive demo of the `SELECT ... FOR UPDATE` claim race condition (`200 OK` vs `409 Conflict`) for reviewers.
- **Public impact ledger ([/impact](https://panganrescue.vercel.app/impact)):** Aggregated rescued weight, portions, and estimated `CO2e` savings without PII.
- **ESG PDF certificates:** Client-side PDF export (`jsPDF`) summarizing completed food rescues.
- **AI photo-to-listing assistant:** Optional Gemini Vision helper to pre-fill listing fields from a food photo, with local heuristic fallback.
- **WebRTC / jsQR handover & field sandbox ([/demo](https://panganrescue.vercel.app/demo)):** Camera QR scanner modal and interactive sandbox for testing handover and PDF export.

---

## Related Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — Architecture, migrations, and security design.
- [SECURITY.md](SECURITY.md) — Security policy and controls.
- [CHANGELOG.md](CHANGELOG.md) — Release history.

## License

MIT — see [LICENSE](LICENSE).
