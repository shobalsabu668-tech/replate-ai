# Product requirements: REPLATE AI

**Tagline:** Waste less. Rescue more. Measure everything.
**Event:** Arbiter Hacks V1, Theme Track: *Rethinking Waste*
**Status:** working prototype (local), deployment-ready configuration, synthetic demo data

## 1. Problem

Food-service operators (canteens, campus dining halls, hostels, bakeries, caterers, restaurants) waste food in three ways:

1. **Overproduction.** Kitchens prepare by habit plus a "just in case" margin, because running out feels worse than throwing food away.
2. **Surplus that never reaches people.** Edible surplus is binned because finding a recipient that can take *this* food, in *this* quantity, before *this* deadline, is slow and manual.
3. **Unmeasured outcomes.** Waste and donation figures are estimated or double counted, so nobody can tell whether an intervention worked.

Recipient organizations (community kitchens, shelters, food banks, NGOs) have the opposite problem. They receive offers they cannot use: wrong category, no refrigeration, outside pickup hours, or more than they can store.

## 2. Users

| Persona | Goal | Pain today |
| --- | --- | --- |
| **Kitchen / operations manager** at a food business | Prepare the right amount, and give away what's left quickly and safely | No forecasting beyond gut feel; calling around for recipients; no record of what happened |
| **Coordinator** at a recipient organization | Receive food they can actually use, within capacity and opening hours | Unsuitable offers, missed pickups, no history for reporting |
| **Platform administrator** | Keep the network trustworthy | No way to verify organizations, investigate reports or audit activity |

## 3. Goals and non-goals

**Goals**
- G1. Reduce overproduction with per-item demand forecasts and recommended preparation quantities.
- G2. Get surplus to a *suitable* recipient before its deadline, with explainable matching.
- G3. Make every reported number trustworthy: fixed definitions, dual confirmation, no double counting, estimates kept apart from verified results.
- G4. Protect organizations' operational data with organization-scoped access enforced by the database.

**Non-goals**
- Certifying food safety or freshness. That remains the donating organization's responsibility.
- Logistics: routing, drivers, vehicle tracking.
- Payments, marketplaces or selling surplus.
- Carbon or greenhouse-gas accounting (not reported without a documented emissions factor).
- Consumer-facing features.

## 4. Scope and requirements

### 4.1 Accounts, organizations and roles
- R1. Email and password sign-up, login, logout, password reset. Sessions persist. Protected routes redirect signed-out users.
- R2. Onboarding asks the user to choose **Food business** or **Recipient organization** and collects organization details. Recipients also give capacity (kg/portions per day), accepted and preferred categories, dietary requirements, excluded allergens, storage equipment, pickup radius, days and hours.
- R3. New organizations are **pending verification**, and the UI shows this. Unverified businesses cannot publish, and unverified recipients cannot see or accept listings.
- R4. Users cannot change their organization's kind or status, or grant themselves administrator rights. Administrators are provisioned only through a trusted command-line step.

### 4.2 Surplus listings
- R5. A business can create a listing with title, description, category, quantity and unit (kg/g/portions), approximate portions, preparation time, available-from time, collection deadline, storage requirement, dietary tags, allergens, ingredients, pickup address/coordinates, instructions, tags and up to 4 photos (JPEG/PNG/WebP ≤ 5 MB).
- R6. Publishing requires explicit allergen confirmation and a handling attestation.
- R7. Listings follow nine states (Draft, Available, Reserved, Accepted, Pickup Scheduled, Handover Pending, Completed, Expired, Cancelled) with server-enforced transitions and a complete history.
- R8. Content edits are blocked once a recipient is engaged. Listings expire automatically at their deadline.

### 4.3 Predict AI
- R9. Businesses can upload demand history as CSV (template provided, row-level validation errors), enter it manually, or load a labelled synthetic dataset.
- R10. The system compares a historical-average baseline with Linear Regression and Random Forest on a time-ordered holdout and reports MAE, RMSE and WAPE. ML is used only when it beats the baseline.
- R11. It forecasts 1–7 days ahead per item, with an 80% range when enough held-out evidence exists, and recommends a preparation quantity at a chosen service level.
- R12. With insufficient history it says how much more is needed and shows no accuracy figures. Synthetic data is labelled wherever its results appear.

### 4.4 Classify AI
- R13. Suggests category, storage, dietary tags and *possible* allergens from the text, and from a photo when an AI provider is configured.
- R14. Suggestions are editable and never applied automatically. The system never infers safety or freshness.

