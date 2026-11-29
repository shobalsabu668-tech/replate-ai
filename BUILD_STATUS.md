# REPLATE AI: Build status

Last updated: 29 Nov 2026

## Summary

The application is **complete and verified locally**. Every module in the brief is built, runs without cloud credentials and passes its tests, including the production build. Deployment configuration and documentation are written. **Nothing has been deployed**, and the Supabase Auth/Storage and Claude API paths have not yet been run against live services, because no credentials were available.

## Environment used

Windows 11, Node 24.14, npm 11.11, Python 3.13.16 (via `uv`), embedded PostgreSQL 17.12. No Docker, no Supabase CLI, no cloud accounts.

## Architecture decisions

| Decision | Why |
| --- | --- |
| Direct Postgres (`postgres.js`) from the Next.js server; each user request is one transaction with `role=authenticated` + JWT claims | Same RLS semantics as Supabase's Data API, plus real transactions and row locks for atomic workflows. Identical against Supabase and local Postgres |
| Embedded PostgreSQL 17 + `supabase/local/000_supabase_shim.sql` | A real database for local development and tests without Docker |
| Auth and storage adapters (Supabase for production, local alternative labelled in the UI) | Fully runnable and testable without credentials |
| Cross-organization workflows as `SECURITY DEFINER` functions in schema `api` | Atomic, row-locked, re-checked authorization. Users have read-only access to offers/donations/impact |
| Column-level GRANTs | Users can never write `status`, `kind`, `is_platform_admin`, `is_demo` |
| Next.js 16 with Cache Components disabled; session lookup is request-time | Nearly every route is per-user. Marketing pages remain static |
| Partial acceptance splits the remainder into a child listing | Keeps "one live donation per listing" (unique index), so nothing is allocated twice |
| Runtime data in `~/.replate-ai/` | Keeps the database cluster, uploads and model cache out of the repository and out of Turbopack's file watcher |

## Completed

- **Foundation:** monorepo, design system (validated chart palette), env validation, logger, errors, rate limiting, storage and auth adapters, 10 SQL migrations (schema, RLS, grants, workflows, storage, hardening, waste destinations)
- **Public site:** `/` (a scroll-driven 3D home page that follows one plate of food through Predict, Rescue and Measure, with a Match AI explainer running the real engine, a dual-confirmation demo and a static poster fallback), a 3D plate cursor on every public page, plain-language copy throughout, `/how-it-works`, `/for-businesses`, `/for-recipients`, `/impact`, `/about`, `/privacy`, `/terms`, robots, sitemap, OG image
- **Auth & onboarding:** sign-up, login, logout, password reset, protected routes, role selection, organization details, recipient capabilities, pending-verification state
- **Business:** overview, surplus list/new/detail/edit with photos, donations, Predict AI forecasts (CSV upload + template, synthetic loader, evaluation, recommendations, out-of-sample tracking), waste logs with history, analytics with table views
- **Recipient:** overview, Match AI listings with filters and explanations, listing detail with request, donations, impact
- **Shared:** donation detail with the dual-confirmation timeline, AI Analyst (deterministic + Claude API), notifications, settings, issue reports
- **Admin:** overview, organizations (+ detail and verification), listings, donations, reports, audit logs, settings (match weights, offer expiry), notifications
- **Predict AI service:** FastAPI, leakage-free features, time-ordered holdout, baseline/LR/RF, selection rule, empirical intervals, service-level buffer, model cache, API key
- **Seed:** six labelled demo organizations, synthetic history, live activity through the real workflow functions, a forecast run. Re-runnable
- **Deployment config:** `apps/web/vercel.json` (cron), `render.yaml`, `services/ml-api/Dockerfile`, `.github/workflows/ci.yml`
- **Docs:** README, PRD, ARCHITECTURE, HLD, DATABASE, SECURITY, ML_MODEL_CARD, TESTING, DEPLOYMENT, DEMO_SCRIPT, DEMO_VIDEO, DEVPOST, WEBSITE_EXPERIENCE, plus screenshots in `docs/screenshots`
- **Demo video:** a three-minute narrated, captioned 1080p60 video recorded in a real browser window, from typing the address on a new tab through the website and the whole app loop (`tools/demo-video`, see [DEMO_VIDEO.md](docs/DEMO_VIDEO.md))

## Verification (25 Nov 2026)

