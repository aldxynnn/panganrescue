# PanganRescue — Real-Time Food Surplus Rescue PWA

**PanganRescue helps hotels, bakeries, and supermarkets pass safe surplus food to nearby food banks, orphanages, and street-outreach volunteers before it expires.**

Donors post surplus batches with strict shelf-life deadlines, recipients claim portions under database row locks so two teams never claim the same batch, and volunteer couriers verify handover with QR codes, a 3-point safety checklist, and geofenced Proof of Delivery.

[![CI](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml/badge.svg)](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml)
[![Release v2.0.0](https://img.shields.io/badge/Release-v2.0.0-0F5132)](https://github.com/aldxynnn/panganrescue/releases/tag/v2.0.0)
[![License: MIT](https://img.shields.io/badge/License-MIT-0F5132.svg)](./LICENSE)

**Stack:** Next.js 15 (App Router, React 19, TypeScript) · Supabase (PostgreSQL + PostGIS, `FORCE RLS`, Realtime, Storage) · MapLibre GL JS · Zod v4 · Playwright & Vitest

---

## Try it in 1 minute

| What                     | Link                                                        | Login / Notes                                                                                                    |
| :----------------------- | :---------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| **Live app & map**       | [panganrescue.vercel.app](https://panganrescue.vercel.app/) | Click a **Demo account** button on [/login](https://panganrescue.vercel.app/login) (password: `PanganDemo2026!`) |
| **Live rescue map**      | [/rescue](https://panganrescue.vercel.app/rescue)           | PostGIS `ST_DWithin` radius search, MapLibre clustering, OSRM route ETA                                          |
| **Public impact ledger** | [/impact](https://panganrescue.vercel.app/impact)           | Zero-PII weight (`kg`), portions, and category `CO2e` metrics                                                    |
| **Concurrency probe**    | [/engineering](https://panganrescue.vercel.app/engineering) | Fires 2 overlapping requests against `SELECT ... FOR UPDATE` (`200` + `409`)                                     |
| **Field sandbox**        | [/demo](https://panganrescue.vercel.app/demo)               | Try AI photo intake, QR modal, `<= 250 m` POD geofence, and ESG PDF export without signing in                    |
| **Health probe**         | [/api/health](https://panganrescue.vercel.app/api/health)   | Live PostGIS query latency, active urgent count, and feature status                                              |

> [!NOTE]
> Demo accounts on `/login` (`kitchen@aryadutamenteng.example.id` Donor, `koordinator@nasimalamjakarta.example.id` Recipient, `rizky.courier@panganrescue.example.id` Courier, `ops.admin@panganrescue.example.id` Admin) share password `PanganDemo2026!`. A Vercel Schedule resets corridor listings every 4 hours.

**Suggested walkthrough:** open `/rescue` to filter urgent surplus on the clustered map → sign in on `/login` as **Donor** or **Recipient** → run the 2-request race simulator on `/engineering` → test QR handover, POD geofence, and ESG PDF export on `/demo`.

---

## Screenshots

|                      Landing & live corridor                       |                       Desktop rescue map (`/rescue`)                        |
| :----------------------------------------------------------------: | :-------------------------------------------------------------------------: |
| ![PanganRescue landing page](docs/screenshots/landing-desktop.png) | ![PanganRescue desktop rescue map](docs/screenshots/rescue-map-desktop.png) |

|                        Public impact ledger (`/impact`)                        |                    Concurrency & telemetry (`/engineering`)                     |                                            Mobile PWA (`/rescue`)                                            |
| :----------------------------------------------------------------------------: | :-----------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------: |
| ![PanganRescue public impact dashboard](docs/screenshots/impact-dashboard.png) | ![PanganRescue engineering showcase](docs/screenshots/engineering-showcase.png) | <img src="docs/screenshots/rescue-mobile.png" width="240" alt="PanganRescue mobile rescue map at 390x844" /> |

---

## What I built

- **Geospatial surplus feed & clustered map:** PostGIS `ST_DWithin` queries (`find_nearby_surplus_listings`) prioritize items with `<= 2h` left, paired with MapLibre GL GeoJSON clustering (`clusterRadius: 52`) and a 3-tier vector/raster tile fallback.
- **Atomic claims & expiry hard-locks:** `claim_surplus_listing` locks the target row with `SELECT ... FOR UPDATE` and a partial unique index (`claims_one_active_per_listing_idx`), while trigger `guard_surplus_listing_update()` prevents expired or closed batches from being revived.
- **Courier handover & geofenced POD:** Couriers verify a 3-point food safety checklist, scan QR codes (`jsQR` + manual fallback), follow OSRM road-ETA polylines, and submit Proof of Delivery verified server-side within `<= 250 m` via PostGIS `ST_Distance`.
- **AI intake, ESG PDFs & zero-PII audit trail:** Optional Gemini Vision photo-to-listing intake (with local heuristic fallback), client-side `jsPDF` ESG certificates, and append-only `audit_logs` under `FORCE ROW LEVEL SECURITY` (`admin`-only reads).

```mermaid
flowchart LR
    U["Web & Mobile PWA<br/>Next.js 15 + MapLibre GL"] -->|"HTTPS + Strict CSP"| API["App Router API<br/>Jitless Zod v4 + Rate Limits"]
    API -->|"FOR UPDATE RPCs + PostGIS"| DB[("Supabase PostgreSQL<br/>Migrations 001-008 + FORCE RLS")]
    API -->|"Fallback-safe"| EXT["Gemini Vision · OSRM · Photon"]
```

Full architecture diagrams, migration contracts (`001`–`008`), security controls, and trade-offs live in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Problems I ran into

- **Strict CSP vs. Zod v4 JIT compilation:** Turning off `'unsafe-eval'` in `Content-Security-Policy` caused Zod v4 to throw runtime `securitypolicyviolation` errors because its default compiler uses `new Function()`. Centralizing all schema imports through `src/lib/zod.ts` with `z.config({ jitless: true })` eliminated every CSP violation across all routes.
- **Double-claim races & expired-food edits:** Under concurrent clicks on an urgent batch, plain `UPDATE` queries let two recipients claim the same listing. Moving claim creation and courier/pickup/delivery transitions into `SELECT ... FOR UPDATE` `SECURITY DEFINER` RPCs backed by `claims_one_active_per_listing_idx` guarantees deterministic `200 OK` vs. `409 Conflict` outcomes.
- **SSR hydration skeleton lock & timezone drift:** When `/rescue` mounted in the browser while `/api/listings/nearby` was slow, TanStack Query briefly masked server-rendered listings behind a loading skeleton, and `Intl` formatters differed between UTC SSR and `Asia/Jakarta` clients. Hydrating `initialData` directly from SSR and pinning `timeZone: "Asia/Jakarta"` fixed both.

---

## Known limitations

- **In-memory rate limits & route cache:** Sliding-window rate-limit buckets (`src/lib/security/rate-limit.ts`) and the 120-second OSRM cache live in serverless instance memory; multi-region horizontal scaling needs Upstash Redis.
- **Device-supplied POD coordinates:** PostGIS checks that submitted POD coordinates fall within `<= 250 m` of the recipient's registered pin, but web browsers cannot cryptographically attest against spoofed device GPS.
- **Public OSRM & Photon endpoints:** Default routing and geocoding hit public community instances; production scale should point to self-hosted OSRM/Photon or a commercial routing SLA.
- **4-hour demo corridor reset:** A scheduled job (`vercel.json`) cleans junk test listings and refreshes canonical corridor listings every 4 hours.

---

## Tests & CI

GitHub Actions runs lint, strict TypeScript, unit tests, Prettier format check, production build, and Playwright E2E + WCAG 2.1 AA audits on every push: [`ci.yml`](.github/workflows/ci.yml).

| Suite                                   | Coverage                                                                                                                                                              |        Count         |
| :-------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------: |
| **Unit & API (Vitest)**                 | Expiry FSM, CO2e math, handover FSM, POD geofence, OSRM ETA, AI fallback, WhatsApp, ESG PDF `%PDF-`, cron guard, rate-limit eviction, PII redaction                   | **108** (`17` files) |
| **E2E, CSP & WCAG 2.1 AA (Playwright)** | Critical public/auth flows, zero horizontal overflow (`390x844`, `768x1024`), zero `securitypolicyviolation` events, `@axe-core/playwright` across 11 routes + modals |  **28** (`2` specs)  |

---

## Run locally

**Requirements:** Node.js `22+`.

```bash
git clone https://github.com/aldxynnn/panganrescue.git
cd panganrescue
npm ci
cp .env.example .env.local
```

Leave `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` empty to run public routes (`/`, `/rescue`, `/impact`, `/engineering`, `/demo`, `/api/health`) on deterministic demo data, or supply Supabase credentials and apply `supabase/migrations/001`–`008` + `supabase/seed.sql` for live mode.

```bash
npm run dev       # http://localhost:3000
npm run lint && npm run typecheck && npm run test && npm run format:check && npm run build && npm run test:e2e
```

---

Built by [Aldiyanto](https://github.com/aldxynnn) · [MIT License](./LICENSE) · [Architecture](docs/ARCHITECTURE.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)
