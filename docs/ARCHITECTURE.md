# PanganRescue — Architecture & Engineering Standards

This document defines the technical architecture, database migrations, security guardrails, observability conventions, and repository standards for **PanganRescue** (Web App + Installable Mobile-First PWA).

## 1. Product Model

PanganRescue is a real-time food surplus rescue and redistribution platform serving 4 roles:

1. **Donor (`donor`):** Hotels, bakeries, restaurants, caterers, and supermarkets posting time-sensitive food surplus (with optional Gemini Vision AI photo-to-listing intake and automated jsPDF ESG/CSR impact certificates).
2. **Recipient (`recipient`):** Orphanages, food banks, and **street-outreach volunteer communities** claiming food atomically for immediate distribution, with opt-in Realtime urgent surplus alerts and WhatsApp (`wa.me`) coordination.
3. **Courier (`courier`):** Volunteer riders picking up and delivering claimed food with OSRM driving ETA polylines, a 3-point Food Safety Checklist, WebRTC/jsQR modal handover scanning, and PostGIS geofenced Proof of Delivery (POD).
4. **Admin (`admin`):** Platform operations, organization verification, safety dispute review, and append-only `audit_logs` monitoring in `/dashboard/admin`.

## 2. Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript (`strict: true`, zero `any`)
- **UI & Motion:** Tailwind CSS, shadcn/ui (Radix UI), Framer Motion, Lucide Icons, zero-flicker cookie-synced `ID | EN` i18n
- **Map, Routing & Analytics:** MapLibre GL JS (3-tier style fallback + native GeoJSON clustering), OSRM driving ETA (`120s` cache + Haversine fallback), Photon/Nominatim geocoding, Recharts
- **AI, QR & Reporting:** Google Gemini Vision API (deterministic heuristic fallback), `jsqr` + WebRTC camera modal, `qrcode.react`, `jspdf` ESG/CSR PDF certificates
- **Backend & Geospatial:** Supabase (PostgreSQL + **PostGIS** `geography(Point, 4326)` GiST indexes + Supabase Auth + Realtime + Storage + `FORCE RLS` + SQL RPCs)
- **Client State & Validation:** TanStack Query v5, React Hook Form, Zod v4 configured with `jitless: true` (`src/lib/zod.ts`)
- **Quality & DevOps:** Vitest, Playwright with axe-core, ESLint 9, Prettier, GitHub Actions CI, Vercel + 4-hour Vercel Cron (`vercel.json`)

## 3. Repository Structure

```text
panganrescue/
├── .github/
│   ├── ISSUE_TEMPLATE/             # Structured bug report template
│   ├── PULL_REQUEST_TEMPLATE.md    # PR checklist aligned with CI gate
│   └── workflows/ci.yml            # Lint, typecheck, unit test, format, build, E2E + a11y
├── docs/
│   ├── ARCHITECTURE.md             # System architecture, migrations, and security model
│   └── screenshots/                # Desktop and mobile product screenshots
├── public/                         # PWA manifest, icons, service worker, static assets
├── supabase/
│   ├── migrations/                 # Run SQL migrations in filename order
│   └── seed.sql                    # Isolated test data with opt-in demo sign-in
├── src/
│   ├── app/                        # App Router pages (/, /rescue, /impact, /engineering, /demo, /dashboard, /privacy) & /api/* handlers
│   ├── components/
│   │   ├── ui/                     # shadcn/ui base primitives
│   │   └── features/               # Domain UI (map, countdown, qr-scanner, ai-vision, esg, engineering, admin-audit)
│   ├── lib/
│   │   ├── auth/                   # Page guards (redirect), API guards (JSON 401/403), constant-time cron guard
│   │   ├── cron/                   # Opt-in demo refresh (disabled by default)
│   │   ├── domain/                 # Pure business logic (expiry, CO2, matching, clustering, geofence POD, route ETA, AI fallback, health, concurrency simulator, ESG, WhatsApp)
│   │   ├── i18n/                   # Zero-flicker server/client ID | EN dictionaries & provider
│   │   ├── observability/          # PII-redacted structured JSON logger
│   │   ├── pdf/                    # jsPDF ESG/CSR certificate generator
│   │   ├── security/               # Sliding-window & composite rate limiter
│   │   ├── supabase/               # client.ts, server.ts, middleware.ts, admin.ts (service_role server-only)
│   │   ├── validators/             # Shared jitless Zod v4 schemas
│   │   └── zod.ts                  # Single entry point enforcing z.config({ jitless: true })
│   ├── services/                   # Data-access & mutation service layer
│   └── types/                      # Supabase & domain TypeScript types
├── tests/
│   ├── unit/                       # Vitest unit and API tests
│   ├── integration/                # Database assertions in rollback-only transactions
│   └── e2e/                        # Playwright critical flows, CSP, axe-core WCAG 2.1 AA, screenshot suite
├── CHANGELOG.md
├── SECURITY.md
├── vercel.json                     # 4-hour Vercel Schedules config for /api/cron/reseed-demo
└── README.md
```

