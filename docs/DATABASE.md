# Database

PostgreSQL 17 (Supabase in production, embedded PostgreSQL locally). The schema is defined only by the ordered migrations in [`supabase/migrations`](../supabase/migrations). There is no ORM schema to drift from.

| Migration | Contents |
| --- | --- |
| `…0100_foundation.sql` | Schemas `private` and `api`, food categories, profiles (+ sign-up trigger), organizations, members, verification, recipient capabilities, platform settings, audit log, notifications, rate-limit counters, session helpers |
| `…0200_food_operations.sql` | Listing status transitions, food listings (+ status history), images, demand datasets & observations, waste logs |
| `…0300_intelligence.sql` | Forecast models, model evaluations, forecasts, match recommendations |
| `…0400_redistribution.sql` | Offers, donation transitions, donations, pickup events, handover confirmations, impact records, reported issues |
| `…0500_security.sql` | Row Level Security policies, directory views, revoke-all and column-level grants |
| `…0600_workflows.sql` | `api.*` workflow functions, eligibility checks, maintenance |
| `…0700_storage.sql` | Private `listing-images` bucket (only when Supabase Storage exists) |
| `…0800_forecast_artifacts.sql` | Backtest points, overproduction patterns and model source on forecast models |
| `…0900_hardening.sql` | Demo isolation; capacity counts only open or received-today donations; maintenance closes abandoned donations; suspension cancels pickups; re-verification after identity changes; organization types match the role; `organization_names` view; `is_synthetic` follows `source`; 4-photo limit; revocable local sessions |
| `…1000_waste_disposal.sql` | `waste_logs.disposal_route`: where discarded food went (animal feed, compost, anaerobic digestion, incineration, landfill, drain, not recorded), with a check constraint and column grants |

Apply them with `npm run db:migrate`. It uses `MIGRATE_DATABASE_URL` or `DATABASE_URL` and records applied files in `supabase_migrations.schema_migrations`, the same table the Supabase CLI uses. The local shim (`supabase/local/000_supabase_shim.sql`) is applied only when the target has no `auth` schema, so it never touches a real Supabase project.

## Entity relationships

```mermaid
erDiagram
  auth_users ||--|| profiles : "1:1 (trigger)"
  profiles ||--o| organization_members : "member of (one org)"
  organizations ||--o{ organization_members : has
  organizations ||--o| recipient_capabilities : "recipients only"
  organizations ||--o{ organization_verification : "review history"
  organizations ||--o{ food_listings : "business lists"
  food_listings ||--o{ food_images : has
  food_listings ||--o{ listing_status_history : records
  food_listings ||--o| food_listings : "parent (partial split)"
  food_listings ||--o{ donation_offers : "offers/requests"
  food_listings ||--o| donations : "one live donation"
  donation_offers ||--o| donations : "accepted into"
  donations ||--o{ pickup_events : has
  donations ||--o{ handover_confirmations : "business + recipient"
  donations ||--o| impact_records : "exactly one when completed"
  organizations ||--o{ demand_datasets : uploads
  demand_datasets ||--o{ demand_observations : contains
  organizations ||--o{ waste_logs : records
  organizations ||--o{ forecast_models : trains
  forecast_models ||--o{ model_evaluations : "per algorithm"
  forecast_models ||--o{ forecasts : produces
  food_listings ||--o{ match_recommendations : "ranked recipients"
  organizations ||--o{ notifications : receives
  organizations ||--o{ reported_issues : reports
```

## Tables

