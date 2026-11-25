-- =============================================================================
-- REPLATE AI — 0500 Security: Row Level Security, privileges and directory views
-- =============================================================================
-- Model:
--   * Every table in `public` has RLS enabled.
--   * Supabase grants anon/authenticated broad default privileges; we revoke
--     them all and grant back only what each role needs, column by column for
--     writable tables, so privileged columns (status, kind, is_platform_admin,
--     is_demo …) can never be written by an end-user session.
--   * Cross-organisation workflows are only possible through the SECURITY
--     DEFINER functions in the `api` schema, which re-check authorisation.
--   * `anon` gets nothing except the food category reference list.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Enable RLS everywhere
-- -----------------------------------------------------------------------------
alter table public.food_categories enable row level security;
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_verification enable row level security;
alter table public.recipient_capabilities enable row level security;
alter table public.platform_settings enable row level security;
alter table public.audit_logs enable row level security;
alter table public.notifications enable row level security;
alter table public.food_listings enable row level security;
alter table public.listing_status_history enable row level security;
alter table public.food_images enable row level security;
alter table public.demand_datasets enable row level security;
alter table public.demand_observations enable row level security;
alter table public.waste_logs enable row level security;
alter table public.forecast_models enable row level security;
alter table public.model_evaluations enable row level security;
alter table public.forecasts enable row level security;
alter table public.match_recommendations enable row level security;
alter table public.donation_offers enable row level security;
alter table public.donations enable row level security;
alter table public.pickup_events enable row level security;
alter table public.handover_confirmations enable row level security;
alter table public.impact_records enable row level security;
alter table public.reported_issues enable row level security;

-- -----------------------------------------------------------------------------
-- Policies. `(select fn())` wrappers let Postgres evaluate session helpers once
-- per statement instead of once per row.
-- -----------------------------------------------------------------------------

-- Reference data
create policy food_categories_read on public.food_categories
  for select to anon, authenticated using (true);

-- Profiles
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()) or private.shares_org(id));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Organisations
create policy organizations_select on public.organizations
  for select to authenticated
  using (
    id = (select private.current_org_id())
    or (select private.is_admin())
    or private.is_counterparty(id)
  );

create policy organizations_update_own on public.organizations
  for update to authenticated
  using (id = (select private.current_org_id()) and (select private.current_member_role()) in ('owner', 'manager'))
  with check (id = (select private.current_org_id()));

create policy organization_members_select on public.organization_members
  for select to authenticated
  using (organization_id = (select private.current_org_id()) or (select private.is_admin()));

create policy organization_verification_select on public.organization_verification
  for select to authenticated
  using (organization_id = (select private.current_org_id()) or (select private.is_admin()));

create policy recipient_capabilities_select on public.recipient_capabilities
  for select to authenticated
  using (organization_id = (select private.current_org_id()) or (select private.is_admin()));

create policy recipient_capabilities_update_own on public.recipient_capabilities
  for update to authenticated
  using (organization_id = (select private.current_org_id()) and (select private.current_member_role()) in ('owner', 'manager'))
  with check (organization_id = (select private.current_org_id()));

-- Platform settings are transparent to every signed-in user (e.g. match weights).
create policy platform_settings_select on public.platform_settings
  for select to authenticated using (true);

-- Audit log: an organisation sees entries about itself; admins see everything.
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    (select private.is_admin())
    or organization_id = (select private.current_org_id())
    or counterparty_org_id = (select private.current_org_id())
  );

-- Notifications belong to a single user.
create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Food listings
create policy food_listings_select on public.food_listings
  for select to authenticated
  using (
    organization_id = (select private.current_org_id())
    or (select private.is_admin())
    or (
      -- verified recipients can discover open listings from verified businesses
      status in ('available', 'reserved')
      and collection_deadline > now()
      and (select private.current_org_kind()) = 'recipient'
      and (select private.current_org_status()) = 'verified'
      and private.org_status(organization_id) = 'verified'
    )
    or private.listing_involves_current_org(id)
  );

