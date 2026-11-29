# REPLATE AI

**Waste less. Rescue more. Measure everything.**

REPLATE AI is a food-waste prevention and redistribution platform for canteens, campus dining halls, hostels, bakeries, caterers and restaurants, and for the community kitchens, shelters and food banks that can use their surplus. It forecasts how much to prepare, matches leftover food with recipients that can actually take it, and counts food as redistributed only after both sides confirm the handover.

Built for **Arbiter Hacks V1, Theme Track: Rethinking Waste.** See [docs/DEVPOST.md](docs/DEVPOST.md) for the submission text and [docs/DEMO_VIDEO.md](docs/DEMO_VIDEO.md) for the demo video and its script.

It covers the whole food recovery hierarchy for a kitchen: **prevent** surplus (forecast how much to cook), **redistribute** what is left (to recipients that can really use it), **recover** what can't be eaten (animal feed, compost, anaerobic digestion instead of landfill), and **measure** every step with figures that say whether they are verified, recorded or estimated.

![Business overview: today's surplus, verified redistribution, recorded waste and tomorrow's preparation plan](docs/screenshots/business_overview-1440.png)

| Explainable matches for a recipient | Forecast evaluation and preparation plan |
| --- | --- |
| ![Recipient matches](docs/screenshots/recipient_matches-1440.png) | ![Predict AI](docs/screenshots/business_forecasts-1440.png) |
| **Donation with dual confirmation** | **Impact analytics with fixed definitions** |
| ![Donation detail](docs/screenshots/donation-detail-1440.png) | ![Analytics](docs/screenshots/business_analytics-1440.png) |

## What it does

| Module | Summary |
| --- | --- |
| **Predict AI** | Per-item demand forecasts from the kitchen's own history. It compares a baseline, Linear Regression and Random Forest on held-out recent days (MAE, RMSE, WAPE) and recommends a preparation quantity with a safety buffer from calibrated (split-conformal) error quantiles. A walk-forward backtest replays the whole pipeline week by week |
| **Classify AI** | Editable suggestions for category, storage and *possible* allergens, from text (always) or a photo (with an API key). It never judges safety |
| **Match AI** | Hard eligibility rules, then S = 0.30·Capacity + 0.25·Urgency + 0.20·Distance + 0.15·Category fit + 0.10·Handling, with reasons for every match |
| **Redistribution** | Offers and requests, atomic acceptance, partial acceptance, pickup scheduling, dual confirmation, cancellation and issue reports |
| **Impact analytics** | Listed, accepted, collected, redistributed (verified), expired and recorded waste, each with a published definition and a table view for every chart, plus the **food recovery hierarchy**: prevented (estimate), redistributed, recovered and disposed |
| **Waste logs** | Daily discarded food with the reason **and where it went** (animal feed, compost, anaerobic digestion, incineration, landfill, drain), the share diverted from disposal, and an audited edit history |
| **AI Analyst** | Questions answered from read-only, allow-listed, organization-scoped queries with cited sources. Uses the Claude API when configured, or a deterministic mode |
| **Administration** | Organization verification, listing and donation oversight, reports, audit log, matching weights |

## Status

