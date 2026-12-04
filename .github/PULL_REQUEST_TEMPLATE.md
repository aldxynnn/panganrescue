## Summary

Describe what this pull request changes and why. Reference any related issue (`Closes #...`).

## Checklist

- [ ] Follows [`DESIGN_SYSTEM.md`](../DESIGN_SYSTEM.md) (Warm Utility palette, `Plus Jakarta Sans` + `JetBrains Mono` `tabular-nums`, zero decorative emojis or heavy gradients)
- [ ] Follows [`ARCHITECTURE.md`](../ARCHITECTURE.md) (strict RLS, Zod validation on all inputs, separate page vs. JSON API guards, zero `any`)
- [ ] Database changes are added as ordered SQL migrations in `supabase/migrations/` without altering historical migrations
- [ ] Added or updated unit (`tests/unit/`) and/or Playwright E2E (`tests/e2e/`) tests
- [ ] All 6 verification commands pass locally:
  - `npm run lint`
  - `npx tsc --noEmit`
  - `npm run test`
  - `npm run format:check`
  - `npm run build`
  - `npm run test:e2e`
