# Contributing to PanganRescue

Thank you for contributing to **PanganRescue**! To keep the codebase reliable, accessible, and secure, please follow these engineering standards.

## Development Setup

1. Ensure **Node.js >= 22** is installed.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env.local` if connecting to a live Supabase project (leave unconfigured to test demo fallback mode).
4. Review [`ARCHITECTURE.md`](./ARCHITECTURE.md) and [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md) before making architectural or UI changes.

## Commit & Branch Conventions

We use **Conventional Commits**:

- `feat:` new feature or migration
- `fix:` bug fix or security hardening
- `refactor:` code cleanup without behavior changes
- `test:` unit or Playwright E2E test additions
- `docs:` documentation and repository polish
- `chore:` tooling, CI, and dependency updates

## Coding Standards

- **Strict TypeScript:** Zero `any`, zero `@ts-ignore` / `@ts-expect-error`.
- **Input & Auth Hygiene:**
  - Validate every API payload and query parameter with Zod.
  - Keep Page guards (`src/lib/auth/page-guard.ts`) separate from JSON API guards (`src/lib/auth/api-guard.ts`).
  - Never interpolate user-supplied strings into raw HTML.
- **Database Migrations:** Add new schema/RLS changes as numbered migrations (`supabase/migrations/00N_*.sql`) rather than editing previously applied migrations.
- **UI & Accessibility:** Follow the Warm Utility token palette in `DESIGN_SYSTEM.md`, maintain WCAG 2.1 AA contrast, and keep `44px+` touch targets on mobile.

## Mandatory Verification Gate

Before opening a pull request, all 6 commands must pass with exit code `0`:

```bash
npm run lint
npx tsc --noEmit
npm run test
npm run format:check
npm run build
npm run test:e2e
```
