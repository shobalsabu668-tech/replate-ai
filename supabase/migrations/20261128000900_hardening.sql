-- =============================================================================
-- REPLATE AI — 0900 Hardening (review of 28 Nov 2026)
-- =============================================================================
--   1. Demo isolation: demo organizations only see, rank and exchange food with
--      other demo organizations; listings and waste logs inherit the demo flag.
--   2. Receiving capacity: a live donation only counts against capacity while
--      its collection window is open (or once received today). Maintenance
--      closes donations nobody completed, and suspending or rejecting an
--      organization cancels its pending pickups.
--   3. Verification: changing a verified organization's name, type or location
--      returns it to review. Organization types must match the role.
--   4. Counterparty privacy: an organization's full record (contact details,
--      exact address) is visible only to organizations it has a donation with.
--      Offers and requests expose names through `organization_names`.
--   5. Demand data: `is_synthetic` is derived from the row's source, so real
--      data that replaces a synthetic row is no longer labelled synthetic.
--   6. At most four photos per listing, enforced under a lock.
--   7. Local auth adapter: revocable sessions (sign-out invalidates the token).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function private.org_is_demo(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select o.is_demo from public.organizations o where o.id = p_org), false)
$$;

create or replace function private.current_org_is_demo() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select o.is_demo from public.organizations o
    join public.organization_members m on m.organization_id = o.id
    where m.user_id = auth.uid()
  ), false)
$$;

-- Organisations that have (or had) a donation with the caller's organisation.
create or replace function private.is_donation_counterparty(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.donations d
    where (d.business_organization_id = p_org and d.recipient_organization_id = private.current_org_id())
       or (d.recipient_organization_id = p_org and d.business_organization_id = private.current_org_id())
  )
$$;

-- -----------------------------------------------------------------------------
-- 3. Organization types must match the role
-- -----------------------------------------------------------------------------
-- Any existing mismatch (only possible through the old settings form) becomes
-- the role's "other" type so the constraint can be validated.
update public.organizations
  set org_type = case kind when 'business' then 'other_business' else 'other_recipient' end
  where not (
    (kind = 'business' and org_type in ('restaurant', 'cafeteria', 'university_dining', 'hostel', 'hotel', 'bakery',
                                        'catering', 'food_service', 'grocery', 'other_business'))
    or (kind = 'recipient' and org_type in ('ngo', 'community_kitchen', 'shelter', 'food_bank', 'charity',
                                            'food_recovery', 'other_recipient'))
  );

alter table public.organizations add constraint organizations_type_matches_kind check (
  (kind = 'business' and org_type in ('restaurant', 'cafeteria', 'university_dining', 'hostel', 'hotel', 'bakery',
                                      'catering', 'food_service', 'grocery', 'other_business'))
  or (kind = 'recipient' and org_type in ('ngo', 'community_kitchen', 'shelter', 'food_bank', 'charity',
                                          'food_recovery', 'other_recipient'))
);

