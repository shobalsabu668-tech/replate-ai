# REPLATE AI: Build status

Last updated: 25 Nov 2026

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

- **Foundation:** monorepo, design system (validated chart palette), env validation, logger, errors, rate limiting, storage and auth adapters, 8 SQL migrations (schema, RLS, grants, workflows, storage)
- **Public site:** `/`, `/how-it-works`, `/for-businesses`, `/for-recipients`, `/impact`, `/about`, `/privacy`, `/terms`, robots, sitemap, OG image
- **Auth & onboarding:** sign-up, login, logout, password reset, protected routes, role selection, organization details, recipient capabilities, pending-verification state
- **Business:** overview, surplus list/new/detail/edit with photos, donations, Predict AI forecasts (CSV upload + template, synthetic loader, evaluation, recommendations, out-of-sample tracking), waste logs with history, analytics with table views
- **Recipient:** overview, Match AI listings with filters and explanations, listing detail with request, donations, impact
- **Shared:** donation detail with the dual-confirmation timeline, AI Analyst (deterministic + Claude API), notifications, settings, issue reports
- **Admin:** overview, organizations (+ detail and verification), listings, donations, reports, audit logs, settings (match weights, offer expiry), notifications
- **Predict AI service:** FastAPI, leakage-free features, time-ordered holdout, baseline/LR/RF, selection rule, empirical intervals, service-level buffer, model cache, API key
- **Seed:** six labelled demo organizations, synthetic history, live activity through the real workflow functions, a forecast run. Re-runnable
- **Deployment config:** `apps/web/vercel.json` (cron), `render.yaml`, `services/ml-api/Dockerfile`, `.github/workflows/ci.yml`
- **Docs:** README, PRD, ARCHITECTURE, HLD, DATABASE, SECURITY, ML_MODEL_CARD, TESTING, DEPLOYMENT, DEMO_SCRIPT, DEVPOST, plus screenshots in `docs/screenshots`

## Verification (25 Nov 2026)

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
| Production smoke test (`next start`) | Public pages 200, protected pages redirect to login, 404 page, health OK, security headers incl. CSP present |
| Repository hygiene | `git init` done (no commits). Only `.env.example` among env files would be tracked; no local secret values in tracked files |

Synthetic-data model result (not real-world): Random Forest MAE 6.71 / WAPE 10.1% vs baseline MAE 8.26 / WAPE 12.5% on 120 held-out item-days.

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
