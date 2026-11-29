# Demo script (about 5 minutes)

A live walkthrough for presenting REPLATE AI to judges. The recorded three-minute video follows the same story; see [DEMO_VIDEO.md](DEMO_VIDEO.md). Everything shown is **synthetic demo data**, and the app labels it that way on every page. Say so out loud once at the start.

## Before you start

1. Reset the demo so times and deadlines are fresh, because the seed shifts the data to end "yesterday":
   ```bash
   npm run db:seed          # local; see DEPLOYMENT.md §4 for a hosted database
   ```
   For a completely clean local database (this removes accounts created during testing): `npm run db:reset && npm run db:seed`.
2. Start everything: `npm run dev` (database, ML service and web app), or use the deployed URL once it has been verified.
3. If the ML service runs on Render's free plan, open its `/health` URL a minute before you start to wake it up.
4. Open three browser profiles or windows:
   - **Business:** `business.demo@replate.example`
   - **Recipient:** `recipient.demo@replate.example`
   - **Admin:** your administrator account (from `SEED_ADMIN_EMAIL` locally, or one granted with `admin:grant`)

   The demo password is `DEMO_ACCOUNT_PASSWORD`. Set `SHOW_DEMO_CREDENTIALS=true` to show the demo logins on `/login`.

## 0:00 — The problem (landing page `/`)

> "Kitchens over-prepare because running out feels worse than throwing food away. Surplus that could feed people is binned because finding a recipient in time is hard. And waste numbers are often guessed, so nobody can tell whether anything improved."

Point at the hero ("Food deserves a future beyond the plate.") and the three steps: **Predict → Redistribute → Measure**. Open `/impact` briefly: "Every number has one definition. Verified results and estimates are kept apart, and we make no carbon claims."

## 0:45 — Predict AI: prepare less in the first place

**Business → Forecasting** (`/app/business/forecasts`)

- Point out the synthetic-data warning. The model was trained on 18 weeks of invented history.
- **Model evaluation:** baseline vs Linear Regression vs Random Forest on the most recent days the model never saw (MAE, RMSE, WAPE). "ML is only used if it beats the simple baseline by at least 1%. Here it does, on synthetic data."
- **Forecasts and preparation recommendations:** forecast, 80% range, recommended preparation and what the kitchen usually prepares. "The difference is estimated avoidable overproduction, always labelled an estimate."
- Optional: change the **Service level** to 90% and click **Train & forecast**. Recommendations go up, because the safety buffer is sized from real held-out errors.

## 1:45 — List surplus with Classify AI

**Business → Add Food** (`/app/business/surplus/new`)

- Type a title such as "Vegetable lasagne trays" and click **Suggest from text**. Category, storage and *possible* allergens appear as editable suggestions. "Nothing is applied automatically, and we never judge safety. The business must confirm allergens and the handling attestation before publishing."
- Fill the quantity and collection deadline, then **Publish to recipients**.
- On the listing page, show the **ranked recipients**: each has a Match score, the reasons ("Can collect now", "≈1.8 km away of a 10 km pickup radius") and the five components C/U/D/T/H. Ineligible recipients are listed with the reason, for example "Requires refrigerated storage". They are never scored.
- Click **Send offer** for the community kitchen.

## 2:45 — Recipient accepts and collects

**Recipient → Overview / Available food** (`/app/recipient/matches`)

- Show the filters and the score formula line. Every card explains *why* it matches this kitchen's capacity, pickup hours and equipment.
- Go to **Donations → Offers** (`/app/recipient/donations?tab=offers`) and click **Accept** on the new offer. "Acceptance is atomic in the database. If two recipients accept at the same moment, exactly one wins. We test that."
- On the donation page: **Schedule pickup**, then **Confirm collection** with the quantity received.

## 3:30 — Dual confirmation and honest impact

**Business → Donations →** the same donation

- The page shows that the recipient has already confirmed. Click **Confirm handover**.
- "Only now, with both sides confirmed, does it count as redistributed, and only once. If the quantities differ we record the lower one."
- **Business → Analytics:** listed vs accepted vs redistributed vs expired, each with its basis badge (Recorded / Verified / Estimated). Toggle a chart to its **table view**.

## 4:00 — Where the rest went

**Business → Waste Logs:** click **Record waste**, choose **Where it went → Compost**, and save. "The kitchen sees how much of its unavoidable waste was kept out of disposal." Then **Analytics → Food recovery hierarchy**: prevented (estimate), redistributed (verified), recovered and disposed, with the share of surplus kept from disposal.

## 4:15 — AI Analyst and admin

**Business → AI Analyst:** ask "How much of our waste was kept out of landfill?" or "Which weekdays have the greatest surplus?" The answer cites its sources (tool, date range, record count). "It can only call read-only, allow-listed queries scoped to this organization. It never writes SQL." The mode badge shows whether it is using the Claude API or the deterministic mode.

**Admin → Organizations:** "Demo Hostel Canteen" is pending verification. Unverified organizations can't publish or receive. Open **Audit logs** to show every step you just took.

## 4:45 — Close

> "REPLATE AI cuts waste at the source with forecasts, rescues what's left with explainable matching, and measures only what was verified. Waste less. Rescue more. Measure everything."

## If something goes wrong

| Symptom | Fix |
| --- | --- |
| Listings show "Collection deadline has passed" | Re-run `npm run db:seed` to refresh the times |
| Forecast shows "fallback baseline" | The ML service is asleep or down. Wake it with `/health` and click **Train & forecast** again |
| "Too many requests" on sign-up | The rate limiter is working. Wait, or use the demo accounts |
| No photo suggestions | Expected without `ANTHROPIC_API_KEY`. Use **Suggest from text** |