-- -----------------------------------------------------------------------------
-- 3. Re-verification when a verified organization changes its identity
-- -----------------------------------------------------------------------------
create or replace function private.organizations_guard() returns trigger
language plpgsql as $$
begin
  -- Validate the IANA time zone (raises 22023 for unknown zones).
  begin
    perform now() at time zone new.timezone;
  exception when others then
    perform private.fail('invalid_timezone', format('Unknown time zone: %s', new.timezone));
  end;
  if tg_op = 'UPDATE' then
    if new.kind <> old.kind then
      perform private.fail('not_authorized', 'An organization''s role cannot be changed.');
    end if;
    if current_user in ('authenticated', 'anon') then
      if new.status is distinct from old.status
         or new.is_demo is distinct from old.is_demo
         or new.created_by is distinct from old.created_by
         or new.verified_at is distinct from old.verified_at then
        perform private.fail('not_authorized', 'Verification fields are managed by platform administrators.');
      end if;
      -- Administrators verified a specific name, type and location. Changing
      -- any of them (beyond case/whitespace, or moving more than ~100 m)
      -- sends the organization back to review.
      if old.status = 'verified' and (
           lower(btrim(new.name)) is distinct from lower(btrim(old.name))
        or new.org_type is distinct from old.org_type
        or lower(btrim(new.address_line)) is distinct from lower(btrim(old.address_line))
        or lower(btrim(new.city)) is distinct from lower(btrim(old.city))
        or lower(replace(new.postal_code, ' ', '')) is distinct from lower(replace(old.postal_code, ' ', ''))
        or (new.latitude is null) <> (old.latitude is null)
        or abs(coalesce(new.latitude, 0) - coalesce(old.latitude, 0)) > 0.001
        or abs(coalesce(new.longitude, 0) - coalesce(old.longitude, 0)) > 0.001
      ) then
        new.status := 'pending';
        new.status_reason := 'The organization''s name, type or location changed, so a platform administrator needs to verify it again.';
      end if;
    end if;
  end if;
  return new;
end
$$;

create or replace function private.organizations_rereview() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  insert into public.organization_verification (organization_id, action, from_status, to_status, notes, actor_id)
  values (new.id, 'returned_to_review', 'verified', 'pending', 'Name, type or location changed by the organization', auth.uid());

  for r in
    select x.id, x.listing_id from public.donation_offers x
    where x.status = 'pending' and new.id in (x.business_organization_id, x.recipient_organization_id)
    for update
  loop
    update public.donation_offers
      set status = 'withdrawn', responded_at = now(), response_note = 'Organization is being re-verified'
      where id = r.id;
    perform private.release_listing_if_idle(r.listing_id);
  end loop;

  perform private.notify_admins(
    'organization_submitted', format('Re-verification needed: %s', new.name),
    'A verified organization changed its name, type or location.',
    '/admin/organizations?status=pending', 'organization', new.id);
  perform private.notify_org(
    new.id, 'organization_submitted', 'Your organization is back under review',
    'Because its name, type or location changed, a platform administrator will verify it again. Publishing, offers and requests are paused until then; existing donations continue.',
    '/app/settings', 'organization', new.id);
  return null;
end
$$;

create trigger organizations_rereview after update on public.organizations
  for each row when (old.status = 'verified' and new.status = 'pending')
  execute function private.organizations_rereview();

-- -----------------------------------------------------------------------------
-- 1. Demo flag inheritance (users cannot set is_demo; it follows the organization)
-- -----------------------------------------------------------------------------
create or replace function private.inherit_org_demo_flag() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.is_demo := private.org_is_demo(new.organization_id);
  return new;
end
$$;

create trigger food_listings_inherit_demo before insert on public.food_listings
  for each row execute function private.inherit_org_demo_flag();
create trigger waste_logs_inherit_demo before insert on public.waste_logs
  for each row execute function private.inherit_org_demo_flag();

-- Backfill rows created through the UI by demo organizations.
update public.food_listings l set is_demo = o.is_demo
  from public.organizations o where o.id = l.organization_id and l.is_demo is distinct from o.is_demo;
update public.waste_logs w set is_demo = o.is_demo
  from public.organizations o where o.id = w.organization_id and w.is_demo is distinct from o.is_demo;
update public.donation_offers x set is_demo = l.is_demo
  from public.food_listings l where l.id = x.listing_id and x.is_demo is distinct from l.is_demo;
update public.donations d set is_demo = l.is_demo
  from public.food_listings l where l.id = d.listing_id and d.is_demo is distinct from l.is_demo;
update public.impact_records i set is_demo = l.is_demo
  from public.food_listings l where l.id = i.listing_id and i.is_demo is distinct from l.is_demo;

