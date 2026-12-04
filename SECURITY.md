# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **PanganRescue** (such as an RLS bypass, authentication flaw, XSS vector, or storage upload issue), please **do not open a public GitHub issue**.

Report it privately using **GitHub Security Advisories**:

- [https://github.com/aldxynnn/panganrescue/security/advisories/new](https://github.com/aldxynnn/panganrescue/security/advisories/new)

Please include:

- A clear description of the vulnerability and affected route, RPC, or component.
- Step-by-step reproduction instructions or a minimal proof of concept.
- Potential impact assessment.

We aim to acknowledge reports within 48 hours and provide a remediation timeline once reproduced.

## Security Architecture & Controls

PanganRescue implements defense-in-depth across the database, API, and frontend layers:

- **PostgreSQL Row Level Security (RLS):** Enabled and forced (`FORCE ROW LEVEL SECURITY`) across `profiles`, `surplus_listings`, `claims`, and `impact_events`, hardened in `supabase/migrations/004_rls_hardening.sql` with non-recursive `SECURITY DEFINER` helpers and counterparty-scoped PII reads.
- **Atomic Claim & Handover State Machine:** Direct `INSERT`/`UPDATE` on `claims` is revoked from `authenticated`; all claim and delivery transitions execute through `FOR UPDATE` row-locked PostgreSQL RPCs (`claim_surplus_listing`, `assign_courier_to_claim`, `confirm_claim_pickup`, `confirm_claim_delivery`, `cancel_claim`).
- **Server-Enforced Expiry Lock:** `safe_until` cutoffs are enforced at both RPC and trigger layers (`private.guard_surplus_listing_update`) so expired or claimed listings cannot be revived or altered.
- **Zero-PII Public Telemetry:** `get_public_impact_summary()` strips personal contact information, exact street addresses, and individual volunteer names before returning public impact metrics.
- **Upload & URL Hardening:** `/api/uploads/listing-image` checks MIME allowlists, `5 MB` file caps, magic header bytes, and UUID storage paths; Zod schemas validate that stored image URLs point strictly to the `listing-images` bucket (`isTrustedStorageUrl`).
- **HTTP Security Headers:** `next.config.ts` configures `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`.

## Documented Policy Decisions & Known Limitations

- **Verified-Only Claiming (Intentional Policy):** While `admin/organizations` tracks an organization `verified` badge for trust signaling on listings and admin review, `claim_surplus_listing` and `assign_courier_to_claim` intentionally allow newly registered `recipient` and `courier` accounts to participate without blocking on manual admin approval so street-outreach volunteers and demo environments can act immediately. Production operators requiring strict pre-vetting can add `verified = true` checks inside those RPCs.
- **Content-Security-Policy (Roadmap):** A strict nonce-based `Content-Security-Policy` compatible with Next.js inline hydration scripts and MapLibre WebGL blob workers is planned as a future hardening enhancement.
- **Demo Fallback Mode:** When Supabase environment variables are absent, public read routes (`/`, `/rescue`, `/impact`, `/api/listings/nearby`, `/api/impact`) serve deterministic demo data while `/dashboard` redirects to `/login` and protected `/api/*` endpoints return JSON `401`.
