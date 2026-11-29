# Testing

## Commands

| Suite | Command | Needs |
| --- | --- | --- |
| Lint | `npm run lint` | — |
| Types | `npm run typecheck` | — |
| Unit (web) | `npm run test:unit` | — |
| Integration (web) | `npm run test:integration` | Nothing: boots a throw-away embedded PostgreSQL 17 and applies every migration. Set `TEST_DATABASE_URL` to use an existing database |
| ML service | `npm run ml:test` | `npm run ml:setup` once |
| ML backtest | `npm run ml:backtest` | `npm run ml:setup` once. Walk-forward replay of the whole pipeline; see the [model card](ML_MODEL_CARD.md#walk-forward-backtest) |
| End-to-end | `npm run test:e2e` | Running database (`npm run db:start`), seeded data (`npm run db:seed`), ML service (`npm run ml:dev`) and web app. `E2E_BASE_URL` selects the app (default `http://localhost:3000`) |
| Production build | `npm run build` | — |
| Visual / responsive | `node apps/web/tests/visual/capture.mjs --base <url> --widths 1440,1024,768,390 --pages /,/login [--login email:password]` | Running app; reports horizontal overflow, HTTP errors and browser console errors |

## Latest results

Run locally on 29 Nov 2026, after the submission pass (waste destinations, migration `1000_waste_disposal.sql`, forecasting pipeline v2, `waste_destinations` analyst tool):

| Suite | Result |
| --- | --- |
| ESLint | 0 errors, 2 warnings (`react-hooks/incompatible-library`, expected) |
| TypeScript (`tsc --noEmit`) | 0 errors |
| Unit (web) | **112 passed** (5 files; new: diversion maths, surplus recovery share, destination validation) |
| Integration (web, real Postgres) | **52 passed** (4 files; new `waste-recovery.test.ts`: destination list matches the database constraint, defaults and member-only edits with audit history, reports in hierarchy order with a diversion rate that ignores unknown destinations, analytics split, the analyst's exact answer, every analyst tool has a label) |
| ML service (pytest) | **36 passed** (new `test_backtest.py`: the walk-forward backtest never trains on data after its origin, conformal buffers keep their coverage where a plain quantile falls short, held-out days are scored without advance knowledge, the scale-free model treats small and large items alike, models from an older pipeline are retrained, monotone service levels) |
| End-to-end (Playwright, Chromium) | **10 passed** against the production build (`next start`) on an isolated database, ML service and port (new Journey E: record waste with a destination, see it in "Where it went" and the food recovery hierarchy) |
| Production build (`next build`) | Succeeded |
| Upgrade path | `1000` applied automatically by `db:start` to a seeded database already at `0900`; seed, E2E and the demo recording then ran on it |
| Responsive | Waste logs, analytics and forecasting at 1440 and 390 px: no horizontal overflow, no HTTP errors |
| Walk-forward backtest | Synthetic data, 10 weekly origins, 350 item-days: WAPE 10.7% vs baseline 12.1%; 80% range coverage 85.7%; overproduction −33% (portions) / −22% (kg) vs the kitchen's habit at the default service level |

### 28 Nov 2026 (review fixes)

Run locally on 28 Nov 2026, after the review fixes (migration `0900_hardening.sql`):

| Suite | Result |
| --- | --- |
| ESLint | 0 errors, 2 warnings (`react-hooks/incompatible-library`, expected) |
| TypeScript (`tsc --noEmit`) | 0 errors |
| Unit (web) | **107 passed** (5 files; new: client-IP parsing and upload size guard) |
| Integration (web, real Postgres) | **48 passed** (3 files; new `hardening.test.ts`: demo isolation, capacity release, maintenance closing abandoned donations, suspension cancelling pickups, over-capacity acceptance, re-verification, organization types, counterparty privacy, synthetic-data provenance, case-insensitive menu items, forecast origin, the 4-photo limit under concurrency) |
| ML service (pytest) | **27 passed** (new: refuses to start in production without `ML_API_KEY`, case-insensitive items, 7-day-lag warning) |
| End-to-end (Playwright, Chromium) | **9 passed** against the production build (`next start`) on an isolated database, ML service and port |
| Production build (`next build`) | Succeeded |
| Upgrade path | `0900` applied to a seeded database built with `0100`–`0800`, with planted legacy anomalies (mismatched organization type, demo listing flagged real, real row flagged synthetic): all corrected, constraint validated, maintenance and directory views run |

### 25 Nov 2026

Run locally on 25 Nov 2026 (Windows 11, Node 24.14, Python 3.13.16, PostgreSQL 17.12 embedded):

| Suite | Result |
| --- | --- |
| ESLint | 0 errors, 2 warnings (`react-hooks/incompatible-library` for React Hook Form's `watch()`, expected) |
| TypeScript (`tsc --noEmit`) | 0 errors |
| Unit (web) | **99 passed** (4 files) |
| Integration (web, real Postgres) | **37 passed** (2 files) |
| ML service (pytest) | **22 passed** |
| End-to-end (Playwright, Chromium) | **9 passed** against the dev server and **9 passed** against the production build (`next start`) |
| Production build (`next build`) | Succeeded: 56 routes; marketing pages static, all authenticated, admin and API routes dynamic |
| Responsive capture | All business, recipient and admin pages at 1024 / 768 / 390 px: no horizontal overflow, no HTTP errors, no console errors (after the fixes listed below) |

The CI workflow (`.github/workflows/ci.yml`) runs the same suites on Ubuntu but **has not yet been run on GitHub**.

## What each suite covers

### Unit (`apps/web/tests/unit`)

- **Match AI:** every hard-eligibility rule (verification, category, dietary, allergens, unconfirmed allergens, storage, capacity, pickup window, radius); component formulas; weight re-normalisation when distance is unavailable; explanations; ranking.
- **Waste destinations:** grouping into diverted / disposed / not recorded, diversion rates per dimension that exclude unknown destinations (null rather than 0% when nothing is known), and the surplus-kept-from-disposal share.
- **Domain:** listing/donation transition tables, unit conversion (kg/g; portions never converted), time zones and pickup windows (including DST), impact metrics (success and acceptance rates, waste-period comparison thresholds), waste-quantity rules, image magic-byte sniffing, text classification rules.
- **Forecast (web side):** CSV parsing and row-level validation, MAE/RMSE/WAPE, fallback baseline.
- **Validation and authorization helpers:** sign-up, onboarding (role cannot be "admin"; recipient capabilities consistency), listings (publish requires allergen confirmation and attestation; drafts don't), waste/demand rules, forecast bounds, UUID-only identifiers, match-weight sum, `homePathFor` routing, open-redirect protection (`//x`, `/\x`, `/\t/x`, absolute and `javascript:` URLs rejected).

### Integration (`apps/web/tests/integration`), against real PostgreSQL with all migrations

- **Schema parity:** TypeScript lifecycle tables match the database transition tables. Every public table has RLS enabled.
- **Authorization:** profile trigger and org creation, one organization per user, no self-escalation to admin, members can't change verification status or kind, cross-business isolation, IDOR on listings, anonymous role denied, admin functions restricted.
- **Listing lifecycle:** only verified businesses publish and only verified recipients discover; allergen/attestation gate; status history; edits blocked once recipients are engaged.
- **Redistribution:** the full offer → accept → schedule → dual confirmation → impact flow; **two simultaneous acceptances, exactly one wins**; partial acceptance splits the remainder; ineligible recipients rejected in SQL; declined requests release the reservation; cancellation before pickup returns food to available.
- **Expiry:** acceptance refused after the deadline; maintenance expires stale listings and offers; donation transitions enforced even for privileged connections.
- **Waste destinations** (`waste-recovery.test.ts`): the TypeScript list equals the database check constraint, logs default to "not recorded", only the owning business can change a destination (audited), reports list every destination in hierarchy order, analytics carry the same split, and the analyst answers "How much of our waste was kept out of landfill?" with exact figures.
- **Services:** listing creation with organization-local times, recipient ranking with persisted snapshots, the donation workflow through the service layer, analytics and overviews from verified impact only, notifications, waste logs with audit history, CSV import with invalid rows reported, the synthetic dataset labelled as synthetic, **fallback baseline when the ML service is down**, every analyst tool answering from organization data, example-question routing, admin queries and maintenance, settings for both roles.

### ML service (`services/ml-api/tests`)

Walk-forward backtest without look-ahead (a spy checks every training call), split-conformal buffers vs plain quantiles, forecast-time scoring of held-out days, the scale-free model, pipeline-version cache invalidation, leakage-free features (≥ 7-day lags; first week has none), same-weekday means, duplicate handling, metric values and the undefined-WAPE case, time-ordered split without overlap, "insufficient history reports no accuracy", baseline-only evaluation for moderate history, ML selected only when it beats the baseline, forecasts and recommendations, monotone recommendations in the service level, mixed-unit exclusion, order-independent data fingerprint, `/health`, 422 validation errors, path traversal rejected in organization ids, cache reuse, API-key enforcement, horizon respected.

### End-to-end (`apps/web/tests/e2e/journeys.spec.ts`)

Runs serially in one browser against a seeded database, with fresh accounts each run:

| Journey | Steps checked |
| --- | --- |
| A1 | A business signs up and creates its organization (pending verification shown) |
| B1 | A recipient signs up with capacity, categories, storage and pickup hours |
| D | The administrator verifies both organizations and inspects activity and the audit log |
| A2 | The business lists surplus (with a photo), reviews ranked recipients with explanations and sends an offer |
| B2 | The recipient reviews matches, accepts the offer and confirms collection |
| A3 | The business confirms the handover. Analytics update with the verified quantity |
| B3 | The recipient sees the received food in its history and impact |
| C | Forecasting: upload a CSV, train, see evaluation metrics and preparation recommendations |
| E | The business records waste with a destination (compost) and sees it in "Where it went" and the food recovery hierarchy |
| Security | The business is refused `/admin` and another organization's donation page |

## Defects found by testing and fixed

- Turbopack watched the embedded database directory inside the repo, which caused reload loops on login. Runtime data now lives in `~/.replate-ai/`.
- Scroll-triggered fade-ins left content invisible without JavaScript and in full-page screenshots. Replaced with a CSS reveal that is visible by default.
- Server components passed functions to a client button (not serializable). Replaced with an action + payload API.
- The forecast page overflowed by 127 px at 1440. CSV upload layout fixed.
- Grid columns could not shrink below wide tables, and an absolutely positioned screen-reader label escaped its scroll container. Overview, forecasts and waste logs overflowed on mobile. `Section` now has `min-w-0`, and table scrollers are positioned.
- The production build failed because static prerendering evaluated the auth configuration. Session lookup is now request-time (`connection()`).
- The open-redirect check in the email-link handler accepted `/\evil.example`. It is now shared with the login action and parses the URL.
- ML API tests depended on a developer's local `.env` API key. Now hermetic.

## Not covered / not yet verified

- **Supabase Auth and Storage adapters** against a live Supabase project (no credentials were available in this environment). The database layer was tested with Supabase-compatible roles via the local shim.
- The **Claude API** paths (AI Analyst LLM mode, photo classification) with a real key. Deterministic mode and the tool layer are tested.
- The **Docker image** and **Render/Vercel deployments** (no Docker or accounts in this environment).
- Cross-browser runs (only Chromium) and automated accessibility audits (pages were built with semantic HTML, labels, focus states and reduced-motion support, but no axe run is included).
- Load testing.