-- -----------------------------------------------------------------------------
-- 1 + 4. Row level security
-- -----------------------------------------------------------------------------
drop policy food_listings_select on public.food_listings;
create policy food_listings_select on public.food_listings
  for select to authenticated
  using (
    organization_id = (select private.current_org_id())
    or (select private.is_admin())
    or (
      -- verified recipients discover open listings from verified businesses
      -- on the same side of the demo boundary
      status in ('available', 'reserved')
      and collection_deadline > now()
      and (select private.current_org_kind()) = 'recipient'
      and (select private.current_org_status()) = 'verified'
      and private.org_status(organization_id) = 'verified'
      and private.org_is_demo(organization_id) = (select private.current_org_is_demo())
    )
    or private.listing_involves_current_org(id)
  );

-- Full organization records (contact details, exact address and coordinates)
-- only for the organization itself, administrators and donation counterparties.
drop policy organizations_select on public.organizations;
create policy organizations_select on public.organizations
  for select to authenticated
  using (
    id = (select private.current_org_id())
    or (select private.is_admin())
    or private.is_donation_counterparty(id)
  );

-- -----------------------------------------------------------------------------
-- Directory views (same columns; new filters)
-- -----------------------------------------------------------------------------
create or replace view public.organization_directory with (security_barrier = true) as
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
    ((select private.current_org_status()) in ('pending', 'verified')
      and o.is_demo = (select private.current_org_is_demo()))
    or (select private.is_admin())
  );

create or replace view public.recipient_directory with (security_barrier = true) as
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
  -- Quantity committed against today's receiving capacity: food still on its
  -- way (live donation, collection window open) plus food received today
  -- (recipient's local date). A donation past its deadline that nobody
  -- completed no longer counts.
  select
    sum(case d.unit when 'kg' then d.quantity when 'g' then d.quantity / 1000 else 0 end) as committed_kg,
    sum(case d.unit when 'portions' then d.quantity else 0 end) as committed_portions
  from public.donations d
  join public.food_listings l on l.id = d.listing_id
  where d.recipient_organization_id = o.id
    and (
      (d.status in ('accepted', 'pickup_scheduled', 'handover_pending') and l.collection_deadline > now())
      or (d.status in ('handover_pending', 'completed')
          and coalesce(d.collected_at, d.completed_at) is not null
          and (coalesce(d.collected_at, d.completed_at) at time zone o.timezone)::date = (now() at time zone o.timezone)::date)
    )
) load on true
where o.kind = 'recipient'
  and o.status = 'verified'
  and (
    ((select private.current_org_kind()) = 'business'
      and (select private.current_org_status()) in ('pending', 'verified')
      and o.is_demo = (select private.current_org_is_demo()))
    or o.id = (select private.current_org_id())
    or (select private.is_admin())
  );

-- Names of organizations the caller deals with (offers, requests, donations),
-- without contact details or addresses.
create view public.organization_names with (security_barrier = true) as
select o.id, o.kind, o.name, o.org_type, o.city, o.is_demo
from public.organizations o
where o.id = (select private.current_org_id())
   or (select private.is_admin())
   or private.is_counterparty(o.id);

-- New objects in `public` receive Supabase's broad default grants; lock down.
revoke all on public.organization_names from public, anon, authenticated;
grant select on public.organization_names to authenticated;