create policy food_listings_insert_own on public.food_listings
  for insert to authenticated
  with check (
    organization_id = (select private.current_org_id())
    and (select private.current_org_kind()) = 'business'
    and (select private.current_org_status()) in ('pending', 'verified')
    and created_by = (select auth.uid())
  );

create policy food_listings_update_own on public.food_listings
  for update to authenticated
  using (
    organization_id = (select private.current_org_id())
    and (select private.current_org_status()) in ('pending', 'verified')
  )
  with check (organization_id = (select private.current_org_id()));

create policy listing_status_history_select on public.listing_status_history
  for select to authenticated
  using (exists (select 1 from public.food_listings l where l.id = listing_status_history.listing_id));

create policy food_images_select on public.food_images
  for select to authenticated
  using (exists (select 1 from public.food_listings l where l.id = food_images.listing_id));

create policy food_images_insert_own on public.food_images
  for insert to authenticated
  with check (
    organization_id = (select private.current_org_id())
    and uploaded_by = (select auth.uid())
    and exists (
      select 1 from public.food_listings l
      where l.id = food_images.listing_id
        and l.organization_id = (select private.current_org_id())
        and l.status in ('draft', 'available')
    )
  );

create policy food_images_delete_own on public.food_images
  for delete to authenticated
  using (
    organization_id = (select private.current_org_id())
    and exists (
      select 1 from public.food_listings l
      where l.id = food_images.listing_id and l.status in ('draft', 'available')
    )
  );

-- Private operational data: members of the owning business only (+ admins read).
create policy demand_datasets_select on public.demand_datasets
  for select to authenticated
  using (organization_id = (select private.current_org_id()) or (select private.is_admin()));
create policy demand_datasets_write_own on public.demand_datasets
  for insert to authenticated
  with check (
    organization_id = (select private.current_org_id())
    and (select private.current_org_kind()) = 'business'
    and uploaded_by = (select auth.uid())
  );
create policy demand_datasets_delete_own on public.demand_datasets
  for delete to authenticated
  using (organization_id = (select private.current_org_id()));

create policy demand_observations_select on public.demand_observations
  for select to authenticated
  using (organization_id = (select private.current_org_id()) or (select private.is_admin()));
create policy demand_observations_insert_own on public.demand_observations
  for insert to authenticated
  with check (
    organization_id = (select private.current_org_id())
    and (select private.current_org_kind()) = 'business'
  );
create policy demand_observations_update_own on public.demand_observations
  for update to authenticated
  using (organization_id = (select private.current_org_id()))
  with check (organization_id = (select private.current_org_id()));
create policy demand_observations_delete_own on public.demand_observations
  for delete to authenticated
  using (organization_id = (select private.current_org_id()));

create policy waste_logs_select on public.waste_logs
  for select to authenticated
  using (organization_id = (select private.current_org_id()) or (select private.is_admin()));
create policy waste_logs_insert_own on public.waste_logs
  for insert to authenticated
  with check (
    organization_id = (select private.current_org_id())
    and (select private.current_org_kind()) = 'business'
    and created_by = (select auth.uid())
  );
create policy waste_logs_update_own on public.waste_logs
  for update to authenticated
  using (organization_id = (select private.current_org_id()))
  with check (organization_id = (select private.current_org_id()) and updated_by = (select auth.uid()));
create policy waste_logs_delete_own on public.waste_logs
  for delete to authenticated
  using (organization_id = (select private.current_org_id()));

-- Intelligence (read-only for users; written by the application server)
create policy forecast_models_select on public.forecast_models
  for select to authenticated
  using (organization_id = (select private.current_org_id()) or (select private.is_admin()));
create policy model_evaluations_select on public.model_evaluations
  for select to authenticated
  using (organization_id = (select private.current_org_id()) or (select private.is_admin()));
create policy forecasts_select on public.forecasts
  for select to authenticated
  using (organization_id = (select private.current_org_id()) or (select private.is_admin()));
create policy match_recommendations_select on public.match_recommendations
  for select to authenticated
  using (
    business_organization_id = (select private.current_org_id())
    or recipient_organization_id = (select private.current_org_id())
    or (select private.is_admin())
  );

