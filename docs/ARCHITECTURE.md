# Architecture

REPLATE AI is a Next.js web application backed by PostgreSQL (Supabase in production) plus a separate Python forecasting service. This page shows how the parts connect. For behaviour and algorithms, see [HLD.md](HLD.md). For the schema, see [DATABASE.md](DATABASE.md).

## System context

```mermaid
flowchart LR
  subgraph Users
    B[Food business staff]
    R[Recipient organization staff]
    A[Platform administrator]
  end

  subgraph Vercel["Web app — Next.js 16 (Vercel)"]
    UI[Server-rendered pages<br/>+ client components]
    SA[Server actions &<br/>route handlers]
    SV[Service layer<br/>apps/web/services]
    AD[Adapters<br/>auth · storage · db]
  end

  subgraph Supabase
    AUTH[Supabase Auth]
    PG[(PostgreSQL<br/>RLS + api.* functions)]
    ST[(Storage<br/>private bucket)]
  end

  ML[Predict AI service<br/>FastAPI + scikit-learn<br/>Render]
  LLM[Claude API<br/>optional]
  CRON[Vercel Cron]

  B & R & A -->|HTTPS| UI
  UI --> SA --> SV --> AD
  AD -->|session cookies, getClaims| AUTH
  AD -->|postgres.js, one transaction per request,<br/>role=authenticated + JWT claims| PG
  AD -->|signed URLs, secret key server-side| ST
  SV -->|X-API-Key| ML
  SV -.->|only if ANTHROPIC_API_KEY set| LLM
  CRON -->|Bearer CRON_SECRET| SA
```

The browser only talks to the web app's origin. The Content-Security-Policy enforces this with `connect-src 'self'`. Supabase, the ML service and the Claude API are called from the server only, and no secret reaches a client bundle.

## Repository layout

```
replate-ai/
├── apps/web/                  Next.js application (TypeScript)
│   ├── app/                   App Router: (marketing), (auth), onboarding, app/*, admin/*, api/*
│   │   └── actions/           Server actions (validated with Zod, rate limited, audited)
│   ├── components/            UI: brand, common, charts, marketing, app shell, features/*
│   ├── lib/
│   │   ├── auth/              Auth adapter (Supabase | local), guards, session context
│   │   ├── db/                postgres.js client, withUser() / withSystem()
│   │   ├── domain/            Pure, unit-tested logic: lifecycles, Match AI, metrics, units, time
│   │   ├── storage/           Storage adapter (Supabase Storage | local disk)
│   │   ├── validation/        Zod schemas shared by forms and server
│   │   └── env.ts, errors.ts, rate-limit.ts, logger.ts, safe-redirect.ts
│   ├── services/              Server-only use cases (listings, donations, matching, forecasting, …)
│   ├── scripts/               seed.ts, grant-admin.ts
│   └── tests/                 unit, integration (real Postgres), e2e (Playwright), visual
├── services/ml-api/           Predict AI (FastAPI, scikit-learn, pandas, joblib, pytest)
├── supabase/
│   ├── migrations/            Ordered SQL migrations (schema, RLS, grants, workflow functions)
│   └── local/                 Shim that emulates Supabase roles/auth for local Postgres
├── scripts/                   setup, embedded Postgres, migration runner
├── docs/                      This documentation
├── render.yaml                Render Blueprint for the ML service
└── .github/workflows/ci.yml   CI: lint, types, unit, integration, build, pytest, E2E
```

## Request path and authorization

```mermaid
sequenceDiagram
  autonumber
  participant Br as Browser
  participant Px as proxy.ts
  participant Pg as Page / server action
  participant G as Guards (lib/auth)
  participant S as Service
  participant DB as PostgreSQL

  Br->>Px: GET /app/business/surplus (cookies)
  Px->>Px: refresh Supabase session, redirect if signed out
  Px->>Pg: request
  Pg->>G: requireOrgKind("business")
  G->>DB: withUser(): set role authenticated + JWT claims → read profile & membership (RLS)
  G-->>Pg: AppContext {user, profile, organization}
  Pg->>S: listListings(ctx, filters)
  S->>DB: withUser(): SELECT … (RLS limits rows to the caller's organization)
  DB-->>S: rows
  S-->>Pg: view model
  Pg-->>Br: HTML (server-rendered)
```

