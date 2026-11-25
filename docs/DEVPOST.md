# Devpost submission: REPLATE AI

**Tagline:** Waste less. Rescue more. Measure everything.

## Theme Track: Rethinking Waste

REPLATE AI rethinks food waste as three problems that need different tools. The first is **preventing** surplus: it forecasts demand per menu item and recommends how much to prepare. The second is **rescuing** what remains: it matches each surplus listing only with recipient organizations that can actually use it (the right category, storage, capacity and pickup hours, before the deadline) and explains every match. The third is **measuring** honestly: food counts as redistributed only when both the giver and the receiver confirm the handover, it is counted once, and estimates never mix with verified results. Instead of a feel-good dashboard, kitchens get a closed loop: prepare less, give away the rest, and see what changed.

## Inspiration

Most food-waste tools stop at "post your leftovers". In practice kitchens over-prepare by habit, shelters receive food they can't refrigerate or collect in time, and nobody trusts the numbers afterwards. We wanted something that tackles the cause (overproduction), makes redistribution reliable, and reports only what can be verified.

## What it does

- **Predict AI** learns each menu item's demand from the kitchen's own history (CSV upload or manual entry). It compares a transparent baseline with Linear Regression and Random Forest on days the models never saw, and recommends a preparation quantity with a safety buffer sized from real forecast errors. When there isn't enough history, it says so instead of showing made-up accuracy.
- **Classify AI** suggests category, storage needs and *possible* allergens for a surplus listing, from the description or (with an API key) a photo. Suggestions are editable and never applied automatically. It never judges whether food is safe.
- **Match AI** first applies hard rules (verified organization, category, dietary needs, excluded allergens, refrigeration/freezer/hot-holding, today's remaining capacity, pickup hours, pickup radius). It then ranks eligible recipients with a published formula, S = 0.30·Capacity + 0.25·Urgency + 0.20·Distance + 0.15·Category fit + 0.10·Handling, and shows the reasons for each recommendation.
- **Redistribution workflow:** offers and requests, atomic acceptance (only one recipient can win), partial acceptance that relists the remainder, pickup scheduling, and **dual confirmation** before anything counts.
- **Impact analytics** with fixed definitions: listed ≠ accepted ≠ collected ≠ redistributed. Expired food and recorded waste are tracked, and every chart has a table view.
- **AI Analyst** answers questions such as "Which weekdays have the greatest surplus?" using only read-only, allow-listed queries scoped to the user's organization, and cites its sources. It works without an API key in a deterministic mode, or with the Claude API.
- **Administration:** organization verification, oversight of listings and donations, issue reports, a full audit log and adjustable matching weights.

## How we built it

- **Web:** Next.js 16 (App Router, server actions), React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Recharts, React Hook Form + Zod, Motion.
- **Data and security:** PostgreSQL (Supabase) with Row Level Security on every table, column-level grants, and `SECURITY DEFINER` workflow functions that lock rows and enforce state machines. The web server runs each request as the `authenticated` role with the user's JWT claims, so the database is the final authority on access.
- **ML service:** Python FastAPI with scikit-learn, pandas, NumPy and joblib. Features are leakage-free (every lag ≥ 7 days), evaluation uses a time-ordered holdout, and uncertainty comes from empirical residual quantiles.
- **AI:** Claude API (optional) for the analyst, with strict tool schemas, and for photo suggestions with structured output.
- **Testing:** Vitest unit and integration tests against a real embedded PostgreSQL 17 with every migration applied, pytest for the ML service, Playwright end-to-end journeys, and responsive screenshot checks.
- **Deployment configuration:** Vercel (web + cron), Render (ML service, Docker), Supabase, GitHub Actions CI.

## Challenges we ran into

- **Making acceptance concurrency-safe.** Two recipients accepting the same tray at the same moment must not both win. We moved the workflow into database functions with row locks and a unique "one live donation per listing" index, and wrote a test that fires both acceptances simultaneously.
- **Honest forecasting.** It is easy to leak future information into features or to quote a flattering accuracy. We restricted every feature to data at least a week old, evaluated only on held-out recent days, and made the model earn its place against a simple baseline.
- **Running everything without cloud credentials.** We built adapters (Supabase Auth/Storage vs a clearly labelled local alternative) and an embedded Postgres with a Supabase-compatible shim, so the full stack, including RLS, runs and is tested locally.

## Accomplishments we're proud of

- A complete, working loop from forecast to listing, match, acceptance, pickup, dual confirmation and verified impact.
- Security enforced by the database and tested: cross-organization isolation, IDOR attempts, privilege escalation, anonymous access and concurrent acceptance.
- On our **synthetic** demo dataset, the selected Random Forest had a held-out WAPE of 10.1% vs 12.5% for the baseline. We report this only as evidence that the pipeline works, **not** as real-world accuracy.
- 136 web unit/integration tests, 22 ML tests and 9 end-to-end journeys passing locally.

## What we learned

Trust is the product. Explaining *why* a recipient matches, showing *why* a model was chosen, and refusing to count food until both sides confirm matter more than any single model's accuracy.

## What's next

- Pilot with a real kitchen and recipient partners, and evaluate forecasting on real (consented) data.
- Email/SMS notifications, recurring pickups and realtime updates.
- Multi-site organizations and MFA.

## Built with

`nextjs` `react` `typescript` `tailwindcss` `shadcn-ui` `recharts` `zod` `postgresql` `supabase` `python` `fastapi` `scikit-learn` `pandas` `numpy` `claude-api` `vitest` `playwright` `pytest` `vercel` `render` `github-actions`

## Honesty notes for judges

- All data in the demo is **synthetic** and labelled as such in the app.
- No pilots, partnerships or real-world impact are claimed.
- No greenhouse-gas or carbon figures are reported.
- Deployment status: see the repository README. A live URL is listed there only once it has been deployed and verified.