-- -----------------------------------------------------------------------------
-- 1. Eligibility: demo and real organizations never exchange food
-- -----------------------------------------------------------------------------
-- Hard eligibility rules shared with apps/web/lib/domain/matching/engine.ts
-- (hardEligibility). Returns an empty array when the recipient may receive the listing.
create or replace function private.hard_eligibility_violations(p_listing uuid, p_recipient uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.food_listings;
  c public.recipient_capabilities;
  v text[] := '{}';
begin
  select * into l from public.food_listings where id = p_listing;
  select * into c from public.recipient_capabilities where organization_id = p_recipient;
  if l.id is null then return array['Listing not found']; end if;
  if c.organization_id is null then return array['Recipient has not configured receiving capabilities']; end if;
  if private.org_is_demo(l.organization_id) is distinct from private.org_is_demo(p_recipient) then
    v := v || 'Demo organizations can only exchange food with other demo organizations'::text;
  end if;
  if not (l.category = any (c.accepted_categories)) then
    v := v || format('Does not accept the %s category', replace(l.category, '_', ' '));
  end if;
  if not (c.required_dietary_tags <@ l.dietary_tags) then
    v := v || format('Requires dietary tags not declared on the listing: %s',
                     array_to_string(array(select unnest(c.required_dietary_tags) except select unnest(l.dietary_tags)), ', '));
  end if;
  if c.excluded_allergens && l.allergens then
    v := v || format('Listing contains excluded allergens: %s',
                     array_to_string(array(select unnest(c.excluded_allergens) intersect select unnest(l.allergens)), ', '));
  end if;
  if not l.allergens_confirmed then
    v := v || 'Allergen information has not been confirmed by the business'::text;
  end if;
  if l.storage_requirement = 'refrigerated' and not c.has_refrigeration then
    v := v || 'Requires refrigerated storage'::text;
  elsif l.storage_requirement = 'frozen' and not c.has_freezer then
    v := v || 'Requires freezer storage'::text;
  elsif l.storage_requirement = 'hot_holding' and not c.has_hot_holding then
    v := v || 'Requires hot-holding equipment'::text;
  end if;
  if l.unit in ('kg', 'g') and c.capacity_kg_per_day <= 0 then
    v := v || 'Does not accept mass-measured donations'::text;
  elsif l.unit = 'portions' and c.capacity_portions_per_day <= 0 then
    v := v || 'Does not accept portion-counted donations'::text;
  end if;
  return v;
end
$$;

-- -----------------------------------------------------------------------------
-- 2. Suspending or rejecting an organization cancels its pending pickups
-- -----------------------------------------------------------------------------
create or replace function api.admin_set_organization_status(p_org uuid, p_status text, p_notes text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_admin();
  o public.organizations;
  v_action text;
  r record;
begin
  select * into o from public.organizations where id = p_org for update;
  if o.id is null then
    perform private.fail('not_found', 'Organization not found.');
  end if;
  v_action := case
    when o.status = 'pending' and p_status = 'verified' then 'verified'
    when o.status = 'pending' and p_status = 'rejected' then 'rejected'
    when o.status = 'pending' and p_status = 'suspended' then 'suspended'
    when o.status = 'verified' and p_status = 'suspended' then 'suspended'
    when o.status = 'suspended' and p_status = 'verified' then 'reinstated'
    when o.status = 'rejected' and p_status = 'verified' then 'verified'
    when o.status = 'rejected' and p_status = 'pending' then 'returned_to_review'
    else null end;
  if v_action is null then
    perform private.fail('invalid_transition', format('An organization cannot move from %s to %s.', o.status, p_status));
  end if;
  if p_status in ('rejected', 'suspended') and (p_notes is null or char_length(btrim(p_notes)) < 5) then
    perform private.fail('invalid_input', 'Explain the reason for this decision (at least 5 characters).');
  end if;

  update public.organizations
    set status = p_status,
        status_reason = nullif(left(btrim(coalesce(p_notes, '')), 1000), ''),
        verified_at = case when p_status = 'verified' then now() else verified_at end
    where id = p_org;
  insert into public.organization_verification (organization_id, action, from_status, to_status, notes, actor_id)
  values (p_org, v_action, o.status, p_status, nullif(left(btrim(coalesce(p_notes, '')), 1000), ''), v_uid);

  if p_status in ('suspended', 'rejected') then
    for r in
      select * from public.donation_offers x
      where x.status = 'pending' and p_org in (x.business_organization_id, x.recipient_organization_id)
      for update
    loop
      update public.donation_offers set status = 'withdrawn', responded_at = now(),
        response_note = 'Organization no longer active on the platform' where id = r.id;
      perform private.release_listing_if_idle(r.listing_id);
    end loop;
    -- Pickups that have not started cannot go ahead. Handovers already
    -- confirmed by one party stay open for the other party (or an
    -- administrator) to resolve.
    for r in
      select d.id from public.donations d
      where d.status in ('accepted', 'pickup_scheduled') and p_org in (d.business_organization_id, d.recipient_organization_id)
      for update
    loop
      perform private.cancel_donation_internal(
        r.id, 'Cancelled because one of the organizations is no longer active on the platform.', null);
    end loop;
  end if;

  perform private.notify_org(p_org,
    case v_action when 'verified' then 'organization_verified' when 'reinstated' then 'organization_reinstated'
                  when 'rejected' then 'organization_rejected' when 'suspended' then 'organization_suspended'
                  else 'organization_verified' end,
    case v_action when 'verified' then 'Your organization has been verified'
                  when 'reinstated' then 'Your organization has been reinstated'
                  when 'rejected' then 'Verification was not approved'
                  when 'suspended' then 'Your organization has been suspended'
                  else 'Your organization is back under review' end,
    nullif(left(btrim(coalesce(p_notes, '')), 300), ''),
    '/app/settings', 'organization', p_org);
end
$$;

-- -----------------------------------------------------------------------------
-- 2. Maintenance also closes donations that were never completed
-- -----------------------------------------------------------------------------
create or replace function private.run_maintenance() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_offers integer := 0;
  v_listings integer := 0;
  v_donations integer := 0;
  v_warnings integer := 0;
begin
  for r in
    select x.*, l.title from public.donation_offers x
    join public.food_listings l on l.id = x.listing_id
    where x.status = 'pending' and x.expires_at <= now()
    for update of x skip locked
  loop
    update public.donation_offers set status = 'expired', responded_at = now() where id = r.id;
    v_offers := v_offers + 1;
    perform private.notify_org(
      case r.direction when 'offer' then r.business_organization_id else r.recipient_organization_id end,
      'offer_expired', format('%s expired: %s', initcap(r.direction), r.title),
      format('The %s expired without a response.', r.direction),
      case r.direction when 'offer' then format('/app/business/surplus/%s', r.listing_id) else '/app/recipient/donations' end,
      'donation_offer', r.id);
    perform private.release_listing_if_idle(r.listing_id);
  end loop;

  for r in
    select l.id, l.organization_id, l.title from public.food_listings l
    where l.status in ('available', 'reserved') and l.collection_deadline <= now()
    for update skip locked
  loop
    update public.donation_offers set status = 'expired', responded_at = now()
      where listing_id = r.id and status = 'pending';
    perform private.set_reason('Collection deadline passed');
    update public.food_listings set status = 'expired' where id = r.id;
    v_listings := v_listings + 1;
    perform private.notify_org(r.organization_id, 'listing_expired', format('Listing expired: %s', r.title),
      'The collection deadline passed before the food was allocated.',
      format('/app/business/surplus/%s', r.id), 'listing', r.id, 'expired:' || r.id::text);
  end loop;

  -- Donations nobody confirmed within 24 hours after the collection deadline.
  for r in
    select d.id from public.donations d
    join public.food_listings l on l.id = d.listing_id
    where d.status in ('accepted', 'pickup_scheduled') and l.collection_deadline <= now() - interval '24 hours'
    for update of d skip locked
  loop
    perform private.cancel_donation_internal(
      r.id, 'Closed automatically: no handover was confirmed within 24 hours of the collection deadline.', null);
    v_donations := v_donations + 1;
  end loop;

  -- Handovers confirmed by only one organization, 7 days after the deadline.
  -- Redistribution requires both confirmations, so these are closed uncounted.
  for r in
    select d.id from public.donations d
    join public.food_listings l on l.id = d.listing_id
    where d.status = 'handover_pending' and l.collection_deadline <= now() - interval '7 days'
    for update of d skip locked
  loop
    perform private.cancel_donation_internal(
      r.id,
      'Closed automatically: only one organization confirmed the handover within 7 days of the collection deadline, so it was not counted as redistributed. Report a problem if the food did change hands.',
      null);
    v_donations := v_donations + 1;
  end loop;

  for r in
    select l.id, l.organization_id, l.title from public.food_listings l
    where l.status in ('available', 'reserved')
      and l.collection_deadline > now() and l.collection_deadline <= now() + interval '2 hours'
  loop
    perform private.notify_org(r.organization_id, 'deadline_approaching', format('Deadline in under 2 hours: %s', r.title),
      'This listing has not been allocated yet.', format('/app/business/surplus/%s', r.id), 'listing', r.id,
      'deadline:' || r.id::text);
    v_warnings := v_warnings + 1;
  end loop;

  for r in
    select d.id, d.business_organization_id, d.recipient_organization_id, l.title from public.donations d
    join public.food_listings l on l.id = d.listing_id
    where d.status in ('accepted', 'pickup_scheduled')
      and l.collection_deadline > now() and l.collection_deadline <= now() + interval '2 hours'
  loop
    perform private.notify_org(r.business_organization_id, 'deadline_approaching', format('Pickup deadline approaching: %s', r.title),
      'The collection deadline is less than 2 hours away.', format('/app/donations/%s', r.id), 'donation', r.id,
      'deadline:' || r.id::text);
    perform private.notify_org(r.recipient_organization_id, 'deadline_approaching', format('Pickup deadline approaching: %s', r.title),
      'The collection deadline is less than 2 hours away.', format('/app/donations/%s', r.id), 'donation', r.id,
      'deadline:' || r.id::text);
    v_warnings := v_warnings + 1;
  end loop;

  return jsonb_build_object(
    'expired_offers', v_offers, 'expired_listings', v_listings, 'closed_donations', v_donations,
    'deadline_warnings', v_warnings, 'ran_at', now());
end
$$;

-- -----------------------------------------------------------------------------
-- 5. is_synthetic always follows the observation's source
-- -----------------------------------------------------------------------------
create or replace function private.demand_observations_synthetic_flag() returns trigger
language plpgsql as $$
begin
  new.is_synthetic := (new.source = 'synthetic_demo');
  return new;
end
$$;

create trigger demand_observations_synthetic_flag before insert or update on public.demand_observations
  for each row execute function private.demand_observations_synthetic_flag();

update public.demand_observations set is_synthetic = (source = 'synthetic_demo')
  where is_synthetic is distinct from (source = 'synthetic_demo');

-- -----------------------------------------------------------------------------
-- 6. At most four photos per listing (serialised per listing)
-- -----------------------------------------------------------------------------
create or replace function private.food_images_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.listing_id::text, 724118));
  if (select count(*) from public.food_images i where i.listing_id = new.listing_id) >= 4 then
    perform private.fail('too_many_images', 'A listing can have at most 4 photos.');
  end if;
  return new;
end
$$;

create trigger food_images_limit before insert on public.food_images
  for each row execute function private.food_images_limit();

-- -----------------------------------------------------------------------------
-- 7. Local auth adapter: revoked sessions (embedded development database only)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'local_auth') then
    create table if not exists local_auth.revoked_sessions (
      jti text primary key,
      expires_at timestamptz not null
    );
    create index if not exists revoked_sessions_expiry_idx on local_auth.revoked_sessions (expires_at);
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- Privileges for the new private helpers
-- -----------------------------------------------------------------------------
revoke all on function
  private.org_is_demo(uuid),
  private.current_org_is_demo(),
  private.is_donation_counterparty(uuid),
  private.organizations_rereview(),
  private.inherit_org_demo_flag(),
  private.demand_observations_synthetic_flag(),
  private.food_images_limit()
from public, anon, authenticated;

-- Session helpers referenced by RLS policies and directory views.
grant execute on function
  private.org_is_demo(uuid),
  private.current_org_is_demo(),
  private.is_donation_counterparty(uuid)
to authenticated;
