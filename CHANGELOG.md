# Changelog

All notable changes to **PanganRescue** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.1.1] - 2026-12-29

### Fixed

- Bundled the Latin fonts for Plus Jakarta Sans and Newsreader with the app so builds no longer depend on Google Fonts. The files and their SIL Open Font Licenses are in [src/app/fonts](src/app/fonts).

## [3.1.0] - 2026-12-29

### Added

- Visitors can choose **Coba tanpa daftar** on the sign-in page or open [the simulation](https://panganrescue.vercel.app/coba) directly. They can publish, claim and deliver a sample donation, then review partner applications.
- The simulation keeps progress in memory across role changes. Resetting or reloading clears the tab's progress. No Supabase account or database access is required.
- Desktop and mobile browser tests cover the four roles, invalid portions, reset, language switching and network isolation.

## [3.0.0] - 2026-12-29

### Added

- Recipients can reserve part of a batch. Migration `009_split_portions.sql` keeps the original pickup details and deadline on the remaining offer and divides the weight between the two batches.
- A transaction test checks portion and weight totals, permissions, stale claims and independent handovers.

### Changed

- Updated the homepage, food gallery, map, sign-in flow, PWA icons and all four dashboards for desktop and mobile.
- Simplified public navigation and the privacy page in Indonesian and English. Developer resources live in the repository.
- Added left and right keyboard navigation to the homepage story. The three stages remain directly selectable on small screens.
- Added a portion preview and clearer feedback for slow connections and interrupted claims.

### Fixed

- Prevented offline claims from being sent automatically when a connection resumes.
- Kept the list and map controls inactive until the page is ready for input.

### Security

- Clear dashboard data when a user signs out or switches accounts across tabs.
- Require an explicit public demo password to enable login shortcuts. New seed accounts receive random passwords by default. Existing accounts need separate rotation.
- Disabled automatic reseeding by default, excluded seeded receipts from public impact totals and restricted direct Data API access to the PostGIS reference table.

### Upgrade

Apply [migration 009](supabase/migrations/009_split_portions.sql), the [production safeguards](supabase/migrations/20261229094509_isolate_demo_activity_and_guard_postgis.sql) and [delivery counts](supabase/migrations/20261229095313_align_verified_delivery_counts.sql) before deploying. Review the [demo configuration](README.md#connect-supabase) if you maintain an isolated sandbox.

## [2.0.0] - 2026-12-09

### Added

- **Self-Healing Demo Corridor Cron (Migration `005`):** Added `reseed_demo_corridor_listings()` (`service_role`-only SQL RPC), secured `GET`/`POST /api/cron/reseed-demo` route, and a 4-hour Vercel Cron schedule (`0 */4 * * *`) in `vercel.json` to clean junk test entries and maintain `>= 6` active Jabodetabek & Bandung listings.
- **Native MapLibre Marker Clustering & Geocoding Pin Picker (Migration `006`):** Added native GeoJSON clustering (`cluster: true`, `clusterMaxZoom: 14`, `clusterRadius: 52`) with urgency-aware cluster halos/counts, `/api/geocode` (Photon + Nominatim autocomplete/reverse geocoding), interactive Map Pin Picker on `/register`, and `handle_new_user()` trigger support for persisting `geography(Point, 4326)` on signup.
- **Password Recovery, Donor Actions & Compliance UI:** Added `/forgot-password`, `/reset-password`, `/auth/callback`, `/privacy`, donor listing detail/repost actions, and a unified `PublicFooter`.
- **Gemini Vision AI Photo-to-Listing Assistant:** Added `POST /api/ai/analyze-food` and donor upload UI analyzing food photos into structured listing drafts (title, category, portions, weight, storage tier, safe window, allergens) via Gemini Vision with deterministic local heuristic fallback when `GEMINI_API_KEY` is omitted or upstream fails.
- **Realtime Urgent Surplus Alerts & WhatsApp Coordination:** Added opt-in Supabase Realtime urgent surplus alerts (`<= 2h`) with Web Notification + toast fallback, Indonesian phone normalization (`08...` -> `628...`), 1-tap `wa.me` coordination links, and Google Maps directions.
- **OSRM Driving Route ETA & Map Polylines:** Added `GET /api/route-eta` with 120-second in-memory caching, OSRM road-geometry polylines rendered directly on MapLibre GL, and automatic Haversine road-factor (`1.3x`) fallback.
- **WebRTC / jsQR Scanner & PostGIS Geofenced POD (Migration `007`):** Added live camera QR scanner modal (`jsqr` + manual entry fallback), `POST /api/uploads/pod-photo`, POD coordinate columns and storage RLS policies, and server-authoritative PostGIS `<= 250 m` delivery geofence verification in `confirm_claim_delivery()`.
- **Automated ESG / CSR Impact Certificates (`jsPDF`):** Added client-side bilingual (`ID | EN`) PDF certificate generation for individual delivered donor listings and aggregate donor ESG portfolios.
- **Admin Operations Audit Console (Migration `008`):** Added append-only `public.audit_logs` table with automatic zero-PII triggers (`listing.created`, `claim.*`, `profile.verified`, `system.demo_reseed`), `GET /api/admin/audit-logs`, and filterable Operations Audit Console inside `/dashboard/admin`.
- **Interactive Engineering Showcase & Health Telemetry:** Added `/engineering`, `GET /api/health` (backed by `get_system_health_telemetry()`), and `POST /api/engineering/simulate-concurrency` proving `SELECT ... FOR UPDATE` race safety (`200 OK` vs `409 Conflict`, `0` double-claims) against isolated `private.concurrency_simulation_slots`.
- **Interactive Field Sandbox (`/demo`):** Added a public sandbox allowing evaluators to exercise AI photo heuristics, WebRTC/jsQR modal scanning, POD geofencing, and ESG PDF export without credentials.
- **Expanded Verification Coverage:** Expanded test suite to **106 Vitest unit tests** (`17` files) and **27 Playwright E2E, CSP, and `@axe-core/playwright` WCAG 2.1 AA tests** (`2` specs), plus updated high-DPI `1440x900` product screenshots including `engineering-showcase.png`.

### Changed

- **Zero-Flicker Bilingual i18n Synchronization:** Synchronized Indonesian (`id`) and English (`en`) locale selection via server-readable cookies so SSR and client hydration match with zero flash or language mismatch.
- **MapLibre Resilience & Radius Alignment:** Hardened 3-tier vector/raster basemap style fallback (OpenFreeMap Positron -> CARTO Positron Vector -> CARTO Positron Raster) with watchdog recovery and aligned default search radius (`10 km` default, `3/5/10/25 km` quick filters).
- **Developer Documentation Upgrade:** Overhauled `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `.env.example`, and added `CHANGELOG.md` to reflect all v2.0.0 architecture, migrations `001`–`008`, and verified quality metrics.

### Fixed

- **SSR Hydration & Fallback Stability:** Prevented skeleton-loading lockouts on `/rescue` by hydrating SSR `initialListings` immediately even during slow client refetches, and hardened live-to-demo fallback when zero active listings exist.
- **Zero Horizontal Overflow Across Breakpoints:** Resolved mobile (`390x844`) and tablet (`768x1024`) overflow edge cases across all public and auth routes.

### Security

- **Strict CSP & Jitless Zod v4:** Deployed strict `Content-Security-Policy` (no `'unsafe-eval'` in production, `frame-ancestors 'none'`, `object-src 'none'`, explicit `connect-src`/`img-src`/`worker-src` allowlists) paired with `z.config({ jitless: true })` in `src/lib/zod.ts` to guarantee zero `securitypolicyviolation` events.
- **`FORCE ROW LEVEL SECURITY` on `audit_logs`:** Locked `public.audit_logs` to admin-only `SELECT` with zero direct client `INSERT`/`UPDATE`/`DELETE` privileges and automatic metadata PII stripping inside `private.record_audit_log()`.
- **Sliding-Window Rate Limiting:** Added deterministic per-actor/IP sliding-window rate limiting (`checkRateLimit` / `checkCompositeRateLimit`) returning `429` + `Retry-After` across 8 API routes (`/api/ai/analyze-food`, `/api/uploads/listing-image`, `/api/uploads/pod-photo`, `/api/engineering/simulate-concurrency`, `/api/geocode`, `/api/route-eta`, `/api/health`, `/api/admin/audit-logs`).
- **Constant-Time `CRON_SECRET` Guard:** Enforced fail-closed SHA-256 + `crypto.timingSafeEqual` Bearer authorization on `/api/cron/reseed-demo`.
- **PII-Redacted Structured JSON Logging:** Added centralized server logger (`src/lib/observability/logger.ts`) redacting secrets, tokens, JWTs, emails, phone numbers, and street addresses before emission.
- **Zero Production Vulnerabilities:** Verified `npm audit --omit=dev` exits with `0` vulnerabilities.

## [1.0.0] - 2026-12-04

### Added

- Initial production release of **PanganRescue** built on Next.js 15, React 19, TypeScript strict mode, Tailwind CSS, MapLibre GL JS, Recharts, and Supabase PostgreSQL + PostGIS.
- Core 4-role platform (`donor`, `recipient`, `courier`, `admin`) with 1-click quick demo accounts on `/login`.
- Migrations `001`–`004`: PostGIS radius matching (`find_nearby_surplus_listings`), atomic `SELECT ... FOR UPDATE` claiming (`claim_surplus_listing`), QR handover + 3-point Food Safety Checklist RPCs, magic-byte image upload validation, zero-PII public impact summary (`get_public_impact_summary`), and hardened `FORCE ROW LEVEL SECURITY`.
- Bilingual `ID | EN` interface, custom brandmark, installable mobile-first PWA (`/offline`, `manifest.webmanifest`), GitHub Actions CI, and Playwright E2E + WCAG 2.1 AA testing foundation.

[3.1.1]: https://github.com/aldxynnn/panganrescue/compare/v3.1.0...v3.1.1
[3.1.0]: https://github.com/aldxynnn/panganrescue/compare/v3.0.0...v3.1.0
[3.0.0]: https://github.com/aldxynnn/panganrescue/compare/v2.0.0...v3.0.0
[2.0.0]: https://github.com/aldxynnn/panganrescue/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/aldxynnn/panganrescue/releases/tag/v1.0.0