### 4.5 Match AI
- R15. Hard eligibility (verification, category, dietary, allergens, storage, capacity, pickup window, radius) is applied before scoring. Ineligible pairs are never scored, and their reasons are shown.
- R16. Eligible pairs are scored S = 0.30·Capacity + 0.25·Urgency + 0.20·Distance + 0.15·Category fit + 0.10·Handling, with every component and plain-language reasons shown. Missing coordinates are never guessed.
- R17. Administrators can adjust the weights (they must sum to 1, and changes are audited).

### 4.6 Redistribution
- R18. Businesses send offers and recipients send requests. Offers expire if unanswered.
- R19. Acceptance is atomic: only one recipient can win a listing. Partial acceptance relists the remainder.
- R20. Pickup scheduling, then **dual confirmation**: the business confirms the handover and the recipient confirms receipt. The donation completes only when both have confirmed.
- R21. Either party can cancel before completion with a reason, and anyone involved can report an issue.

### 4.7 Impact analytics and waste logs
- R22. Businesses see listed, accepted, collected, redistributed (verified), expired and recorded-waste figures for a chosen period, with charts that each have a table view.
- R23. Definitions are fixed and published (`/impact`). Redistributed counts only completed donations, using the lower confirmed quantity, once. Estimates are labelled and never added to verified totals.
- R24. Businesses log discarded food daily with a reason and where it went (animal feed, compost, anaerobic digestion, incineration, landfill, drain). Edits are kept in an audit trail, and period comparisons need at least 7 logged days per period.
- R24a. Businesses see the food recovery hierarchy for a period: prevented (estimate), redistributed (verified), recovered (animal feed, compost, digestion) and disposed, plus the share of surplus kept from disposal. Logs without a destination are excluded from rates, never guessed.

### 4.8 AI Analyst
- R25. Users ask questions in natural language and get answers from allow-listed, read-only, organization-scoped queries, with sources (tool, date range, record count).
- R26. It works without an API key (deterministic mode). With a key it uses the Claude API. It never runs arbitrary SQL.

### 4.9 Administration and notifications
- R27. Admin area: overview, organization verification (approve, reject, suspend, reinstate), listing and donation oversight (cancel with reason), issue reports, audit logs, platform settings.
- R28. In-app notifications for offers, requests, acceptances, pickups, confirmations, expiries, cancellations and verification decisions.

### 4.10 Quality requirements
- Q1. Accessible (semantic HTML, labels, keyboard focus, colour contrast, reduced motion) and responsive at 1440 / 1024 / 768 / 390 px.
- Q2. Loading, empty and error states on every page. No success message unless the change was saved.
- Q3. Security as described in [SECURITY.md](SECURITY.md): RLS on every table, server-side validation, rate limiting, audit logging, no secrets in the browser.

## 5. Success measures (to be measured in a pilot, not claimed)

No pilot has been run and no real-world results exist. In a pilot, success would be measured as:

| Measure | Definition | Source |
| --- | --- | --- |
| Verified redistribution | kg and portions of completed, dual-confirmed donations per week | `impact_records` |
| Rescue rate | Redistributed ÷ listed (by unit) | analytics |
| Expiry rate | Expired or unclaimed ÷ listed | analytics |
| Time to acceptance | Median time from publish to acceptance | listing history |
| Recorded waste trend | Per-day recorded waste vs baseline period (≥ 7 logged days each, observational) | `waste_logs` |
| Forecast quality on real data | Held-out WAPE vs the baseline, and out-of-sample tracking | `model_evaluations`, `forecasts` |

## 6. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Unsafe food is donated | Safety stays with the donor and is stated in the UI; allergen confirmation and handling attestation are required; issue reporting goes to administrators |
| Over-trusting AI | Suggestions are editable; ML is used only when it beats the baseline; uncertainty is shown; estimates are labelled |
| Inflated impact | Dual confirmation, one impact record per donation, fixed public definitions |
| Data exposure between organizations | Database-enforced RLS and tested isolation |
| Fake organizations | Verification by administrators before any publishing or receiving |

## 7. Future work

Recipient-side capacity planning, recurring pickups, SMS/email notifications, realtime updates, multi-site organizations, MFA, map views, an integration with point-of-sale data for demand history, and evaluation on real (consented) kitchen data.
