# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **PanganRescue** (such as an RLS bypass, authentication flaw, XSS/CSP bypass, rate-limit evasion, or storage upload issue), please **do not open a public GitHub issue**.

Report it privately using **GitHub Security Advisories**:

- [https://github.com/aldxynnn/panganrescue/security/advisories/new](https://github.com/aldxynnn/panganrescue/security/advisories/new)

Please include:

- A clear description of the vulnerability and affected route, SQL migration/RPC, or component.
- Step-by-step reproduction instructions or a minimal proof of concept.
- Potential impact assessment.

We aim to acknowledge reports within 48 hours and provide a remediation timeline once reproduced.

## Security controls

PanganRescue implements defense-in-depth across the database, API, observability, and browser layers:

### 1. Database access and audit trail

- **`FORCE ROW LEVEL SECURITY` Everywhere:** Enabled and forced across `profiles`, `surplus_listings`, `claims`, `impact_events` (`004_rls_hardening.sql`), and `audit_logs` (`008_audit_logs_and_showcase.sql`), using non-recursive `SECURITY DEFINER` helpers (`private.current_user_role()`) with explicit `search_path`, scalar `(select auth.uid())`, and explicit `TO` role clauses.
- **Admin-Only `audit_logs` with Zero Client Writes:** `REVOKE ALL` is applied for `public`, `anon`, and `authenticated`, granting only `SELECT` to `authenticated` guarded by `audit_logs_admin_select` (`(select private.current_user_role()) = 'admin'`). All entries are appended exclusively via internal `private.record_audit_log()` triggers (`listing.created`, `claim.*`, `profile.verified`, `system.demo_reseed`), which strip sensitive keys (`email`, `phone`, `whatsapp`, `ip`, `address`, `pickup_address`, `password`, `token`, `secret`, `authorization`) before persistence.
- **Atomic Claim & Handover State Machine:** Direct `INSERT`/`UPDATE` on `claims` is revoked from `authenticated`; all transitions execute through `FOR UPDATE` row-locked PostgreSQL RPCs (`claim_surplus_listing`, `assign_courier_to_claim`, `confirm_claim_pickup`, `confirm_claim_delivery`, `cancel_claim`) backed by the partial unique index `claims_one_active_per_listing_idx`.
- **Server-Enforced Expiry Lock & Geofenced POD:** `safe_until` cutoffs are enforced at both RPC and trigger layers (`private.guard_surplus_listing_update`) so expired or claimed listings cannot be revived. `007_pod_geofence.sql` enforces coordinate range/pairing checks and authoritative PostGIS `<= 250 m` delivery geofence verification inside `confirm_claim_delivery()`.
- **Isolated Concurrency Probe (`008`):** The `/engineering` race simulator executes strictly against `private.concurrency_simulation_slots` via `service_role`-only RPCs (or an isolated in-process async mutex in demo mode) and never reads or mutates production `surplus_listings` or `claims` rows.

### 2. Strict CSP, HTTP Security Headers & Jitless Zod v4

- **Strict `Content-Security-Policy`:** Configured in `next.config.ts` with `default-src 'self'`, `script-src 'self' 'unsafe-inline'` (zero `'unsafe-eval'` in production), `frame-src 'none'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, scoped `worker-src 'self' blob:` for MapLibre WebGL workers, and explicit `connect-src` / `img-src` allowlists (Supabase, OpenFreeMap, CARTO, OSRM, Photon/Nominatim).
- **Jitless Zod v4 (`src/lib/zod.ts`):** All validators import `z` from `src/lib/zod.ts`, which sets `z.config({ jitless: true })` so Zod v4 never uses `new Function()` JIT compilation, eliminating runtime CSP violations across all routes (verified in Playwright E2E `securitypolicyviolation` tests).
- **Hardened HTTP Headers:** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), geolocation=(self), microphone=(), payment=(), usb=()`, and `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`.

### 3. API Abuse Controls, Constant-Time Cron Auth & Upload Validation

- **Sliding-Window Rate Limiting (`src/lib/security/rate-limit.ts`):** Enforced across 8 public and authenticated API surfaces with `429` JSON responses, `Retry-After`, and `X-RateLimit-*` headers:
  - Composite `user.id` + IP buckets: `/api/ai/analyze-food` (`10/min`), `/api/uploads/listing-image` (`20/min`), `/api/uploads/pod-photo` (`20/min`), `/api/admin/audit-logs` (`60/min`).
  - IP buckets: `/api/engineering/simulate-concurrency` (`20/min`), `/api/geocode` (`40/min`), `/api/route-eta` (`60/min`), `/api/health` (`60/min`).
- **Constant-Time `CRON_SECRET` Verification (`src/lib/auth/cron-guard.ts`):** `/api/cron/reseed-demo` validates `Authorization: Bearer <token>` by comparing SHA-256 digests with `crypto.timingSafeEqual`. It fails closed (`401`) whenever `CRON_SECRET` is unset, blank, malformed, or mismatched.
- **Magic-Byte Upload & URL Hardening:** `/api/uploads/listing-image` and `/api/uploads/pod-photo` enforce MIME allowlists (`image/jpeg`, `image/png`, `image/webp`), `5 MB` file caps, binary header signature checks (`verifyImageMagicBytes`), UUID-scoped `<auth.uid()>` folders (enforced by Storage RLS in `002` and `007`), and `isTrustedStorageUrl` validation.

### 4. Zero-PII Public Telemetry & Redacted Structured Logging

- **PII-Redacted Structured JSON Logger (`src/lib/observability/logger.ts`):** Server-side structured logs recursively redact sensitive keys (`password`, `secret`, `token`, `api_key`, `authorization`, `cookie`, `jwt`, `session`, `email`, `phone`, `whatsapp`, `ip`, `pickup_address`) and scrub inline Bearer tokens, JWTs, provider API keys (`sb_secret_`, `AIza`, `sk-`, `ghp_`, etc.), emails, and phone numbers, while omitting raw stack traces.
- **Zero-PII Public RPCs:** `get_public_impact_summary()` and `get_system_health_telemetry()` strip personal contact details, exact street addresses, and secrets before returning public impact or health telemetry.

## PostGIS reference data

When PostGIS is installed in `public`, the [production migration](supabase/migrations/20261229094509_isolate_demo_activity_and_guard_postgis.sql) installs a PostgREST pre-request hook that denies direct API requests to `spatial_ref_sys`. The hook applies to the REST Data API only. It leaves the extension and its ownership intact. Review other exposed interfaces before enabling them. If you already use a pre-request hook, compose the checks before applying this migration.

## Demo accounts and session changes

Keep shared accounts in a separate Supabase project with synthetic data. The optional `PANGANRESCUE_PUBLIC_DEMO_PASSWORD` setting is sent to every visitor on the login page. Leave it unset in production. Without a session setting, the seed assigns independent random passwords to new accounts.

If you used an older seed, disable or rotate shared accounts, including the demo administrator, and revoke their active sessions before introducing real users or data. Removing the login shortcuts does not invalidate old credentials. Keep `PANGANRESCUE_ENABLE_DEMO_RESEED` unset or false on operational databases. Scheduled requests then skip all demo writes, even with valid cron authorization.

On sign-out or a change of account, open dashboards clear their query cache and reload the appropriate route. Server-side role checks and database policies enforce permissions independently.

## Documented Policy Decisions & Known Limitations

- **Organization verification** — While `/dashboard/admin` tracks an organization `verified` badge for trust signaling and audit logging (`profile.verified`), `claim_surplus_listing` and `assign_courier_to_claim` intentionally allow newly registered `recipient` and `courier` accounts to act immediately without waiting for manual admin approval so street-outreach volunteers and demo evaluators are never blocked. Production operators requiring strict pre-vetting can enforce `verified = true` inside those RPCs.
- **In-Memory Sliding-Window Rate Limiter:** The built-in rate limiter operates per serverless instance memory (with automatic stale-bucket pruning at `2,000` buckets) and requires zero external Redis dependency. High-traffic multi-region deployments can swap the backing store for Upstash Redis or Vercel WAF rate-limiting rules without changing route signatures.
- **Inline Script Compatibility in CSP:** `script-src` currently includes `'unsafe-inline'` (with zero `'unsafe-eval'`) to preserve Next.js 15 App Router static/dynamic hydration compatibility. Migrating to per-request cryptographic nonces via middleware remains an optional future hardening tier.
- **Demo Fallback Mode:** When Supabase environment variables are absent, public read routes (`/`, `/rescue`, `/impact`, `/engineering`, `/demo`, `/api/listings/nearby`, `/api/impact`, `/api/health`) serve deterministic corridor demo data while `/dashboard` redirects to `/login` and protected `/api/*` endpoints return JSON `401`.
