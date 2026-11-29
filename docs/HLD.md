# High-level design

This document describes how REPLATE AI behaves: its modules, state machines, algorithms and failure handling. For how the components connect, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Modules

| Module | What it does | Main code |
| --- | --- | --- |
| Accounts & organizations | Sign-up, sign-in, password reset, onboarding with a role (business or recipient), verification by administrators | `lib/auth/*`, `app/actions/auth.ts`, `app/actions/organization.ts`, `api.create_organization` |
| Surplus listings | Create/edit/publish/cancel listings with photos, allergens, storage and pickup window | `services/listings.ts`, `api.publish_listing`, `api.cancel_listing` |
| **Predict AI** | Demand forecasting per menu item and recommended preparation quantity | `services/ml-api`, `services/forecasting.ts`, `services/demand.ts` |
| **Classify AI** | Editable suggestions for category, storage, dietary tags and possible allergens, from text rules or (optionally) a photo | `lib/domain/classify/rules.ts`, `services/classify.ts` |
| **Match AI** | Hard eligibility filters, then a weighted, explained score for each recipient–listing pair | `lib/domain/matching/*`, `services/matching.ts` |
| Redistribution | Offers/requests, atomic acceptance, partial acceptance, pickup scheduling, dual confirmation, cancellation, issue reports | `services/donations.ts`, `api.*` workflow functions |
| Impact analytics | Listed, accepted, collected, redistributed, expired and recorded-waste metrics with fixed definitions | `lib/domain/impact.ts`, `services/analytics.ts` |
| Waste logs | Daily records of discarded food with reasons, where it went (animal feed, compost, anaerobic digestion, incineration, landfill, drain) and edit history | `services/waste.ts` |
| AI Analyst | Natural-language questions answered only from allow-listed, read-only, organization-scoped queries | `services/assistant/*` |
| Administration | Verification queue, listing and donation oversight, reports, audit log, platform settings | `services/admin.ts`, `app/admin/*`, `api.admin_*` |
| Notifications | In-app notifications for offers, acceptances, pickups, confirmations, expiry, verification | `private.notify_org`, `services/notifications.ts` |

## Listing lifecycle

Transitions are enforced by a database trigger against `private.listing_status_transitions`. The client cannot set `status` directly (column grants), so every change goes through a workflow function and is recorded in `listing_status_history`.

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> available: publish (allergens + handling attestation confirmed)
  draft --> cancelled
  available --> reserved: pending offer/request
  available --> accepted: offer accepted
  available --> expired: deadline passes
  available --> cancelled
  reserved --> available: offers declined / withdrawn / expired
  reserved --> accepted
  reserved --> expired
  reserved --> cancelled
  accepted --> pickup_scheduled
  accepted --> available: donation cancelled before pickup
  accepted --> expired
  accepted --> cancelled
  pickup_scheduled --> handover_pending: one side confirms handover
  pickup_scheduled --> available: donation cancelled
  pickup_scheduled --> expired
  pickup_scheduled --> cancelled
  handover_pending --> completed: both sides confirm
  handover_pending --> cancelled
  completed --> [*]
  expired --> [*]
  cancelled --> [*]
```

## Donation lifecycle and dual confirmation

```mermaid
stateDiagram-v2
  [*] --> accepted: api.respond_to_offer (accept)
  accepted --> pickup_scheduled: api.schedule_pickup
  pickup_scheduled --> handover_pending: first api.confirm_handover
  handover_pending --> completed: second api.confirm_handover (other party)
  accepted --> cancelled
  pickup_scheduled --> cancelled
  handover_pending --> cancelled
  completed --> [*]
  cancelled --> [*]