## 4. Database migrations and data access

All database schema changes are versioned in `supabase/migrations/` and strictly adhere to PostgreSQL least-privilege patterns (explicit `search_path`, scalar `(select auth.uid())`, explicit `TO` clauses, and `FORCE ROW LEVEL SECURITY`):

| Migration                                                    | Purpose & Architectural Contracts                                                                                                                                                                                                                                                                                                                                                                                                     |
| :----------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `001_initial_schema.sql`                                     | Enables `postgis`; defines `profiles`, `surplus_listings`, `claims`, `impact_events`; GiST spatial indexes; partial unique index `claims_one_active_per_listing_idx`; `claim_surplus_listing()` with `SELECT ... FOR UPDATE`.                                                                                                                                                                                                         |
| `002_handover_and_storage.sql`                               | Configures `listing-images` bucket & storage RLS; adds atomic courier assignment, pickup confirmation (3-point safety checklist + QR code), delivery confirmation, and cancellation RPCs.                                                                                                                                                                                                                                             |
| `003_geospatial_matching_and_impact.sql`                     | Adds `find_nearby_surplus_listings()` (`ST_DWithin`, urgent-first ranking), zero-PII `get_public_impact_summary()`, and Realtime publication for `surplus_listings` and `claims`.                                                                                                                                                                                                                                                     |
| `004_rls_hardening.sql`                                      | Introduces non-recursive `private.current_user_role()` helper, revokes direct client mutations on `claims`, adds `private.guard_surplus_listing_update()` expiry lock trigger, and isolates counterparty `profiles` PII.                                                                                                                                                                                                              |
| `005_auto_reseed_demo.sql`                                   | Adds `reseed_demo_corridor_listings()` restricted exclusively to `service_role` to purge junk test records, expire stale rows, and keep `>= 6` corridor listings fresh via 4-hour Vercel Cron.                                                                                                                                                                                                                                        |
| `006_profile_signup_location.sql`                            | Upgrades `handle_new_user()` trigger to validate and store `geography(Point, 4326)` signup coordinates captured via the Register Map Pin Picker.                                                                                                                                                                                                                                                                                      |
| `007_pod_geofence.sql`                                       | Adds `pod_lat`, `pod_lng`, `pod_distance_m`, and `pod_geofence_verified` columns + range/pairing constraints to `claims`; scopes courier/recipient POD uploads to `<auth.uid()>` folder; upgrades `confirm_claim_delivery()` with server-authoritative PostGIS `<= 250 m` geofence check.                                                                                                                                             |
| `008_audit_logs_and_showcase.sql`                            | Creates append-only `public.audit_logs` with `FORCE ROW LEVEL SECURITY` (admin-only `SELECT`, zero client writes) and automatic zero-PII triggers (`listing.created`, `claim.*`, `profile.verified`, `system.demo_reseed`); adds public read-only `get_system_health_telemetry()` RPC; creates isolated `private.concurrency_simulation_slots` scratch table and `service_role`-only `FOR UPDATE` lock-probe RPCs for `/engineering`. |
| `009_split_portions.sql`                                     | Under the listing row lock, a partial claim reserves only its share of portions and weight. A new available listing receives the balance with the same location, image, notes, category, storage and expiry. A stale claim against the first ID fails. Each batch has a separate handover.                                                                                                                                            |
| `20261229094509_isolate_demo_activity_and_guard_postgis.sql` | Excludes the three fixed demo receipts from impact reporting and blocks direct PostgREST access to the PostGIS reference table in public. The hook leaves application queries intact.                                                                                                                                                                                                                                                 |
| `20261229095313_align_verified_delivery_counts.sql`          | Counts the same deliveries in the health check and the impact report.                                                                                                                                                                                                                                                                                                                                                                 |

## 5. Security, Concurrency & Reliability Guardrails (Non-Negotiable)

