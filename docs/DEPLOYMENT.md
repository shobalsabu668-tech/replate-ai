# Deployment

Target setup: **Supabase** (Postgres, Auth, Storage) + **Render** (Predict AI service) + **Vercel** (web app), with code on **GitHub**.

> **Status:** the configuration files exist (`apps/web/vercel.json`, `render.yaml`, `services/ml-api/Dockerfile`, `.github/workflows/ci.yml`), but **nothing has been deployed yet**. There is no production URL. Do not describe the app as deployed until the [verification checklist](#7-verify-the-deployment) passes.

You need accounts on GitHub, Supabase, Render and Vercel. The free tiers are enough for a demo. An Anthropic API key is optional: without one, the AI Analyst runs in deterministic mode and photo suggestions are off. A Claude.ai subscription does **not** include API access.

Never paste secrets into the repository, an issue or a pull request. Enter them only in each provider's environment-variable settings or in git-ignored local files (`.env*`).

---

## 0. Push the code to GitHub

```bash
git init
git add .
git commit -m "REPLATE AI"
git remote add origin https://github.com/<you>/replate-ai.git
git push -u origin main
```

`.gitignore` already excludes `.env*` (except `.env.example`), `node_modules`, build output, local database files and the Python virtualenv. Check `git status` before the first commit anyway.

## 1. Supabase

1. **Create a project** at [supabase.com](https://supabase.com). Pick a region close to your users and save the database password.
2. **Collect connection details:**
   - Project Settings → API Keys: the **publishable** key (`sb_publishable_…`) and a **secret** key (`sb_secret_…`). The legacy `anon` and `service_role` keys also work.
   - Project Settings → Data API: the **Project URL** (`https://<ref>.supabase.co`).
   - Connect (top bar) → **Transaction pooler** string (port **6543**). This becomes the web app's `DATABASE_URL`.
   - Connect → **Session pooler** string (port **5432**). Use it once for migrations (`MIGRATE_DATABASE_URL`).
   - URL-encode special characters in the password (`@` → `%40`, `#` → `%23`, …).
3. **Apply the migrations** from your machine (Node ≥ 20.9, after `npm install`):

   ```bash
   MIGRATE_DATABASE_URL='postgres://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres' npm run db:migrate
   ```

   The runner skips the local compatibility shim because Supabase already has the `auth` schema. It records each file in `supabase_migrations.schema_migrations` and creates the private Storage bucket `listing-images`. Check it under Storage after the run.
4. **Configure Auth** (Authentication → URL Configuration):
   - **Site URL:** your production web URL, e.g. `https://<project>.vercel.app` (update it after step 3 if you don't know it yet).
   - **Redirect URLs:** add `https://<project>.vercel.app/auth/confirm` (and `http://localhost:3000/auth/confirm` for local testing against Supabase).
   - Authentication → Sign In / Providers → Email: keep **Confirm email** enabled.
5. **Email templates (recommended).** The `/auth/confirm` route accepts both the PKCE `code` flow and the token-hash flow. The token-hash links also work when the email is opened in a different browser. Under Authentication → Emails:
   - *Confirm signup:* `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding`
   - *Reset password:* `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`
6. **Email delivery.** Supabase's built-in email service is heavily rate limited and meant for testing. Configure custom SMTP (Authentication → Emails → SMTP settings) before real users sign up.
7. **Data API (optional hardening).** The web app talks to Postgres directly and does not use the Data API. RLS and the revoked default privileges protect the tables either way, but you can disable the Data API or limit exposed schemas to reduce the attack surface.

## 2. Render: Predict AI service

1. Render dashboard → **New → Blueprint** → connect the GitHub repository. Render reads `render.yaml` and creates the `replate-ml-api` web service (Docker, free plan).
2. When prompted, set **`ML_API_KEY`** to a long random value. You will use the same value in Vercel. The service refuses to start with `ENVIRONMENT=production` and no key. One way to generate it:

   ```bash
   node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
   ```

3. Wait for the deploy, then open `https://<service>.onrender.com/health`. It should return `{"status":"ok",…}`. Interactive docs (`/docs`) are disabled because `ENVIRONMENT=production`.
4. **Cold starts.** Free Render services sleep when idle, and the first request can take close to a minute. Either set `ML_API_TIMEOUT_MS=60000` in Vercel or open `/health` before a demo. If the service doesn't answer in time, the web app uses its labelled fallback baseline instead of failing.

The model cache (`MODEL_DIR`) is ephemeral on the free plan, which is fine: models are retrained when needed, and model versions and metrics live in Postgres.

## 3. Vercel: web app

1. Vercel → **Add New → Project** → import the repository.
2. **Root Directory:** `apps/web`. Vercel detects Next.js and installs from the workspace root lockfile.
3. **Environment variables** (Production, and Preview if you use it):

   | Variable | Value |
   | --- | --- |
   | `APP_URL` | `https://<project>.vercel.app` (your final domain) |
   | `DATABASE_URL` | Supabase **transaction pooler** string (port 6543) |
   | `SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |
   | `SUPABASE_SECRET_KEY` | `sb_secret_…` |
   | `AUTH_PROVIDER` | `supabase` |
   | `STORAGE_PROVIDER` | `supabase` |
   | `ML_API_URL` | `https://<service>.onrender.com` |
   | `ML_API_KEY` | same value as on Render |
   | `ML_API_TIMEOUT_MS` | `60000` (recommended on Render's free plan) |
   | `CRON_SECRET` | a long random value |
   | `ANTHROPIC_API_KEY` | optional, an API key with credits |
   | `ANTHROPIC_MODEL` | optional, defaults to `claude-opus-5-5` |
   | `SHOW_DEMO_CREDENTIALS` | `true` only if judges should see the demo logins on `/login` |
   | `DEMO_ACCOUNT_PASSWORD` | only with `SHOW_DEMO_CREDENTIALS=true`; must match the password used when seeding |

   `TRUSTED_PROXY_COUNT` (per-IP rate limits) defaults to `1`, which is correct on Vercel. Do **not** set `LOCAL_AUTH_SECRET` or `LOCAL_AUTH_ALLOW_PRODUCTION` in production. Keep Supabase's **Confirm email** setting on: with it, sign-up never reveals which addresses already have accounts.
4. **Deploy.** If you didn't know the URL in step 1.4, update Supabase's Site URL and Redirect URLs now and redeploy if `APP_URL` changed.
5. **Region (recommended):** Project Settings → Functions → choose the region closest to your Supabase project.
6. **Cron:** `vercel.json` schedules `/api/cron/maintenance` daily at 04:00 UTC (the Hobby plan allows daily jobs). Vercel sends `Authorization: Bearer $CRON_SECRET` automatically. Offer expiry and "deadline in under 2 hours" warnings need a tighter schedule, so also set the GitHub repository variable `APP_URL` and the repository secret `CRON_SECRET`: the `Scheduled maintenance` workflow then calls the endpoint every 15 minutes. The app also runs maintenance whenever someone has it open (notification polling), and deadlines are enforced on read.

## 4. Optional: seed demo data

Demo data is synthetic, flagged `is_demo` and labelled throughout the UI. Demo accounts are never administrators. Create a **git-ignored** file `apps/web/.env.seed.local` with the production values:

```bash
DATABASE_URL=postgres://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
AUTH_PROVIDER=supabase
STORAGE_PROVIDER=supabase
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_…
SUPABASE_SECRET_KEY=sb_secret_…
ML_API_URL=https://<service>.onrender.com
ML_API_KEY=…
DEMO_ACCOUNT_PASSWORD=<a new password, at least 10 characters>
APP_URL=https://<project>.vercel.app
```

Then run (re-running replaces the previous demo data):

```bash
cd apps/web
node --conditions=react-server --env-file=.env.seed.local --import tsx scripts/seed.ts
```

This creates `business.demo@replate.example` and `recipient.demo@replate.example` with `DEMO_ACCOUNT_PASSWORD`, plus internal demo organizations with random passwords. Delete `.env.seed.local` when you're done.

## 5. Create the first administrator

1. Sign up through the app with your own email and confirm it.
2. Grant the role from a trusted machine (same env file as above):

   ```bash
   cd apps/web
   node --conditions=react-server --env-file=.env.seed.local --import tsx scripts/grant-admin.ts you@example.org
   # revoke: … scripts/grant-admin.ts you@example.org --revoke
   ```

3. Sign out and in again. `/admin` is now available. There is no other way to become an administrator.

## 6. Continuous integration

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests:

- **web:** `npm ci`, lint, typecheck, unit tests, integration tests (embedded PostgreSQL 17 with all migrations), production build
- **ml:** pytest
- **e2e:** local database + seeded demo data + ML service + production build, then the Playwright journeys

It uses only throw-away local secrets generated by `npm run setup` and needs no repository secrets. The workflow has not yet been run on GitHub; check the first run after pushing.

## 7. Verify the deployment

Only call the app "deployed" once all of these pass on the production URL:

- [ ] `GET /api/health` returns 200 with `database.ok: true` and `mlService.ok: true`. With `Authorization: Bearer $CRON_SECRET` it also shows `integrations.authProvider: "supabase"` and `integrations.storageProvider: "supabase"` (the public response omits configuration)
- [ ] The Render service refuses to start without `ML_API_KEY` (check its logs once), and `Scheduled maintenance` runs in GitHub Actions
- [ ] The marketing pages load. `/app` and `/admin` redirect to `/login` when signed out
- [ ] Sign-up sends a confirmation email, and the link lands on `/onboarding`
- [ ] Password reset email → `/reset-password` → log in with the new password
- [ ] A new business and a new recipient complete onboarding and show "Pending verification"
- [ ] The administrator verifies both from `/admin/organizations`
- [ ] The business creates a listing **with a photo**, and the photo displays (signed Storage URL)
- [ ] The recipient sees the listing in Matches, requests it, the business accepts, pickup is scheduled, and both confirm
- [ ] Analytics show the redistributed quantity once, and the audit log shows each step
- [ ] Forecasting: load or upload data and train. The result shows `engine: ml_service` (not the fallback)
- [ ] In Vercel → Cron Jobs, run the maintenance job manually and confirm it succeeds
- [ ] Response headers include `Content-Security-Policy` and `Strict-Transport-Security`

## Rollback

- **Web:** Vercel → Deployments → promote a previous deployment ("Instant Rollback").
- **ML service:** Render → the service → Events → redeploy a previous commit.
- **Database:** migrations are forward-only. Take a backup (Supabase → Database → Backups, or `pg_dump`) before applying new migrations to a project with real data.
