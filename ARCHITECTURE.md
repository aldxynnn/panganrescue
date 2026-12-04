# PanganRescue — Architecture & Engineering Standards

This document defines the technical architecture, security guardrails, and repository standards for **PanganRescue** (Web App + Installable Mobile-First PWA).

## 1. Product Model

PanganRescue is a real-time food surplus rescue and redistribution platform serving 4 roles:

1. **Donor (`donor`):** Hotels, bakeries, restaurants, caterers, and supermarkets posting time-sensitive food surplus.
2. **Recipient (`recipient`):** Orphanages, food banks, and **street-outreach volunteer communities** claiming food for immediate distribution.
3. **Courier (`courier`):** Volunteer riders picking up and delivering claimed food with a Food Safety Checklist and QR handover verification.
4. **Admin (`admin`):** Platform operations, organization verification, safety dispute review, and audit monitoring.

## 2. Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript (`strict: true`)
- **UI & Motion:** Tailwind CSS, shadcn/ui (Radix UI), Framer Motion, Lucide Icons
- **Map & Charts:** MapLibre GL JS (open-source vector maps), Recharts (impact analytics)
- **Backend & Data:** Supabase (PostgreSQL + **PostGIS** for true geospatial radius queries + Supabase Auth + Realtime + Storage)
- **Client State & Validation:** TanStack Query, React Hook Form, Zod
- **Quality & DevOps:** Vitest (unit/domain tests), Playwright (E2E tests), ESLint, Prettier, GitHub Actions CI, Vercel

## 3. Repository Structure

```text
panganrescue/
├── .github/
│   ├── ISSUE_TEMPLATE/           # Structured bug report template
│   ├── PULL_REQUEST_TEMPLATE.md  # PR checklist aligned with CI gate
│   └── workflows/ci.yml          # Lint, typecheck, unit test, format, build, E2E
├── public/                       # PWA manifest, icons, static assets
├── supabase/
│   ├── migrations/               # Ordered SQL migrations (schema, PostGIS, RLS, RPCs)
│   └── seed.sql                  # Realistic Indonesian demo dataset
├── src/
│   ├── app/                      # Next.js App Router pages & API route handlers
│   ├── components/
│   │   ├── ui/                   # shadcn/ui base primitives
│   │   └── features/             # Domain components (map, countdown, qr, impact)
│   ├── lib/
│   │   ├── auth/                 # Separate page guards vs JSON API guards
│   │   ├── domain/               # Pure business logic (expiry, CO2, matching)
│   │   ├── supabase/             # client.ts, server.ts, middleware.ts
│   │   └── validators/           # Zod schemas shared across client & API
│   ├── services/                 # Data-access & mutation service layer
│   └── types/                    # Generated Supabase & domain TypeScript types
├── tests/
│   ├── unit/                     # Vitest tests for domain logic & validators
│   └── e2e/                      # Playwright critical user-flow tests
├── ARCHITECTURE.md
├── DESIGN_SYSTEM.md
├── LICENSE
└── README.md
```

## 4. Security & Reliability Guardrails (Non-Negotiable)

1. **Strict Row Level Security (RLS):** Every PostgreSQL table MUST have RLS enabled with least-privilege policies per role. Never bypass RLS with the service-role key for standard user mutations.
2. **Separate Page vs. API Auth Guards:**
   - Server Components / Pages use `requirePageUser()` / `requirePageRole()` (may call `redirect()`).
   - API Route Handlers MUST use `requireApiUser()` / `requireApiRole()` returning proper `NextResponse.json({ error }, { status: 401 | 403 })`—never throw `NEXT_REDIRECT` inside API routes.
3. **100% Input Validation:** Every API route and Server Action MUST validate payloads with **Zod** before touching the database.
4. **Atomic Claim Concurrency:** Claiming a surplus listing MUST run inside a PostgreSQL transaction/RPC (`claim_surplus_listing`) checking `status IN ('available', 'urgent') AND safe_until > now()` with row-level locking (`FOR UPDATE`) to prevent double-claims or claiming expired food.
5. **Server-Enforced Expiry State Machine:**
   - `> 2h` remaining: `available`
   - `<= 2h` remaining: `urgent` (auto-escalated priority)
   - `<= 0` remaining: `expired` (hard-locked; cannot be claimed or picked up)
6. **Upload Hardening:** Enforce MIME type whitelist (`image/jpeg`, `image/png`, `image/webp`), max file size (`5 MB`), and sanitized/UUID storage paths.
7. **Zero Raw HTML Injection & Security Headers:** Never interpolate user input into raw HTML strings. Configure `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy` in `next.config.ts`.

## 5. Code Quality & GitHub Hygiene

- **Zero `any`** in TypeScript; strict compiler options enabled.
- **No minified source files** and **no committed generated artifacts** (`next-env.d.ts`, `.env*`, `.next/` excluded via `.gitignore`).
- **Conventional Commits:** `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`.
- **Mandatory Phase Gate:** Every phase is considered complete ONLY after all 6 commands exit with code 0:
  1. `npm run lint`
  2. `npx tsc --noEmit`
  3. `npm run test`
  4. `npm run format:check`
  5. `npm run build`
  6. `npm run test:e2e`