1. **Strict Row Level Security (`FORCE ROW LEVEL SECURITY`):** Every public table (`profiles`, `surplus_listings`, `claims`, `impact_events`, and `audit_logs`) enforces `ENABLE` + `FORCE ROW LEVEL SECURITY` with least-privilege policies per role. The `service_role` client (`src/lib/supabase/admin.ts`) is strictly confined to server-only maintenance/probe routes (`/api/cron/reseed-demo` and `/api/engineering/simulate-concurrency`) and is never used for standard user mutations.
2. **Separate Page vs. API Auth Guards:**
   - Server Components / Pages use `requirePageUser()` / `requirePageRole()` (may call `redirect()`).
   - API Route Handlers MUST use `requireApiUser()` / `requireApiRole()` returning JSON `401`/`403`—never throw `NEXT_REDIRECT` inside API routes.
   - Cron routes MUST verify `Authorization: Bearer <CRON_SECRET>` using `verifyCronAuthorization()` (`src/lib/auth/cron-guard.ts`) with SHA-256 hashing + `crypto.timingSafeEqual` (fail-closed `401` when unset or mismatched).
3. **Strict CSP & Jitless Zod v4 Validation:**
   - `next.config.ts` serves a strict `Content-Security-Policy` (`script-src 'self' 'unsafe-inline'` with zero `'unsafe-eval'` in production, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, explicit `connect-src` / `img-src` / `worker-src` allowlists) alongside `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Strict-Transport-Security`.
   - All Zod schemas import `z` from `src/lib/zod.ts`, which executes `z.config({ jitless: true })` so Zod v4 never invokes `new Function()` and produces zero `securitypolicyviolation` events under strict CSP.
4. **Sliding-Window Rate Limiting:**
   - `src/lib/security/rate-limit.ts` provides deterministic sliding-window (`checkRateLimit`) and multi-key (`checkCompositeRateLimit`, enforcing both `user.id` and client IP) rate limiting returning `429` with `Retry-After` and `X-RateLimit-*` headers across 8 routes: `/api/ai/analyze-food` (`10/min`), `/api/uploads/listing-image` (`20/min`), `/api/uploads/pod-photo` (`20/min`), `/api/engineering/simulate-concurrency` (`20/min`), `/api/geocode` (`40/min`), `/api/route-eta` (`60/min`), `/api/health` (`60/min`), and `/api/admin/audit-logs` (`60/min`).
5. **Atomic Claim Concurrency:** Claiming a surplus listing runs inside `claim_surplus_listing` (`SECURITY DEFINER`) checking `status IN ('available', 'urgent') AND safe_until > now()` with `SELECT ... FOR UPDATE` row locking plus partial unique index `claims_one_active_per_listing_idx`. The same semantics are interactively demonstrable on `/engineering` against isolated scratch slots without mutating production rows.
6. **Server-Enforced Expiry State Machine:**
   - `> 2h` remaining: `available` (`> 4h` ok green, `2h–4h` amber tier)
   - `<= 2h` remaining: `urgent` (auto-prioritized at top of geospatial feeds & Realtime alerts)
   - `<= 0` remaining: `expired` (hard-locked at DB trigger and RPC layers; cannot be claimed, picked up, or revived)
7. **Upload & Geofenced POD Hardening:** Listing and POD uploads enforce MIME allowlists (`image/jpeg`, `image/png`, `image/webp`), `5 MB` size cap, magic-byte file signature checks (`verifyImageMagicBytes`), UUID-scoped `<auth.uid()>` Storage folders, and `isTrustedStorageUrl` validation. POD coordinates are verified server-side within `<= 250 m` via PostGIS `ST_Distance`.
8. **PII-Redacted Structured JSON Logging:** Server routes emit single-line JSON logs via `src/lib/observability/logger.ts`, recursively redacting sensitive keys (`password`, `secret`, `token`, `authorization`, `email`, `phone`, `whatsapp`, `ip`, `pickup_address`) and scrubbing embedded Bearer tokens, JWTs, API keys, emails, and Indonesian/international phone numbers.

## 6. Code Quality & GitHub Hygiene

- **Zero `any`** in TypeScript; strict compiler options enabled.
- **No committed secrets or build artifacts** (`.env*`, `.next/`, `playwright-report/`, `test-results/`, `supabase/.temp/` excluded via `.gitignore`).
- **Conventional Commits:** `feat:`, `fix:`, `security:`, `refactor:`, `test:`, `docs:`, `chore:`.
- **Mandatory Release Gate:** Every phase and release MUST pass all 7 commands with exit code `0`:
  1. `npm run lint`
  2. `npx tsc --noEmit`
  3. `npm run test`
  4. `npm run format:check`
  5. `npm run build`
  6. `npm run test:e2e`
  7. `npm audit --omit=dev`