-- Redistribution (read-only for users; both parties can see their records)
create policy donation_offers_select on public.donation_offers
  for select to authenticated
  using (
    business_organization_id = (select private.current_org_id())
    or recipient_organization_id = (select private.current_org_id())
    or (select private.is_admin())
  );
create policy donations_select on public.donations
  for select to authenticated
  using (
    business_organization_id = (select private.current_org_id())
    or recipient_organization_id = (select private.current_org_id())
    or (select private.is_admin())
  );
create policy pickup_events_select on public.pickup_events
  for select to authenticated
  using (exists (select 1 from public.donations d where d.id = pickup_events.donation_id));
create policy handover_confirmations_select on public.handover_confirmations
  for select to authenticated
  using (exists (select 1 from public.donations d where d.id = handover_confirmations.donation_id));
create policy impact_records_select on public.impact_records
  for select to authenticated
  using (
    business_organization_id = (select private.current_org_id())
    or recipient_organization_id = (select private.current_org_id())
    or (select private.is_admin())
  );
create policy reported_issues_select on public.reported_issues
  for select to authenticated
  using (
    reporter_user_id = (select auth.uid())
    or reporter_organization_id = (select private.current_org_id())
    or (select private.is_admin())
  );

-- -----------------------------------------------------------------------------
-- Directory views. These intentionally run with the view owner's rights so a
-- business can rank recipients it has no relationship with yet. They expose
-- only non-sensitive fields: no contact details, no exact addresses, and
-- coordinates rounded to 2 decimal places (≈1 km) to protect the location of
-- sensitive recipients such as shelters.
-- -----------------------------------------------------------------------------
create view public.organization_directory with (security_barrier = true) as
select
  o.id,
  o.kind,
  o.name,
  o.org_type,
  o.city,
  o.description,
  o.timezone,
  o.is_demo,
  round(o.latitude::numeric, 2)::double precision as approx_latitude,
  round(o.longitude::numeric, 2)::double precision as approx_longitude
from public.organizations o
where o.status = 'verified'
  and (
    (select private.current_org_status()) in ('pending', 'verified')
    or (select private.is_admin())
  );

create view public.recipient_directory with (security_barrier = true) as
select
  o.id,
  o.name,
  o.org_type,
  o.city,
  o.timezone,
  o.is_demo,
  round(o.latitude::numeric, 2)::double precision as approx_latitude,
  round(o.longitude::numeric, 2)::double precision as approx_longitude,
  c.capacity_kg_per_day,
  c.capacity_portions_per_day,
  c.accepted_categories,
  c.preferred_categories,
  c.required_dietary_tags,
  c.excluded_allergens,
  c.has_refrigeration,
  c.has_freezer,
  c.has_hot_holding,
  c.has_refrigerated_transport,
  c.max_pickup_radius_km,
  c.pickup_days,
  c.pickup_start,
  c.pickup_end,
  coalesce(load.committed_kg, 0)::numeric(12, 3) as committed_kg_today,
  coalesce(load.committed_portions, 0)::numeric(12, 3) as committed_portions_today