```

- **Offer (business → recipient)** or **request (recipient → business)** creates a pending `donation_offers` row with an expiry (`platform_settings.offer_expiry_hours`). The listing becomes `reserved`.
- **Acceptance is atomic.** `api.respond_to_offer` locks the listing row (`FOR UPDATE`) and re-runs the hard eligibility checks (`private.hard_eligibility_violations`). It creates the donation, and a unique partial index allows only one live donation per listing. Of two concurrent acceptances, exactly one succeeds; the integration test `concurrent acceptance` proves this. Other pending offers on the listing are superseded.
- **Partial acceptance.** When a recipient accepts less than the listed quantity, the remainder is split into a new child listing (`parent_listing_id`) that stays available. The original listing is never allocated twice.
- **Dual confirmation.** The business confirms the quantity handed over and the recipient confirms the quantity received. The first confirmation moves the donation to `handover_pending`; the second completes it. Only then is **one** `impact_records` row created (unique per donation), recording the verified quantity: the lower of the two confirmed amounts, with any discrepancy kept. This rule makes double counting impossible.

## Match AI

1. **Hard eligibility.** Any failure makes the pair ineligible. It is never scored, and the reasons are shown.
   - Recipient organization verified; listing open; deadline not passed
   - Category accepted; required dietary tags present; no excluded allergens; allergens confirmed by the business
   - Storage capability (refrigeration / freezer / hot-holding) matches the listing's requirement
   - Remaining receiving capacity today (in kg or portions), net of food still on its way (live donations whose collection window is open) and food received today. Acceptance re-checks every rule, including the quantity against remaining capacity
   - A pickup is possible within the recipient's pickup days/hours before the deadline (time-zone aware)
   - Within the recipient's pickup radius, when both locations have coordinates
2. **Score.** Every component is normalised to [0, 1]:
   - **C** capacity = remaining capacity ÷ listed quantity
   - **U** urgency = 1 − (wait until earliest feasible pickup ÷ time left until the deadline)
   - **D** distance = 1 − distance ÷ pickup radius (haversine, approximate)
   - **T** category fit = 1 when preferred (or no preferences), 0.6 when accepted but not preferred
   - **H** handling = 1, or 0.6 when chilled/frozen food would travel without refrigerated transport
3. **S = 0.30·C + 0.25·U + 0.20·D + 0.15·T + 0.10·H.** Administrators can change the weights (they must sum to 1, and every change is audited). If distance cannot be computed because coordinates are missing, D is excluded and the remaining weights are re-normalised. The UI says so, and no distance is invented.
4. **Explanations.** Each recommendation lists plain-language reasons ("Can collect now — within their pickup hours", "≈1.8 km away (approximate) of a 10 km pickup radius") and shows every component value.

Recipients see only listings they are eligible for by default (they can choose to view ineligible ones with reasons). Businesses see ranked recipients for each listing. Coordinates shown to other organizations are rounded (≈1 km) by the `organization_directory` and `recipient_directory` views.

## Predict AI (forecasting)

```mermaid
flowchart LR
  CSV[CSV upload or manual entry<br/>validated in the web app] --> OBS[(demand_observations)]
  OBS --> REQ[POST /v1/forecasts/run<br/>observations + horizon + service level]
  REQ --> FE[Leakage-free features<br/>all lags ≥ 7 days]
  FE --> SPLIT[Time-ordered holdout<br/>last max 14, 20% feature-ready dates]
  SPLIT --> CAND[Baseline · Linear Regression · Random Forest]
  CAND --> SEL[Select: ML only if MAE ≥ 1% better than baseline]
  SEL --> FC[Forecast next 1–7 days<br/>+ conformal interval + buffer]
  FC --> PERSIST[(forecast_models · model_evaluations · forecasts)]