| | |
| --- | --- |
| Local application | Complete and runnable without any cloud credentials |
| Tests | 112 unit + 52 integration (real PostgreSQL) + 36 ML + 10 end-to-end journeys (production build), all passing locally on 29 Nov 2026 ([details](docs/TESTING.md)) |
| Deployment | Configured for Vercel + Render + Supabase, **not yet deployed**. No live URL exists yet |
| Supabase Auth/Storage | Implemented; **not yet exercised against a live project** (no credentials were available). Local adapters are used and labelled in development |
| Data | All demo data is **synthetic** and labelled in the app. No pilots, partnerships or real-world impact are claimed |
| Model results | Measured on synthetic data only. Walk-forward backtest (10 weekly origins, 350 unseen item-days): selected model WAPE 10.7% vs baseline 12.1%; following the recommendations at the default 80% service level would have cut overproduction by 33% (portions) / 22% (kg) with less unmet demand. See the [model card](docs/ML_MODEL_CARD.md#walk-forward-backtest) |

## Quick start (local, no credentials needed)

**Prerequisites:** Node.js ≥ 20.9 (tested with 24.14) and npm. For the forecasting service, [uv](https://docs.astral.sh/uv/), which installs Python 3.13 for you. Docker is not required: the database is an embedded PostgreSQL 17 that runs from npm.

```bash
npm install
npm run setup        # writes apps/web/.env.local and services/ml-api/.env with fresh local secrets
npm run ml:setup     # creates the Python virtualenv for the ML service
npm run dev          # starts PostgreSQL (:54322), the ML service (:8000) and the web app (:3000)
```

When the database log says `[db] ready`, seed the demo data in a second terminal (it can be re-run at any time to refresh it):

```bash
npm run db:seed
```

Open <http://localhost:3000> and log in with:

| Account | Email | Password |
| --- | --- | --- |
| Food business (demo) | `business.demo@replate.example` | `DEMO_ACCOUNT_PASSWORD` in `apps/web/.env.local` |
| Recipient (demo) | `recipient.demo@replate.example` | same |
| Administrator (local only) | `SEED_ADMIN_EMAIL` in `apps/web/.env.local` | `SEED_ADMIN_PASSWORD` in the same file |

Set `SHOW_DEMO_CREDENTIALS=true` in `apps/web/.env.local` to show the two demo logins on the login page. Demo accounts are never administrators. The database keeps demo and real organizations apart: demo accounts only see, rank and exchange food with other demo organizations, and re-seeding refuses to run if any record links a demo organization to a real one.

Without `uv`, create the ML virtualenv manually: `python3.13 -m venv services/ml-api/.venv`, then `services/ml-api/.venv/bin/pip install -r services/ml-api/requirements-dev.txt` (on Windows, use `.venv\Scripts\pip`). The web app also works without the ML service: run `npm run db:start` and `npm run dev:web` in two terminals instead of `npm run dev`, and forecasts will use a labelled fallback baseline.

### Optional: Claude API

Add `ANTHROPIC_API_KEY` to `apps/web/.env.local` to enable the AI Analyst's LLM mode and photo suggestions. This needs an API key with credits from the Claude Console; a Claude.ai subscription does not provide API access. The default model is `claude-opus-5-5` (`ANTHROPIC_MODEL`).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Database + ML service + web app together |
| `npm run db:start` / `db:reset` / `db:migrate` / `db:seed` | Embedded PostgreSQL: start (auto-migrates), drop and recreate, apply migrations (`MIGRATE_DATABASE_URL`/`DATABASE_URL`), load demo data |
| `npm run admin:grant -- <email> [--revoke]` | Grant or revoke the administrator role (the only way to create an admin) |
| `npm run ml:dev` / `ml:test` | Run or test the Predict AI service |
| `npm run ml:backtest [-- --csv file --service-level 0.9]` | Walk-forward backtest of the whole forecasting pipeline (default: the synthetic dataset, also scored against its true demand) |
| `npm run lint` / `typecheck` | ESLint / TypeScript |
| `npm run test:unit` / `test:integration` / `test:e2e` | Web test suites (E2E needs the stack running and seeded) |
| `npm run build` | Production build of the web app |

Local runtime data (database cluster, uploaded images, model cache) lives outside the repository, in `~/.replate-ai/`.

## Configuration

Every environment variable is documented in [`.env.example`](.env.example). None of them are exposed to the browser. `npm run setup` generates a working local configuration, and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) lists the production values.

## Documentation

| Document | Contents |
| --- | --- |
| [PRD](docs/PRD.md) | Problem, users, requirements, success measures |
| [Architecture](docs/ARCHITECTURE.md) | System diagram, request path, adapters, deployment topology |
| [High-level design](docs/HLD.md) | State machines, Match AI, Predict AI, analytics, maintenance |
| [Database](docs/DATABASE.md) | Tables, relationships, RLS matrix, workflow functions |
| [Security](docs/SECURITY.md) | Threat model, controls, evidence, known limitations |
| [ML model card](docs/ML_MODEL_CARD.md) | Data, features, evaluation, results on synthetic data, limitations |
| [Testing](docs/TESTING.md) | Suites, latest results, defects found, gaps |
| [Deployment](docs/DEPLOYMENT.md) | Supabase, Render, Vercel, CI, verification checklist |
| [Demo script](docs/DEMO_SCRIPT.md) | A five-minute live walkthrough |
| [Demo video](docs/DEMO_VIDEO.md) | The recorded demo: narration, chapters and how it was produced |
| [Website experience](docs/WEBSITE_EXPERIENCE.md) | The public site: research, creative concept, design and motion systems, 3D scene, QA results |
| [Devpost](docs/DEVPOST.md) | Submission text and Theme Track paragraph |
| [Build status](BUILD_STATUS.md) | What is done, verified and outstanding |

## Known limitations

- Food safety remains the donating organization's responsibility. The app requires allergen confirmation and a handling attestation, but it cannot verify them.
- Forecasting has been evaluated only on synthetic data (including a walk-forward backtest), and recorded "served" quantities understate demand on days an item sold out.
- Waste destinations are self-reported by the kitchen; the app does not verify them with collectors.
- Distances are straight-line approximations from optional coordinates. There is no routing.
- Notifications are in-app only (polled every 30 s), with no email or SMS yet.
- Supabase Auth/Storage, the Claude API paths, the Docker image and CI have not yet been run against real services. See [TESTING.md](docs/TESTING.md#not-covered--not-yet-verified).

## Acknowledgements

UI components are based on [shadcn/ui](https://ui.shadcn.com) (MIT; base styles vendored in `apps/web/styles/shadcn-base.css`). Icons by [Lucide](https://lucide.dev). The Geist and Fraunces typefaces are used via `next/font` (Fraunces under the SIL Open Font License). The home page's 3D scene is built with [three.js](https://threejs.org) and [React Three Fiber](https://github.com/pmndrs/react-three-fiber) (both MIT).
