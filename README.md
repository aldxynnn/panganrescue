# PanganRescue

**Setiap porsi punya tujuan.** PanganRescue connects kitchens in Indonesia with nearby communities and volunteer couriers. A donor can share one batch across several organizations, and each pickup has its own handover code.

[![CI](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml/badge.svg)](https://github.com/aldxynnn/panganrescue/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/aldxynnn/panganrescue?color=103d2c)](https://github.com/aldxynnn/panganrescue/releases/latest)
[![MIT license](https://img.shields.io/badge/license-MIT-103d2c)](LICENSE)

[Open the app](https://panganrescue.vercel.app) · [Find food](https://panganrescue.vercel.app/rescue) · [View impact](https://panganrescue.vercel.app/impact) · [Try all four roles](https://panganrescue.vercel.app/coba)

![PanganRescue showing a kitchen preparing a meal for pickup](docs/screenshots/landing-desktop.png)

## How a rescue works

Choose **Coba tanpa daftar** on the sign-in page to explore all four roles without an account. Publish a sample donation, switch roles to claim and deliver it, then review sample partners as an admin. Progress stays in the current tab and resets on reload. No database setup or credentials are required.

A kitchen has 36 meals ready in Menteng. One community needs 12. PanganRescue reserves those 12 and lists the remaining 24 for another pickup, with the original deadline and storage instructions. A courier verifies the handover, then records delivery.

| Role      | Main tasks                                                    | Dashboard                                                                                                       |
| --------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Donor     | Post a batch, specify a pickup location and track deliveries  | [Desktop](docs/screenshots/dashboard-donor.png) · [Mobile](docs/screenshots/dashboard-donor-mobile.png)         |
| Recipient | Search nearby offers, choose portions and track a claim       | [Desktop](docs/screenshots/dashboard-recipient.png) · [Mobile](docs/screenshots/dashboard-recipient-mobile.png) |
| Courier   | Review the route, complete pickup checks and confirm delivery | [Desktop](docs/screenshots/dashboard-courier.png) · [Mobile](docs/screenshots/dashboard-courier-mobile.png)     |
| Admin     | Verify partners and review activity                           | [Desktop](docs/screenshots/dashboard-admin.png) · [Mobile](docs/screenshots/dashboard-admin-mobile.png)         |

|                                  Nearby food                                  |                      Pickup details                       |
| :---------------------------------------------------------------------------: | :-------------------------------------------------------: |
| ![Food offers with portions and deadlines](docs/screenshots/meja-desktop.png) | ![Pickup details for a meal](docs/screenshots/detail.png) |

<details>
<summary>More screenshots from the isolated demo</summary>

|                 Mobile home                  |                   Nearby food                    |                 Rescue map                 |
| :------------------------------------------: | :----------------------------------------------: | :----------------------------------------: |
| ![Home](docs/screenshots/landing-mobile.png) | ![Nearby food](docs/screenshots/meja-mobile.png) | ![Map](docs/screenshots/rescue-mobile.png) |

[Desktop map](docs/screenshots/rescue-map-desktop.png) · [Impact report](docs/screenshots/impact-dashboard.png) · [Engineering demo](docs/screenshots/engineering-showcase.png)

</details>

## Run locally

Use Node.js 22 or later and npm. Public routes work with sample data without an account or any API keys.

```sh
git clone https://github.com/aldxynnn/panganrescue.git
cd panganrescue
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The interface supports Indonesian and English, light and dark themes, and installation as a progressive web app. The [sandbox](http://localhost:3000/demo) demonstrates photo intake, pickup checks and impact reports without writing to a live database.

### Connect Supabase

1. Copy [`.env.example`](.env.example) to `.env.local`. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and your app URL.
2. Apply the [SQL migrations](supabase/migrations) in filename order. If upgrading from 008, run [009_split_portions.sql](supabase/migrations/009_split_portions.sql), the [production safeguards](supabase/migrations/20261229094509_isolate_demo_activity_and_guard_postgis.sql) and [delivery counts](supabase/migrations/20261229095313_align_verified_delivery_counts.sql) before deploying.
3. Configure Supabase Auth redirect URLs for your deployment. Restart the app after changing environment variables.

Keep the service role key, cron secret and optional Gemini API key on the server. Leave the demo seed and scheduled demo refresh disabled on databases that hold real accounts or food offers.

<details>
<summary>Optional test accounts for a disposable Supabase project</summary>

Use a fresh local database with migrations applied. In a single `psql` session, set a disposable password and run the seed from the repository root.

```sql
\prompt 'Public demo password: ' demo_password
select set_config('panganrescue.demo_password', :'demo_password', false) is not null;
\i supabase/seed.sql
\i tests/integration/split-portions.sql
\i tests/integration/production-guards.sql
```

Set `PANGANRESCUE_PUBLIC_DEMO_PASSWORD` to the same value in your local environment and restart the app. This deliberately exposes the test accounts, including the demo admin, to everyone who can open the login page. Use only synthetic data.

The optional scheduled refresh only runs with `PANGANRESCUE_ENABLE_DEMO_RESEED=true`, a cron secret and a service role key. This job replaces test listings. Never enable it on a live database.

Without the session setting, the [seed](supabase/seed.sql) generates a separate random password for each new account. Rerunning the seed preserves existing passwords. Remove or rotate previously shared accounts before repurposing a demo environment.

</details>

## Engineering notes

- **Stack** — Next.js App Router, React, TypeScript, Tailwind CSS, TanStack Query, Supabase Auth and Storage, PostgreSQL with PostGIS, and MapLibre GL JS.
- **Partial claims** — PostgreSQL locks the original listing, reserves the requested portions and creates a separate listing for any balance in one transaction. A stale request cannot reserve the balance under the original ID.
- **Connectivity** — Confirming a claim requires a connection. If the response is lost, check My Claims before trying again. Signing out clears cached dashboard data across tabs.
- **Trade-offs** — Rate limits and route caches are per instance. Routing and geocoding use public endpoints by default. Delivery distance checks rely on device coordinates. See the [architecture](docs/ARCHITECTURE.md) and [isolated concurrency demo](https://panganrescue.vercel.app/engineering).

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run format:check
npm run build
npx playwright install chromium
npm run test:e2e
npm audit --omit=dev
```

[GitHub Actions](.github/workflows/ci.yml) checks pull requests and pushes to the default branch. The browser suite covers public pages, sign-in and recovery, responsive layouts, security headers and automated accessibility checks. The [split claim](tests/integration/split-portions.sql) and [production guard](tests/integration/production-guards.sql) tests run separately in a seeded test database and roll back their fixtures.

[Contributing](CONTRIBUTING.md) · [Report a vulnerability privately](SECURITY.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