Latest results (29 Nov 2026) are in [TESTING.md](docs/TESTING.md#latest-results): 112 unit, 52 integration, 36 ML and 10 end-to-end tests passing, lint and types clean, production build succeeds. The table below is the original 25 Nov baseline.

| Check | Result |
| --- | --- |
| ESLint | 0 errors, 2 expected warnings (React Hook Form `watch`) |
| TypeScript | 0 errors |
| Unit tests | 99 passed |
| Integration tests (real Postgres) | 37 passed |
| ML tests | 22 passed |
| E2E journeys A–D + security | 9 passed on the dev server; 9 passed on the production build |
| `next build` | Succeeds |
| Responsive (1440/1024/768/390) | No overflow, HTTP errors or console errors on business, recipient and admin pages |
| Home page (3D) | 15 interaction checks pass on the dev and production builds; poster fallback without WebGL; reduced-motion stills; no overflow from 1920 to 390 px ([details](docs/WEBSITE_EXPERIENCE.md#7-qa-results-25-nov-2026)) |
| Plate cursor (26 Nov) | 11 checks pass on the dev and production builds: system cursor kept for touch, reduced motion, text fields and the app's routes; the loop stops when idle; no overflow on any public page from 1920 to 390 px |
| Production smoke test (`next start`) | Public pages 200, protected pages redirect to login, 404 page, health OK, security headers incl. CSP present |
| Repository hygiene | Git repository with one initial commit. Only `.env.example` among env files is tracked; no local secret values in tracked files |

Synthetic-data model results (not real-world), pipeline v2: walk-forward backtest over 10 weekly origins, selected model WAPE 10.7% vs baseline 12.1% on 350 unseen item-days; single holdout, Random Forest WAPE 11.9% vs baseline 12.5% on 120 item-days. See the [model card](docs/ML_MODEL_CARD.md#walk-forward-backtest).

## Fixed in the final hardening pass

- ESLint: impure render calls, setState in effects, unescaped entities, unused vars
- Open-redirect check in the email-link handler accepted `/\host`. It now uses a shared, URL-parsing `safeRedirectPath()` (unit tested)
- Production build failed while prerendering auth-dependent pages. Session lookup now calls `connection()`
- Output-file tracing pulled in the whole project because of dynamic storage paths. Marked as runtime-only
- Added a Content-Security-Policy
- Mobile overflow on overview, forecasts and waste logs (grid `min-w-0`; positioned table scrollers)
- Filters use two columns on mobile; compact photo placeholder on match cards
- ML API tests depended on a local `.env` key. Now hermetic
- `.env.example` completed (`MIGRATE_DATABASE_URL`, `SHOW_DEMO_CREDENTIALS`, local DB and ML limit variables)

## Review fixes (28 Nov 2026)

Most database changes are in `supabase/migrations/20261128000900_hardening.sql`; run `npm run db:migrate` (or restart `npm run db:start`) on existing databases. Results are in [TESTING.md](docs/TESTING.md#latest-results).

- **Demo isolation:** demo and real organizations can no longer see, rank or exchange food (RLS, directory views, eligibility). Listings and waste logs inherit the demo flag. The seed refuses to re-run, and deletes nothing, if any record links a demo organization to a real one, and it keeps real users' reports and audit entries
- **Capacity and stale donations:** a donation counts against capacity only while its collection window is open or once it was received today. Maintenance closes donations with no confirmation 24 h after the deadline, or with one confirmation after 7 days (never counted). Suspending or rejecting an organization cancels its pending pickups. Acceptance re-checks capacity, pickup hours and radius
- **Verification:** changing a verified organization's name, type or location returns it to review (pending offers withdrawn, admins notified). Organization types must match the role
- **Demand data:** loading the synthetic dataset never overwrites real observations; `is_synthetic` follows `source`; imports report rows that replaced existing ones
- **ML service:** refuses to start in production without `ML_API_KEY`; menu items are matched case-insensitively; forecasts start tomorrow whenever the data allows; health checks time out after 3 s, so a sleeping instance no longer blocks the forecasting page (and the check wakes it)
- **Maintenance cadence:** also runs after notification polls and admin page loads, and every 15 minutes from the new `Scheduled maintenance` GitHub Actions workflow
- **Sign-in protection:** limits per IP + account, per account and per IP; only trusted proxy hops are used (`TRUSTED_PROXY_COUNT`); authentication limits fail closed
- **Privacy:** full counterparty records (contact details, exact address) only after a donation exists; offers show names through `organization_names`. `/api/health` shows configuration only with the cron secret. Sign-up no longer reveals existing accounts. Local sessions are revoked on sign-out
- **Performance:** image URLs are signed in one batch, cached and stable between renders; list views load one photo per listing; match snapshots are a single statement after the response
- **Uploads:** size checked before the body is buffered (Content-Length required); 4-photo limit enforced in the database under a lock
- **Docs:** default model, test counts, demo claims, repository state and deployment steps corrected

## Submission pass (29 Nov 2026)

- **Waste destinations (theme):** every waste log records where the food went (animal feed, compost, anaerobic digestion, incineration, landfill, drain). Waste logs show the share diverted from disposal and a "Where it went" breakdown; analytics show the food recovery hierarchy (prevented, redistributed, recovered, disposed). Migration `20261129001000_waste_disposal.sql`; the AI Analyst has a `waste_destinations` tool. The form notes that catering waste can't legally go to farm animals in the UK or EU, and the demo seed never uses that route for the dining hall.
- **Walk-forward backtest:** `npm run ml:backtest` replays the whole forecasting pipeline at weekly origins, and on the synthetic dataset also scores the kitchen's habit and the recommendations against true (uncensored) demand.
- **Forecasting pipeline v2, from what the backtest found:** held-out days are scored with forecast-time information; intervals and buffers use split-conformal quantiles (80% range coverage 64.6% → 85.7%); the pooled models learn a scale-free target (every item now beats the baseline); cached models from the old pipeline are retrained. Website and docs now quote the walk-forward result instead of the earlier, optimistic single-holdout figure.
- **Demo video** recorded from the production build with narration, captions and chapters.

## Not yet verified / needs credentials

| Item | What's needed |
| --- | --- |
| Supabase Auth, Storage and hosted Postgres | A Supabase project (URL, publishable key, secret key, pooler connection strings) |
| ML service on Render (Docker image build) | A Render account connected to the GitHub repository |
| Web app on Vercel + cron | A Vercel account connected to the repository |
| CI on GitHub Actions | Pushing the repository to GitHub |
| AI Analyst LLM mode and photo suggestions | An Anthropic API key with credits (a Claude subscription is not API access) |

Follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and its verification checklist before calling the app deployed.

## Known limitations

See README → Known limitations and SECURITY.md → Known limitations (CSP `unsafe-inline`, no malware scanning of images, no MFA, fixed-window rate limits, in-app notifications only, synthetic-only model evaluation).

## How to resume

```bash
npm install
npm run setup && npm run ml:setup
npm run dev                         # db + ML + web
npm run db:seed                     # second terminal, once the db is ready
npm run lint && npm run typecheck && npm test && npm run ml:test
E2E_BASE_URL=http://localhost:3000 npm run test:e2e
```
