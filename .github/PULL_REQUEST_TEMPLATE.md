## Summary

Describe what this pull request changes and why. Reference any related issue (`Closes #...`).

## Verification and rollout

Summarize the tests you ran. Include desktop and mobile previews for UI changes, and document any migration or environment changes.

## Checklist

- [ ] Follows [`docs/ARCHITECTURE.md`](https://github.com/aldxynnn/panganrescue/blob/main/docs/ARCHITECTURE.md) (strict RLS, Zod validation on all inputs, separate page vs. JSON API guards, zero `any`)
- [ ] Database changes are added as ordered SQL migrations in `supabase/migrations/` without altering historical migrations
- [ ] Added or updated unit (`tests/unit/`), database (`tests/integration/`) or Playwright E2E (`tests/e2e/`) tests
- [ ] All 7 verification commands pass locally:
  - `npm run lint`
  - `npx tsc --noEmit`
  - `npm run test`
  - `npm run format:check`
  - `npm run build`
  - `npm run test:e2e`
  - `npm audit --omit=dev`
