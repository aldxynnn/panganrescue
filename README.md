# PanganRescue

Real-time civic-tech food surplus rescue and redistribution platform (Responsive Web App + Installable Mobile-First PWA) built with Next.js 15, React 19, TypeScript (`strict: true`), Tailwind CSS, and Supabase (PostgreSQL + PostGIS + Row Level Security).

## Architecture & Standards

- **Design System:** [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) — Editorial Civic-Tech / Warm Utility palette, `Plus Jakarta Sans` + `JetBrains Mono` (`tabular-nums`), zero decorative emojis, zero heavy gradients.
- **Engineering Contract:** [ARCHITECTURE.md](./ARCHITECTURE.md) — Strict RLS, separate page vs. JSON API auth guards, Zod input validation, atomic `claim_surplus_listing` PostgreSQL locking, and server-enforced expiry state machine.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy environment template and fill in your Supabase project credentials:
   ```bash
   cp .env.example .env.local
   ```
3. Apply database schema and realistic Indonesian seed data in your Supabase project:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/seed.sql`
4. Start the development server:
   ```bash
   npm run dev
   ```

## Verification Gate

```bash
npm run lint
npx tsc --noEmit
npm run test
npm run build
```

## License

[MIT](./LICENSE)