Every user-initiated database access runs inside `withUser()`. That opens a transaction and executes `set_config('request.jwt.claims', …, true)` and `set_config('role', 'authenticated', true)`, which is exactly how Supabase's Data API applies Row Level Security. The database is the final authority on what a user can read or write:

- **Reads** go through RLS policies (organization-scoped, counterparty-scoped or admin).
- **Simple writes** to an organization's own rows go through RLS plus column-level `GRANT`s. Users can never write `status`, `kind`, `is_platform_admin` or `is_demo`.
- **Cross-organization workflows** (offers, acceptance, pickup, handover, cancellation, admin actions) are `SECURITY DEFINER` functions in the `api` schema. Each one re-checks authorization, locks the affected rows, validates the state transition and writes the audit log in a single transaction.
- `withSystem()` (table-owner connection) is used only for audited server tasks: persisting forecast runs, maintenance (expiry), notifications fan-out and seeding.

## Adapters and the local development alternative

| Concern | Production | Local / no-credential alternative | Selected by |
| --- | --- | --- | --- |
| Authentication | Supabase Auth via `@supabase/ssr` (cookie sessions, `getClaims()`) | bcrypt + HS256 JWT cookie (`replate_session`), labelled "Development authentication" in the UI | `AUTH_PROVIDER` (defaults to `supabase` when `SUPABASE_URL` is set) |
| Database | Supabase Postgres via the transaction pooler | Embedded PostgreSQL 17 (`npm run db:start`) + `supabase/local/000_supabase_shim.sql` | `DATABASE_URL` |
| File storage | Supabase Storage private bucket `listing-images`, short-lived signed URLs | Files on disk under `~/.replate-ai/uploads`, HMAC-signed `/api/files/…` URLs | `STORAGE_PROVIDER` |
| Forecasting | Predict AI service on Render | Same service locally (`npm run ml:dev`). If it is unreachable, a clearly labelled in-app historical-average baseline is used | `ML_API_URL` |
| AI Analyst | Claude API with read-only allow-listed tools | Deterministic mode: the same tools, rule-based question routing | `ANTHROPIC_API_KEY` |
| Photo suggestions | Claude vision, structured output, editable suggestions | Text rules from title/description; photo suggestions disabled | `ANTHROPIC_API_KEY` |

Local authentication refuses to run when `NODE_ENV=production` unless `LOCAL_AUTH_ALLOW_PRODUCTION=true` is set deliberately (used only for local production-build tests and CI).

## Deployment topology

```mermaid
flowchart TB
  GH[GitHub repository] -->|push| CI[GitHub Actions CI]
  GH -->|Git integration| V[Vercel project<br/>root: apps/web]
  GH -->|Blueprint render.yaml| RD[Render web service<br/>Docker: services/ml-api]
  V -->|DATABASE_URL pooler :6543| SB[(Supabase Postgres)]
  V --> SBA[Supabase Auth]
  V --> SBS[Supabase Storage]
  V -->|ML_API_URL + ML_API_KEY| RD
  VC[Vercel Cron daily + GitHub Actions every 15 min] -->|/api/cron/maintenance| V
```

See [DEPLOYMENT.md](DEPLOYMENT.md) for the steps. These targets are configured but **not yet deployed**. No production URL exists until someone deploys and verifies one.

## Key technology choices

| Choice | Reason |
| --- | --- |
| Direct Postgres (postgres.js) instead of the Supabase JS data client | Real multi-statement transactions and row locks for atomic acceptance, with RLS still enforced by the database. Works the same against Supabase and local Postgres |
| Workflow logic in `SECURITY DEFINER` SQL functions | Concurrency-safe state machines (only one acceptance can win) and authorization that the client cannot bypass |
| Next.js 16 with Cache Components disabled | Nearly every page is per-user. Dynamic rendering is simpler and avoids accidental caching of private data. Marketing pages are still static |
| Separate Python service for forecasting | scikit-learn/pandas are the right tools; the service is stateless apart from a model cache, and the web app persists model versions and metrics |
| Polling (30 s) for notifications | Simple and reliable. Realtime subscriptions are a possible later upgrade |