| Table | Purpose | Key constraints |
| --- | --- | --- |
| `profiles` | One row per auth user: name, email, `is_platform_admin` | Created by trigger on `auth.users`; users may update only `full_name`; admin flag is never user-writable |
| `organizations` | Businesses and recipients: type, contact, address, optional coordinates, time zone, `status` (pending/verified/rejected/suspended), `is_demo` | `kind` and `status` immutable for users; time zone validated |
| `organization_members` | User ↔ organization with role (owner/manager/staff) | `unique(user_id)`: one organization per user |
| `organization_verification` | Review history (status, notes, reviewer) | Written only by `api.admin_set_organization_status` |
| `recipient_capabilities` | Capacity (kg/portions per day), accepted/preferred categories, dietary needs, excluded allergens, storage equipment, pickup radius, days and hours | Preferred ⊆ accepted; capacity > 0 in at least one unit |
| `food_categories` | Reference list of categories | Read-only |
| `food_listings` | Surplus food: quantity, unit, portions, prepared/available/deadline times, storage, dietary tags, allergens (+ confirmation), pickup address, status, `parent_listing_id`, `ai_assisted`, `is_demo` | Deadline > available-from; status changes validated by trigger against `private.listing_status_transitions` |
| `listing_status_history` | Every status change with actor and reason | Written by trigger |
| `food_images` | Storage path, MIME type, size per listing image | Max 4 per listing (service), 5 MB, JPEG/PNG/WebP |
| `demand_datasets` | Uploaded/entered demand data sets (source, synthetic flag, row count) | |
| `demand_observations` | Daily prepared/served/discarded per menu item, customers, holiday/event | `unique(org, date, lower(menu_item))`; served ≤ prepared |
| `waste_logs` | Discarded food per day with reason and destination (`disposal_route`); edits audited | served + discarded ≤ prepared; destination from a fixed list, default `not_recorded` |
| `forecast_models` | One row per training run: engine, selected algorithm and reason, data range, fingerprint, synthetic flag, warnings, backtest, patterns | |
| `model_evaluations` | MAE, RMSE, WAPE and train/test sizes per candidate algorithm | `unique(model, algorithm)` |
| `forecasts` | Per item/date forecast, interval, recommended preparation, usual preparation | |
| `match_recommendations` | Snapshot of scores and components shown when an offer was made | |
| `donation_offers` | Offer (business→recipient) or request (recipient→business): quantity, status, expiry, match score | Pending offers expire via maintenance |
| `donations` | Accepted allocation: quantity, status, pickup time, timestamps | Unique partial index: one live donation per listing |
| `pickup_events` | Scheduling and rescheduling history | |
| `handover_confirmations` | Business and recipient confirmations with quantity and note | One per side per donation |
| `impact_records` | Verified redistributed quantity (lower of both confirmations), discrepancy, kg/portions | `unique(donation_id)`: no double counting |
| `reported_issues` | Safety, no-show, discrepancy, content, account, technical reports | Status managed by admins only |
| `notifications` | In-app notifications per organization (optionally per user) | Users may only mark their own as read |
| `audit_logs` | Actor, organization, action, entity, old/new data | Written by triggers and workflow functions; not user-writable |
| `platform_settings` | `match_weights`, `offer_expiry_hours` | Admin-only updates, audited |
| `private.rate_limits` | Fixed-window counters per key | Not exposed |

## Row Level Security summary

RLS is enabled on every `public` table. End users get no table privileges by default (`revoke all`), and only the columns listed in explicit `GRANT`s are writable.

| Data | Who can read | Who can write directly |
| --- | --- | --- |
| Own profile | Self (admins: all) | Self: `full_name` only |
| Organization | Members; organizations it has a donation with (full record, incl. contact details); offer/request counterparties via `organization_names` (name, type, city only); verified organizations on the same side of the demo boundary via `organization_directory` (rounded coordinates); admins | Owners/managers: contact and profile fields only. Changing a verified organization's name, type or location returns it to review |
| Recipient capabilities | Members; businesses via `recipient_directory`; admins | Owners/managers of that recipient |
| Food listings & images | Owning business; verified recipients for open listings; counterparties of a donation; admins | Owning business: drafts and editable fields (status via `api.*` only) |
| Offers, donations, pickups, confirmations, impact | The two organizations involved; admins | None: `api.*` functions only |
| Demand data, waste logs, forecasts, models | Owning organization; admins | Owning organization (forecast runs persisted by the server) |
| Notifications | Own organization (and own user when targeted) | Mark as read only |
| Audit logs | Own organization's entries; admins | None |
| Reported issues | Reporter organization; admins | `api.report_issue`; admins via `api.admin_update_issue` |

## Workflow functions (`api` schema)

All of these are `SECURITY DEFINER` with a fixed `search_path`. Each checks the caller (`auth.uid()`), organization membership, verification status and the allowed transition, and locks the rows it changes.

`create_organization`, `publish_listing`, `cancel_listing`, `create_offer`, `create_request`, `respond_to_offer`, `withdraw_offer`, `schedule_pickup`, `confirm_handover`, `cancel_donation`, `report_issue`, `admin_set_organization_status`, `admin_cancel_listing`, `admin_cancel_donation`, `admin_update_issue`, `admin_update_setting`.

Helpers live in the `private` schema and are not executable by users: `hard_eligibility_violations`, `release_listing_if_idle`, `notify_org`, `notify_admins`, `rate_limit_hit`, `run_maintenance`, `audit_row_change`.

## Demo data

`npm run db:seed` (re-runnable) deletes everything belonging to `is_demo` organizations and recreates:

- Six demo organizations ("Demo Campus Dining Hall", "Demo Corner Bakery", "Demo Hostel Canteen" (pending verification), "Demo Community Kitchen", "Demo Night Shelter", "Demo Food Bank") in London
- About 18 weeks of **synthetic** demand history (630 observations, 5 menu items), waste logs, past donations and impact records
- Live activity created through the real `api.*` functions (open listings, pending offers, a scheduled pickup, an open report)
- A Predict AI run on the synthetic data

All demo rows are flagged `is_demo` (listings and waste logs inherit it from their organization), and the UI labels them as synthetic everywhere. Demo and real organizations never see or exchange each other's food: RLS, the directory views and `private.hard_eligibility_violations` all enforce it. Demo accounts are never administrators. The optional administrator account comes from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`, which are never shown on the login page.