```

- **Features** for target date *t* use only observations dated *t − 7* or earlier: same-weekday lags (7, 14 days), the 4-week same-weekday mean, a 7-day rolling mean ending 7 days before *t*, the item's mean to date, weekday, menu item, holiday/event flags and a trend term. Expected customers are used only when ≥ 80% of rows have them. With this design, forecasts up to 7 days ahead never need recursive predictions.
- **Scale-free ML target.** The pooled models learn demand relative to each item's level (`item_mean_lag7`), so small items (15 kg of soup) are forecast as well as large ones (100 portions of curry).
- **Evaluation thresholds.** At least 21 feature-ready dates are needed to evaluate anything, and 42 to train ML models. Below that, the transparent historical-average baseline is used and the UI says why. Held-out days are scored with forecast-time information only (no advance knowledge of the day's customers, holidays or events), exactly as real forecasts are made.
- **Metrics.** MAE, RMSE and WAPE on held-out days (see [ML_MODEL_CARD.md](ML_MODEL_CARD.md)). No "confidence" or "accuracy %" is shown beyond these.
- **Uncertainty.** The 80% interval uses per-item split-conformal quantiles of held-out residuals (finite-sample order statistics, so the stated coverage holds with ~20 residuals), needing ≥ 14 residuals. Without them, no interval is shown.
- **Recommended preparation** = forecast + the conformal residual quantile at the chosen service level (50–95%), rounded up to the unit. "Estimated avoidable overproduction" compares this with the usual preparation and is always labelled an estimate.
- **Fallback.** If the ML service is unreachable, the web app computes the same historical-average baseline itself and records `engine = fallback_baseline`.
- **Out-of-sample tracking.** Earlier forecasts are compared with demand recorded later and shown separately from the training holdout.
- **Walk-forward backtest** (`npm run ml:backtest`). Replays the whole pipeline at weekly origins using only data up to each origin, and compares the recommendations with what the kitchen actually prepared, including against true demand on the synthetic dataset. Results are in the [model card](ML_MODEL_CARD.md#walk-forward-backtest).

## Classify AI

- **Text rules** (always available) suggest category, storage, dietary tags and *possible* allergens from the title and description.
- **Photo suggestions** (only with `ANTHROPIC_API_KEY`) use Claude vision with a strict JSON schema. The image is validated by magic bytes, ≤ 5 MB, JPEG/PNG/WebP.
- Every suggestion appears as an editable chip. Nothing is applied without the user's action, listings record `ai_assisted`, and the user must still confirm allergens and the handling attestation. The system never infers freshness or safety, and the UI says so.

## AI Analyst

- Ten allow-listed read-only tools: `waste_by_category`, `waste_destinations`, `redistribution_summary`, `surplus_by_weekday`, `upcoming_deadlines`, `forecast_for_date`, `unmatched_listings`, `overproduction_insights`, `donation_status_summary`, `available_matches`. Each tool runs under `withUser()`, so RLS scopes it to the caller's organization. Each takes typed, bounded arguments, and the model never writes SQL.
- **LLM mode** (when `ANTHROPIC_API_KEY` is set): the Claude Messages API with strict tool schemas and at most 5 tool rounds. A refusal stop reason is handled.
- **Deterministic mode** (default): rule-based routing to the same tools and templated answers. The UI shows which mode is active.
- Every answer lists the tools used, their date ranges and record counts, and flags synthetic data.

## Impact metrics

Definitions live in one place (`lib/domain/impact.ts`) and are shown on `/impact`:

| Metric | Basis | Definition (summary) |
| --- | --- | --- |
| Listed food | recorded | Quantity published as available surplus |
| Accepted food | recorded | Quantity in donations accepted by a recipient |
| Collected food | recorded | Quantity in donations that reached handover |
| Redistributed food | **verified** | Completed donations only, with the lower of the two confirmed quantities |
| Expired or unclaimed | recorded | Listings that reached their deadline without completion |
| Recorded food waste | recorded | Sum of waste logs |
| Diverted from disposal | recorded | Waste sent to animal feed, compost or anaerobic digestion, as a share of waste with a known destination |
| Surplus kept from disposal | recorded | Verified redistribution plus diverted waste, as a share of those plus disposed waste (the food recovery hierarchy view) |
| Estimated avoidable overproduction | estimated | Usual preparation minus recommended preparation; never added to verified totals |
| Observed change in recorded waste | observed | Per-day waste between two periods, only with ≥ 7 logged days in each; not causal |

Mass and portions are reported side by side. Grams convert to kilograms; portions are never converted to weight. No greenhouse-gas figures are reported.

## Scheduled maintenance

`private.run_maintenance()` expires pending offers past `expires_at`, expires listings past their deadline (releasing reservations), closes donations nobody completed (no confirmation 24 hours after the deadline, or only one confirmation 7 days after it, never counted as redistributed) and creates notifications. It runs:

- opportunistically after app and admin page loads and after every notification poll (each open tab polls every 30 s), throttled to once per 60 s per instance and guarded by an advisory lock,
- every 15 minutes from the `Scheduled maintenance` GitHub Actions workflow once `APP_URL` and `CRON_SECRET` are configured, and
- from Vercel Cron (`/api/cron/maintenance`, `Authorization: Bearer CRON_SECRET`), daily on the Hobby plan.

Read paths also treat a passed deadline as closed, so correctness does not depend on the job's timing.

## Time zones and units

- Every organization has an IANA time zone. Pickup windows, "today's" capacity and dates in the UI use the organization's local time. `datetime-local` form values are converted on the server with `zonedWallTimeToUtc`.
- Units: kilograms, grams and portions. Grams convert to kilograms exactly. Portions are never converted to weight, so kg-based capacity applies to kg/g listings and portion-based capacity to portion listings.

## Error handling

- Server actions return `{ ok, data | error, fieldErrors }`. A user never sees a success message unless the database write committed.
- Database errors are mapped to user-facing messages (`lib/errors.ts`). For example, a lost acceptance race becomes "This listing has already been accepted".
- Route segments have `error.tsx` / `loading.tsx` / `not-found.tsx`. Logs are JSON with secrets redacted.