from public.organizations o
join public.recipient_capabilities c on c.organization_id = o.id
left join lateral (
  -- Quantity already committed against today's receiving capacity: live
  -- donations plus donations completed today (recipient's local date).
  select
    sum(case d.unit when 'kg' then d.quantity when 'g' then d.quantity / 1000 else 0 end) as committed_kg,
    sum(case d.unit when 'portions' then d.quantity else 0 end) as committed_portions
  from public.donations d
  where d.recipient_organization_id = o.id
    and (
      d.status in ('accepted', 'pickup_scheduled', 'handover_pending')
      or (d.status = 'completed'
          and (d.completed_at at time zone o.timezone)::date = (now() at time zone o.timezone)::date)
    )
) load on true
where o.kind = 'recipient'
  and o.status = 'verified'
  and (
    ((select private.current_org_kind()) = 'business' and (select private.current_org_status()) in ('pending', 'verified'))
    or o.id = (select private.current_org_id())
    or (select private.is_admin())
  );

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;

grant select on public.food_categories to anon, authenticated;

grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

grant select on public.organizations to authenticated;
grant update (name, org_type, description, contact_name, contact_email, contact_phone,
              address_line, city, postal_code, latitude, longitude, timezone)
  on public.organizations to authenticated;

grant select on public.organization_members, public.organization_verification to authenticated;

grant select on public.recipient_capabilities to authenticated;
grant update (capacity_kg_per_day, capacity_portions_per_day, accepted_categories, preferred_categories,
              required_dietary_tags, excluded_allergens, has_refrigeration, has_freezer, has_hot_holding,
              has_refrigerated_transport, max_pickup_radius_km, pickup_days, pickup_start, pickup_end, handling_notes)
  on public.recipient_capabilities to authenticated;

grant select on public.platform_settings to authenticated;
grant select on public.audit_logs to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

grant select on public.food_listings to authenticated;
grant insert (organization_id, title, description, category, quantity, unit, portions, prepared_at,
              available_from, collection_deadline, storage_requirement, dietary_tags, allergens,
              allergens_confirmed, ingredients, pickup_address, pickup_latitude, pickup_longitude,
              instructions, tags, ai_assisted, safety_attestation, created_by)
  on public.food_listings to authenticated;
grant update (title, description, category, quantity, unit, portions, prepared_at, available_from,
              collection_deadline, storage_requirement, dietary_tags, allergens, allergens_confirmed,
              ingredients, pickup_address, pickup_latitude, pickup_longitude, instructions, tags,
              ai_assisted, safety_attestation)
  on public.food_listings to authenticated;

grant select on public.listing_status_history to authenticated;
grant select, delete on public.food_images to authenticated;
grant insert (listing_id, organization_id, storage_path, content_type, size_bytes, alt_text, uploaded_by)
  on public.food_images to authenticated;

grant select, delete on public.demand_datasets to authenticated;
grant insert (organization_id, source, filename, checksum, row_count, rejected_count, date_start, date_end, uploaded_by)
  on public.demand_datasets to authenticated;

grant select, delete on public.demand_observations to authenticated;
grant insert (organization_id, dataset_id, observed_on, menu_item, category, quantity_prepared, quantity_served,
              quantity_discarded, unit, expected_customers, actual_customers, is_holiday, special_event, source,
              created_by)
  on public.demand_observations to authenticated;
grant update (category, quantity_prepared, quantity_served, quantity_discarded, unit, expected_customers,
              actual_customers, is_holiday, special_event, dataset_id, source)
  on public.demand_observations to authenticated;

grant select, delete on public.waste_logs to authenticated;
grant insert (organization_id, logged_on, food_item, category, quantity_prepared, quantity_served,
              quantity_discarded, unit, reason, notes, created_by, updated_by)
  on public.waste_logs to authenticated;
grant update (logged_on, food_item, category, quantity_prepared, quantity_served, quantity_discarded,
              unit, reason, notes, updated_by)
  on public.waste_logs to authenticated;

grant select on public.forecast_models, public.model_evaluations, public.forecasts,
                public.match_recommendations to authenticated;

grant select on public.donation_offers, public.donations, public.pickup_events,
                public.handover_confirmations, public.impact_records, public.reported_issues to authenticated;

grant select on public.organization_directory, public.recipient_directory to authenticated;

-- Helper schemas. `private` is not exposed by the Supabase Data API; RLS
-- policies need EXECUTE on the session helpers they call.
revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public;

grant execute on function
  private.current_org_id(),
  private.current_member_role(),
  private.current_org_kind(),
  private.current_org_status(),
  private.org_status(uuid),
  private.is_admin(),
  private.shares_org(uuid),
  private.is_counterparty(uuid),
  private.listing_involves_current_org(uuid),
  private.fail(text, text)
to authenticated;

-- Guard triggers execute as the writing user and read these lookup tables.
grant select on private.listing_status_transitions, private.donation_status_transitions to authenticated;
