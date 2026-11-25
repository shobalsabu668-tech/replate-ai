-- =============================================================================
-- REPLATE AI — 0600 Workflow functions
-- =============================================================================
-- Every cross-organisation state change happens here, inside one transaction,
-- with row locks (SELECT … FOR UPDATE) so concurrent requests are serialised.
-- Functions are SECURITY DEFINER (they bypass RLS) and therefore re-check the
-- caller's identity (auth.uid()) and organisation membership explicitly.
-- Errors use private.fail(code, detail); the application maps codes to copy.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Internal helpers
-- -----------------------------------------------------------------------------
create or replace function private.require_user() returns uuid
language plpgsql stable as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    perform private.fail('not_authenticated', 'You must be signed in.');
  end if;
  return v_uid;
end
$$;

create or replace function private.set_reason(p_reason text) returns void
language sql as $$
  select set_config('replate.transition_reason', coalesce(p_reason, ''), true)
$$;

create or replace function private.unit_label(p_unit text) returns text
language sql immutable as $$
  select case p_unit when 'kg' then 'kg' when 'g' then 'g' when 'portions' then 'portions' else p_unit end
$$;

create or replace function private.fmt_qty(p_qty numeric, p_unit text) returns text
language sql immutable as $$
  select trim(trailing '.' from trim(trailing '0' from round(p_qty, 3)::text)) || ' ' || private.unit_label(p_unit)
$$;

-- Hard eligibility rules shared with apps/web/lib/domain/matching/eligibility.ts.
-- Returns an empty array when the recipient may receive the listing.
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

-- Return a reserved listing to `available` (or `expired`) once no pending
-- offers/requests remain.
create or replace function private.release_listing_if_idle(p_listing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.food_listings;
begin
  select * into l from public.food_listings where id = p_listing for update;
  if l.status = 'reserved' and not exists (
    select 1 from public.donation_offers o where o.listing_id = p_listing and o.status = 'pending'
  ) then
    if l.collection_deadline > now() then
      perform private.set_reason('No pending offers or requests');
      update public.food_listings set status = 'available' where id = p_listing;
    else
      perform private.set_reason('Collection deadline passed');
      update public.food_listings set status = 'expired' where id = p_listing;
    end if;
  end if;
end
$$;

create or replace function private.org_name(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select o.name from public.organizations o where o.id = p_org
$$;

-- -----------------------------------------------------------------------------
-- Organisation onboarding
-- -----------------------------------------------------------------------------
create or replace function api.create_organization(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_org uuid;
  v_kind text := p ->> 'kind';
  v_caps jsonb := p -> 'capabilities';
begin
  if exists (select 1 from public.organization_members m where m.user_id = v_uid) then
    perform private.fail('already_member', 'Your account already belongs to an organization.');
  end if;
  if v_kind is null or v_kind not in ('business', 'recipient') then
    perform private.fail('invalid_input', 'Choose whether you are a food business or a recipient organization.');
  end if;

  insert into public.organizations (
    kind, name, org_type, description, contact_name, contact_email, contact_phone,
    address_line, city, postal_code, latitude, longitude, timezone, created_by
  ) values (
    v_kind,
    btrim(p ->> 'name'),
    p ->> 'org_type',
    nullif(btrim(coalesce(p ->> 'description', '')), ''),
    btrim(p ->> 'contact_name'),
    lower(btrim(p ->> 'contact_email')),
    btrim(p ->> 'contact_phone'),
    btrim(p ->> 'address_line'),
    btrim(p ->> 'city'),
    btrim(p ->> 'postal_code'),
    (p ->> 'latitude')::double precision,
    (p ->> 'longitude')::double precision,
    coalesce(nullif(p ->> 'timezone', ''), 'UTC'),
    v_uid
  ) returning id into v_org;

  insert into public.organization_members (organization_id, user_id, role) values (v_org, v_uid, 'owner');

  if v_kind = 'recipient' then
    if v_caps is null then
      perform private.fail('invalid_input', 'Receiving capacity and compatibility details are required.');
    end if;
    insert into public.recipient_capabilities (
      organization_id, capacity_kg_per_day, capacity_portions_per_day, accepted_categories,
      preferred_categories, required_dietary_tags, excluded_allergens, has_refrigeration, has_freezer,
      has_hot_holding, has_refrigerated_transport, max_pickup_radius_km, pickup_days, pickup_start,
      pickup_end, handling_notes
    ) values (
      v_org,
      coalesce((v_caps ->> 'capacity_kg_per_day')::numeric, 0),
      coalesce((v_caps ->> 'capacity_portions_per_day')::integer, 0),
      array(select jsonb_array_elements_text(coalesce(v_caps -> 'accepted_categories', '[]'::jsonb))),
      array(select jsonb_array_elements_text(coalesce(v_caps -> 'preferred_categories', '[]'::jsonb))),
      array(select jsonb_array_elements_text(coalesce(v_caps -> 'required_dietary_tags', '[]'::jsonb))),
      array(select jsonb_array_elements_text(coalesce(v_caps -> 'excluded_allergens', '[]'::jsonb))),
      coalesce((v_caps ->> 'has_refrigeration')::boolean, false),
      coalesce((v_caps ->> 'has_freezer')::boolean, false),
      coalesce((v_caps ->> 'has_hot_holding')::boolean, false),
      coalesce((v_caps ->> 'has_refrigerated_transport')::boolean, false),
      coalesce((v_caps ->> 'max_pickup_radius_km')::numeric, 15),
      case when jsonb_typeof(v_caps -> 'pickup_days') = 'array'
           then array(select (jsonb_array_elements_text(v_caps -> 'pickup_days'))::smallint)
           else '{0,1,2,3,4,5,6}'::smallint[] end,
      coalesce((v_caps ->> 'pickup_start')::time, '08:00'),
      coalesce((v_caps ->> 'pickup_end')::time, '20:00'),
      nullif(btrim(coalesce(v_caps ->> 'handling_notes', '')), '')
    );
  end if;

  insert into public.organization_verification (organization_id, action, from_status, to_status, actor_id)
  values (v_org, 'submitted', null, 'pending', v_uid);

  perform private.notify_admins(
    'organization_submitted',
    format('New %s awaiting verification', case v_kind when 'business' then 'food business' else 'recipient organization' end),
    btrim(p ->> 'name'),
    '/admin/organizations?status=pending',
    'organization', v_org
  );
  return v_org;
end
$$;

-- -----------------------------------------------------------------------------
-- Listing lifecycle (business side)
-- -----------------------------------------------------------------------------
create or replace function api.publish_listing(p_listing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_org uuid := private.current_org_id();
  l public.food_listings;
begin
  select * into l from public.food_listings where id = p_listing for update;
  if l.id is null or l.organization_id is distinct from v_org then
    perform private.fail('not_found', 'Listing not found.');
  end if;
  if private.org_status(v_org) <> 'verified' then
    perform private.fail('organization_not_verified',
      'Your organization must be verified by a platform administrator before listings can be published to recipients.');
  end if;
  if l.status <> 'draft' then
    perform private.fail('invalid_transition', format('Only draft listings can be published (this one is %s).', l.status));
  end if;
  if l.collection_deadline <= now() then
    perform private.fail('deadline_passed', 'The collection deadline has already passed.');
  end if;
  if not l.allergens_confirmed then
    perform private.fail('allergens_unconfirmed', 'Confirm the allergen information before publishing.');
  end if;
  if not l.safety_attestation then
    perform private.fail('attestation_required', 'Confirm the food handling attestation before publishing.');
  end if;
  perform private.set_reason('Published to eligible recipients');
  update public.food_listings set status = 'available' where id = p_listing;
end
$$;

create or replace function private.cancel_listing_internal(p_listing uuid, p_reason text, p_by_admin boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.food_listings;
  r record;
begin
  select * into l from public.food_listings where id = p_listing for update;
  if l.status not in ('draft', 'available', 'reserved') then
    perform private.fail('invalid_transition',
      format('A %s listing cannot be cancelled. Cancel the active donation first.', replace(l.status, '_', ' ')));
  end if;
  for r in
    select * from public.donation_offers o where o.listing_id = p_listing and o.status = 'pending' for update
  loop
    update public.donation_offers
      set status = 'withdrawn', responded_at = now(), response_note = 'Listing cancelled'
      where id = r.id;
    perform private.notify_org(
      r.recipient_organization_id, 'offer_withdrawn',
      format('Listing cancelled: %s', l.title),
      case when p_by_admin then 'The listing was removed by a platform administrator.'
           else 'The business cancelled this listing.' end,
      '/app/recipient/donations', 'donation_offer', r.id);
  end loop;
  perform private.set_reason(coalesce(nullif(btrim(p_reason), ''), 'Cancelled'));
  update public.food_listings
    set status = 'cancelled', cancellation_reason = left(nullif(btrim(p_reason), ''), 500)
    where id = p_listing;
end
$$;

create or replace function api.cancel_listing(p_listing uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_owner uuid;
begin
  select organization_id into v_owner from public.food_listings where id = p_listing;
  if v_owner is null or v_owner is distinct from private.current_org_id() then
    perform private.fail('not_found', 'Listing not found.');
  end if;
  perform private.cancel_listing_internal(p_listing, p_reason, false);
end
$$;

-- -----------------------------------------------------------------------------
-- Offers (business → recipient) and requests (recipient → business)
-- -----------------------------------------------------------------------------
create or replace function api.create_offer(
  p_listing uuid, p_recipient uuid, p_quantity numeric, p_message text default null, p_match_score numeric default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_org uuid := private.current_org_id();
  l public.food_listings;
  r public.organizations;
  v_violations text[];
  v_id uuid;
begin
  if v_org is null or private.current_org_kind() <> 'business' then
    perform private.fail('not_authorized', 'Only food businesses can send offers.');
  end if;
  if private.org_status(v_org) <> 'verified' then
    perform private.fail('organization_not_verified', 'Your organization must be verified before sending offers.');
  end if;
  select * into l from public.food_listings where id = p_listing for update;
  if l.id is null or l.organization_id <> v_org then
    perform private.fail('not_found', 'Listing not found.');
  end if;
  if l.status not in ('available', 'reserved') then
    perform private.fail('listing_not_available', format('This listing is %s and cannot receive new offers.', replace(l.status, '_', ' ')));
  end if;
  if l.collection_deadline <= now() then
    perform private.fail('deadline_passed', 'The collection deadline has passed.');
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > l.quantity then
    perform private.fail('invalid_quantity', format('Offer between 0 and %s.', private.fmt_qty(l.quantity, l.unit)));
  end if;
  select * into r from public.organizations where id = p_recipient;
  if r.id is null or r.kind <> 'recipient' then
    perform private.fail('not_found', 'Recipient organization not found.');
  end if;
  if r.status <> 'verified' then
    perform private.fail('recipient_not_eligible', 'This recipient organization is not verified.');
  end if;
  v_violations := private.hard_eligibility_violations(p_listing, p_recipient);
  if cardinality(v_violations) > 0 then
    perform private.fail('recipient_not_eligible', array_to_string(v_violations, '; '));
  end if;
  if exists (select 1 from public.donation_offers o where o.listing_id = p_listing and o.recipient_organization_id = p_recipient and o.status = 'pending') then
    perform private.fail('offer_exists', 'There is already a pending offer or request between you and this recipient for this listing.');
  end if;

  insert into public.donation_offers (
    listing_id, business_organization_id, recipient_organization_id, direction, quantity, unit,
    message, match_score, expires_at, created_by, is_demo
  ) values (
    p_listing, v_org, p_recipient, 'offer', p_quantity, l.unit,
    nullif(left(btrim(coalesce(p_message, '')), 500), ''), p_match_score,
    least(l.collection_deadline, now() + make_interval(hours => private.setting_int('offer_expiry_hours', 24))),
    v_uid, l.is_demo
  ) returning id into v_id;

  if l.status = 'available' then
    perform private.set_reason(format('Offer sent to %s', r.name));
    update public.food_listings set status = 'reserved' where id = p_listing;
  end if;

  perform private.notify_org(
    p_recipient, 'offer_received',
    format('New food offer: %s', l.title),
    format('%s offered %s. Respond before %s.', private.org_name(v_org), private.fmt_qty(p_quantity, l.unit),
           to_char(least(l.collection_deadline, now() + make_interval(hours => private.setting_int('offer_expiry_hours', 24))) at time zone r.timezone, 'Dy DD Mon HH24:MI')),
    '/app/recipient/donations', 'donation_offer', v_id);
  return v_id;
end
$$;

create or replace function api.create_request(
  p_listing uuid, p_quantity numeric, p_message text default null, p_match_score numeric default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_org uuid := private.current_org_id();
  l public.food_listings;
  v_violations text[];
  v_id uuid;
begin
  if v_org is null or private.current_org_kind() <> 'recipient' then
    perform private.fail('not_authorized', 'Only recipient organizations can request food.');
  end if;
  if private.org_status(v_org) <> 'verified' then
    perform private.fail('organization_not_verified', 'Your organization must be verified before requesting food.');
  end if;
  select * into l from public.food_listings where id = p_listing for update;
  if l.id is null or private.org_status(l.organization_id) <> 'verified' then
    perform private.fail('not_found', 'Listing not found.');
  end if;
  if l.status not in ('available', 'reserved') then
    perform private.fail('listing_not_available', 'This food is no longer available.');
  end if;
  if l.collection_deadline <= now() then
    perform private.fail('deadline_passed', 'The collection deadline has passed.');
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > l.quantity then
    perform private.fail('invalid_quantity', format('Request between 0 and %s.', private.fmt_qty(l.quantity, l.unit)));
  end if;
  v_violations := private.hard_eligibility_violations(p_listing, v_org);
  if cardinality(v_violations) > 0 then
    perform private.fail('recipient_not_eligible', array_to_string(v_violations, '; '));
  end if;
  if exists (select 1 from public.donation_offers o where o.listing_id = p_listing and o.recipient_organization_id = v_org and o.status = 'pending') then
    perform private.fail('offer_exists', 'You already have a pending offer or request for this listing.');
  end if;

  insert into public.donation_offers (
    listing_id, business_organization_id, recipient_organization_id, direction, quantity, unit,
    message, match_score, expires_at, created_by, is_demo
  ) values (
    p_listing, l.organization_id, v_org, 'request', p_quantity, l.unit,
    nullif(left(btrim(coalesce(p_message, '')), 500), ''), p_match_score,
    least(l.collection_deadline, now() + make_interval(hours => private.setting_int('offer_expiry_hours', 24))),
    v_uid, l.is_demo
  ) returning id into v_id;

  if l.status = 'available' then
    perform private.set_reason(format('Requested by %s', private.org_name(v_org)));
    update public.food_listings set status = 'reserved' where id = p_listing;
  end if;

  perform private.notify_org(
    l.organization_id, 'request_received',
    format('New request: %s', l.title),
    format('%s requested %s.', private.org_name(v_org), private.fmt_qty(p_quantity, l.unit)),
    format('/app/business/surplus/%s', p_listing), 'donation_offer', v_id);
  return v_id;
end
$$;

-- Accept or decline a pending offer/request. Acceptance is atomic: the listing
-- row is locked, availability and the deadline are re-checked, a partial
-- quantity splits the remainder into a new listing, and every other pending
-- offer on the listing is superseded. Returns the donation id when accepted.
create or replace function api.respond_to_offer(
  p_offer uuid, p_accept boolean, p_quantity numeric default null, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_org uuid := private.current_org_id();
  o public.donation_offers;
  l public.food_listings;
  other record;
  v_qty numeric;
  v_violations text[];
  v_donation uuid;
  v_remainder uuid;
  v_orig_portions integer;
  v_notify_org uuid;
  v_counterparty_link text;
begin
  select * into o from public.donation_offers where id = p_offer for update;
  if o.id is null then
    perform private.fail('not_found', 'Offer not found.');
  end if;
  if (o.direction = 'offer' and v_org is distinct from o.recipient_organization_id)
     or (o.direction = 'request' and v_org is distinct from o.business_organization_id) then
    perform private.fail('not_authorized', 'Only the receiving organization can respond to this.');
  end if;
  if o.status <> 'pending' then
    perform private.fail('offer_not_pending', format('This %s has already been %s.', o.direction, o.status));
  end if;
  if o.expires_at <= now() then
    perform private.fail('offer_expired', format('This %s has expired.', o.direction));
  end if;
  if private.org_status(v_org) <> 'verified' then
    perform private.fail('organization_not_verified', 'Your organization must be verified to respond.');
  end if;

  v_notify_org := case o.direction when 'offer' then o.business_organization_id else o.recipient_organization_id end;
  v_counterparty_link := case o.direction when 'offer' then format('/app/business/surplus/%s', o.listing_id) else '/app/recipient/donations' end;

  if not p_accept then
    update public.donation_offers
      set status = 'declined', responded_by = v_uid, responded_at = now(),
          response_note = nullif(left(btrim(coalesce(p_note, '')), 500), '')
      where id = p_offer;
    perform private.release_listing_if_idle(o.listing_id);
    perform private.notify_org(
      v_notify_org, case o.direction when 'offer' then 'offer_declined' else 'request_declined' end,
      format('%s declined', initcap(o.direction)),
      format('%s declined the %s.', private.org_name(v_org), o.direction),
      v_counterparty_link, 'donation_offer', p_offer);
    return null;
  end if;

  -- Acceptance -----------------------------------------------------------
  select * into l from public.food_listings where id = o.listing_id for update;
  if l.status not in ('available', 'reserved') then
    perform private.fail('listing_not_available', 'This food has already been allocated or is no longer available.');
  end if;
  if l.collection_deadline <= now() then
    perform private.fail('deadline_passed', 'The collection deadline has passed, so this food can no longer be accepted.');
  end if;
  if private.org_status(o.business_organization_id) <> 'verified'
     or private.org_status(o.recipient_organization_id) <> 'verified' then
    perform private.fail('organization_not_verified', 'Both organizations must be verified.');
  end if;
  v_qty := coalesce(p_quantity, o.quantity);
  if v_qty <= 0 or v_qty > o.quantity or v_qty > l.quantity then
    perform private.fail('invalid_quantity',
      format('Accept between 0 and %s.', private.fmt_qty(least(o.quantity, l.quantity), l.unit)));
  end if;
  v_violations := private.hard_eligibility_violations(l.id, o.recipient_organization_id);
  if cardinality(v_violations) > 0 then
    perform private.fail('recipient_not_eligible', array_to_string(v_violations, '; '));
  end if;

  -- Partial acceptance: split the remainder into a new available listing.
  if v_qty < l.quantity then
    v_orig_portions := case when l.portions is null then null
                            else greatest(1, round(l.portions * v_qty / l.quantity))::integer end;
    perform private.set_reason(format('Remaining quantity relisted from listing %s', l.id));
    insert into public.food_listings (
      organization_id, parent_listing_id, title, description, category, quantity, unit, portions,
      prepared_at, available_from, collection_deadline, storage_requirement, dietary_tags, allergens,
      allergens_confirmed, ingredients, pickup_address, pickup_latitude, pickup_longitude, instructions,
      tags, status, ai_assisted, safety_attestation, is_demo, published_at, created_by
    ) values (
      l.organization_id, l.id, l.title, l.description, l.category, l.quantity - v_qty, l.unit,
      case when l.portions is null then null else greatest(1, l.portions - v_orig_portions) end,
      l.prepared_at, l.available_from, l.collection_deadline, l.storage_requirement, l.dietary_tags, l.allergens,
      l.allergens_confirmed, l.ingredients, l.pickup_address, l.pickup_latitude, l.pickup_longitude, l.instructions,
      l.tags, 'available', l.ai_assisted, l.safety_attestation, l.is_demo, now(), l.created_by
    ) returning id into v_remainder;
    insert into public.food_images (listing_id, organization_id, storage_path, content_type, size_bytes, alt_text, uploaded_by)
      select v_remainder, i.organization_id, i.storage_path, i.content_type, i.size_bytes, i.alt_text, i.uploaded_by
      from public.food_images i where i.listing_id = l.id;
    update public.food_listings set quantity = v_qty, portions = v_orig_portions where id = l.id;
  end if;

  insert into public.donations (
    listing_id, offer_id, business_organization_id, recipient_organization_id, quantity, unit, is_demo
  ) values (
    l.id, o.id, o.business_organization_id, o.recipient_organization_id, v_qty, l.unit, l.is_demo
  ) returning id into v_donation;

  update public.donation_offers
    set status = 'accepted', responded_by = v_uid, responded_at = now(),
        response_note = nullif(left(btrim(coalesce(p_note, '')), 500), '')
    where id = p_offer;

  for other in
    select * from public.donation_offers x where x.listing_id = l.id and x.status = 'pending' for update
  loop
    update public.donation_offers
      set status = 'superseded', responded_at = now(),
          response_note = case when v_remainder is not null then 'Partially allocated; the remaining quantity was relisted'
                               else 'Allocated to another recipient' end
      where id = other.id;
    perform private.notify_org(
      other.recipient_organization_id, 'offer_superseded',
      format('No longer available: %s', l.title),
      case when v_remainder is not null then 'This food was partly allocated to another recipient. The remaining quantity has been relisted.'
           else 'This food was allocated to another recipient.' end,
      case when v_remainder is not null then format('/app/recipient/listings/%s', v_remainder) else '/app/recipient/donations' end,
      'donation_offer', other.id);
  end loop;

  perform private.set_reason(format('Accepted by %s', private.org_name(o.recipient_organization_id)));
  update public.food_listings set status = 'accepted' where id = l.id;

  perform private.notify_org(
    v_notify_org, case o.direction when 'offer' then 'offer_accepted' else 'request_accepted' end,
    format('%s accepted: %s', initcap(o.direction), l.title),
    format('%s accepted %s. Next step: schedule the pickup.', private.org_name(v_org), private.fmt_qty(v_qty, l.unit)),
    format('/app/donations/%s', v_donation), 'donation', v_donation);
  return v_donation;
end
$$;

create or replace function api.withdraw_offer(p_offer uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_org uuid := private.current_org_id();
  o public.donation_offers;
begin
  select * into o from public.donation_offers where id = p_offer for update;
  if o.id is null
     or (o.direction = 'offer' and v_org is distinct from o.business_organization_id)
     or (o.direction = 'request' and v_org is distinct from o.recipient_organization_id) then
    perform private.fail('not_found', 'Offer not found.');
  end if;
  if o.status <> 'pending' then
    perform private.fail('offer_not_pending', format('This %s is already %s.', o.direction, o.status));
  end if;
  update public.donation_offers
    set status = 'withdrawn', responded_by = v_uid, responded_at = now(),
        response_note = nullif(left(btrim(coalesce(p_note, '')), 500), '')
    where id = p_offer;
  perform private.release_listing_if_idle(o.listing_id);
  perform private.notify_org(
    case o.direction when 'offer' then o.recipient_organization_id else o.business_organization_id end,
    'offer_withdrawn', format('%s withdrawn', initcap(o.direction)),
    format('%s withdrew the %s.', private.org_name(v_org), o.direction),
    case o.direction when 'offer' then '/app/recipient/donations' else format('/app/business/surplus/%s', o.listing_id) end,
    'donation_offer', p_offer);
end
$$;

-- -----------------------------------------------------------------------------
-- Pickup and handover
-- -----------------------------------------------------------------------------
create or replace function api.schedule_pickup(p_donation uuid, p_pickup_at timestamptz, p_notes text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_org uuid := private.current_org_id();
  d public.donations;
  l public.food_listings;
  v_event text;
begin
  select * into d from public.donations where id = p_donation for update;
  if d.id is null or v_org is null or v_org not in (d.business_organization_id, d.recipient_organization_id) then
    perform private.fail('not_found', 'Donation not found.');
  end if;
  if d.status not in ('accepted', 'pickup_scheduled') then
    perform private.fail('invalid_transition', format('Pickup cannot be scheduled for a %s donation.', replace(d.status, '_', ' ')));
  end if;
  select * into l from public.food_listings where id = d.listing_id for update;
  if p_pickup_at is null or p_pickup_at < now() - interval '10 minutes' then
    perform private.fail('invalid_pickup_time', 'Choose a pickup time in the future.');
  end if;
  if p_pickup_at > l.collection_deadline then
    perform private.fail('pickup_after_deadline', 'The pickup time must be before the collection deadline.');
  end if;
  if p_pickup_at < l.available_from then
    perform private.fail('invalid_pickup_time', 'The pickup time must be after the food becomes available.');
  end if;
  v_event := case when d.status = 'accepted' then 'scheduled' else 'rescheduled' end;
  update public.donations set status = 'pickup_scheduled', scheduled_pickup_at = p_pickup_at where id = p_donation;
  if l.status = 'accepted' then
    perform private.set_reason('Pickup scheduled');
    update public.food_listings set status = 'pickup_scheduled' where id = l.id;
  end if;
  insert into public.pickup_events (donation_id, event_type, scheduled_for, notes, actor_user_id, actor_organization_id)
  values (p_donation, v_event, p_pickup_at, nullif(left(btrim(coalesce(p_notes, '')), 500), ''), v_uid, v_org);
  perform private.notify_org(
    case when v_org = d.business_organization_id then d.recipient_organization_id else d.business_organization_id end,
    'pickup_scheduled',
    format('Pickup %s: %s', v_event, l.title),
    format('%s %s the pickup for %s.', private.org_name(v_org), v_event,
           to_char(p_pickup_at at time zone coalesce((select timezone from public.organizations where id = d.business_organization_id), 'UTC'), 'Dy DD Mon HH24:MI')),
    format('/app/donations/%s', p_donation), 'donation', p_donation);
end
$$;

-- Each party confirms the handover independently. The donation completes, and
-- exactly one impact record is created, only once BOTH have confirmed. The
-- verified quantity is the lower of the two confirmed quantities.
create or replace function api.confirm_handover(p_donation uuid, p_quantity numeric, p_note text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_org uuid := private.current_org_id();
  d public.donations;
  l public.food_listings;
  v_party text;
  v_business_qty numeric;
  v_recipient_qty numeric;
  v_verified numeric;
begin
  select * into d from public.donations where id = p_donation for update;
  if d.id is null or v_org is null or v_org not in (d.business_organization_id, d.recipient_organization_id) then
    perform private.fail('not_found', 'Donation not found.');
  end if;
  v_party := case when v_org = d.business_organization_id then 'business' else 'recipient' end;
  if d.status not in ('pickup_scheduled', 'handover_pending') then
    perform private.fail('invalid_transition', 'Schedule the pickup before confirming the handover.');
  end if;
  if p_quantity is null or p_quantity <= 0 then
    perform private.fail('invalid_quantity', 'Enter the quantity that actually changed hands. If nothing was collected, cancel the donation instead.');
  end if;
  if p_quantity > d.quantity then
    perform private.fail('invalid_quantity', format('The confirmed quantity cannot exceed the donated %s.', private.fmt_qty(d.quantity, d.unit)));
  end if;
  if exists (select 1 from public.handover_confirmations h where h.donation_id = p_donation and h.party = v_party) then
    perform private.fail('already_confirmed', 'Your organization has already confirmed this handover.');
  end if;

  insert into public.handover_confirmations (donation_id, party, organization_id, confirmed_by, confirmed_quantity, discrepancy_note)
  values (p_donation, v_party, v_org, v_uid, p_quantity, nullif(left(btrim(coalesce(p_note, '')), 500), ''));
  insert into public.pickup_events (donation_id, event_type, notes, actor_user_id, actor_organization_id)
  values (p_donation, case v_party when 'recipient' then 'collected' else 'handed_over' end,
          nullif(left(btrim(coalesce(p_note, '')), 500), ''), v_uid, v_org);
  if v_party = 'recipient' then
    update public.donations set collected_at = now() where id = p_donation;
  end if;

  select * into l from public.food_listings where id = d.listing_id for update;
  select h.confirmed_quantity into v_business_qty from public.handover_confirmations h where h.donation_id = p_donation and h.party = 'business';
  select h.confirmed_quantity into v_recipient_qty from public.handover_confirmations h where h.donation_id = p_donation and h.party = 'recipient';

  if d.status = 'pickup_scheduled' then
    update public.donations set status = 'handover_pending' where id = p_donation;
    if l.status = 'pickup_scheduled' then
      perform private.set_reason(format('%s confirmed the handover', initcap(v_party)));
      update public.food_listings set status = 'handover_pending' where id = l.id;
    end if;
  end if;

  if v_business_qty is null or v_recipient_qty is null then
    perform private.notify_org(
      case v_party when 'business' then d.recipient_organization_id else d.business_organization_id end,
      'handover_confirmed',
      format('Please confirm the handover: %s', l.title),
      format('%s confirmed %s. The donation completes when you confirm too.', private.org_name(v_org), private.fmt_qty(p_quantity, d.unit)),
      format('/app/donations/%s', p_donation), 'donation', p_donation);
    return 'handover_pending';
  end if;

  v_verified := least(v_business_qty, v_recipient_qty);
  update public.donations set status = 'completed', completed_at = now() where id = p_donation;
  perform private.set_reason('Handover confirmed by both organizations');
  update public.food_listings set status = 'completed' where id = l.id;

  insert into public.impact_records (
    donation_id, listing_id, business_organization_id, recipient_organization_id, category, unit,
    quantity_redistributed, quantity_kg, quantity_portions, business_confirmed_quantity,
    recipient_confirmed_quantity, discrepancy, is_demo
  ) values (
    d.id, l.id, d.business_organization_id, d.recipient_organization_id, l.category, d.unit,
    v_verified,
    case d.unit when 'kg' then v_verified when 'g' then v_verified / 1000 end,
    case d.unit when 'portions' then v_verified end,
    v_business_qty, v_recipient_qty, abs(v_business_qty - v_recipient_qty), d.is_demo
  );

  perform private.notify_org(d.business_organization_id, 'donation_completed',
    format('Donation completed: %s', l.title),
    format('%s verified as redistributed.', private.fmt_qty(v_verified, d.unit)),
    format('/app/donations/%s', p_donation), 'donation', p_donation);
  perform private.notify_org(d.recipient_organization_id, 'donation_completed',
    format('Donation completed: %s', l.title),
    format('%s verified as received.', private.fmt_qty(v_verified, d.unit)),
    format('/app/donations/%s', p_donation), 'donation', p_donation);
  return 'completed';
end
$$;

create or replace function private.cancel_donation_internal(p_donation uuid, p_reason text, p_actor_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.donations;
  l public.food_listings;
begin
  select * into d from public.donations where id = p_donation for update;
  select * into l from public.food_listings where id = d.listing_id for update;
  update public.donations
    set status = 'cancelled', cancellation_reason = left(btrim(p_reason), 500), cancelled_by = auth.uid()
    where id = p_donation;
  insert into public.pickup_events (donation_id, event_type, notes, actor_user_id, actor_organization_id)
  values (p_donation, 'cancelled', left(btrim(p_reason), 500), auth.uid(), p_actor_org);
  if l.status in ('accepted', 'pickup_scheduled', 'handover_pending') then
    if l.collection_deadline > now() and l.status <> 'handover_pending' then
      perform private.set_reason('Donation cancelled; listing returned to available');
      update public.food_listings set status = 'available' where id = l.id;
    elsif l.status = 'handover_pending' then
      perform private.set_reason('Donation cancelled during handover review');
      update public.food_listings set status = 'cancelled', cancellation_reason = left(btrim(p_reason), 500) where id = l.id;
    else
      perform private.set_reason('Donation cancelled after the collection deadline');
      update public.food_listings set status = 'expired' where id = l.id;
    end if;
  end if;
  perform private.notify_org(d.business_organization_id, 'donation_cancelled',
    format('Donation cancelled: %s', l.title), left(btrim(p_reason), 300),
    format('/app/donations/%s', p_donation), 'donation', p_donation);
  perform private.notify_org(d.recipient_organization_id, 'donation_cancelled',
    format('Donation cancelled: %s', l.title), left(btrim(p_reason), 300),
    format('/app/donations/%s', p_donation), 'donation', p_donation);
end
$$;

create or replace function api.cancel_donation(p_donation uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_org uuid := private.current_org_id();
  d public.donations;
begin
  select * into d from public.donations where id = p_donation for update;
  if d.id is null or v_org is null or v_org not in (d.business_organization_id, d.recipient_organization_id) then
    perform private.fail('not_found', 'Donation not found.');
  end if;
  if d.status not in ('accepted', 'pickup_scheduled') then
    perform private.fail('invalid_transition',
      'Only donations awaiting pickup can be cancelled. Report a problem if a handover is disputed.');
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    perform private.fail('invalid_input', 'Give a short reason for cancelling.');
  end if;
  perform private.cancel_donation_internal(p_donation, p_reason, v_org);
end
$$;

-- -----------------------------------------------------------------------------
-- Reported issues
-- -----------------------------------------------------------------------------
create or replace function api.report_issue(
  p_subject_type text, p_subject_id uuid, p_category text, p_description text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_org uuid := private.current_org_id();
  v_subject_org uuid;
  v_id uuid;
begin
  if p_subject_type = 'listing' then
    select l.organization_id into v_subject_org from public.food_listings l where l.id = p_subject_id;
    if v_subject_org is null or not (
      v_subject_org = v_org or private.listing_involves_current_org(p_subject_id)
      or exists (select 1 from public.food_listings l where l.id = p_subject_id and l.status in ('available', 'reserved'))
    ) then
      perform private.fail('not_found', 'Listing not found.');
    end if;
  elsif p_subject_type = 'donation' then
    select case when d.business_organization_id = v_org then d.recipient_organization_id else d.business_organization_id end
      into v_subject_org
      from public.donations d
      where d.id = p_subject_id and v_org in (d.business_organization_id, d.recipient_organization_id);
    if v_subject_org is null then
      perform private.fail('not_found', 'Donation not found.');
    end if;
  elsif p_subject_type = 'organization' then
    if not exists (select 1 from public.organizations o where o.id = p_subject_id) then
      perform private.fail('not_found', 'Organization not found.');
    end if;
    v_subject_org := p_subject_id;
  elsif p_subject_type <> 'platform' then
    perform private.fail('invalid_input', 'Unknown report subject.');
  end if;

  insert into public.reported_issues (
    reporter_user_id, reporter_organization_id, subject_type, subject_id, subject_organization_id, category, description
  ) values (
    v_uid, v_org, p_subject_type, case when p_subject_type = 'platform' then null else p_subject_id end,
    v_subject_org, p_category, btrim(p_description)
  ) returning id into v_id;

  perform private.notify_admins('issue_reported', format('New report: %s', replace(p_category, '_', ' ')),
    left(btrim(p_description), 300), '/admin/reports', 'reported_issue', v_id);
  return v_id;
end
$$;

-- -----------------------------------------------------------------------------
-- Administration (platform administrators only)
-- -----------------------------------------------------------------------------
create or replace function private.require_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := private.require_user();
begin
  if not private.is_admin() then
    perform private.fail('not_authorized', 'Administrator access required.');
  end if;
  return v_uid;
end
$$;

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

create or replace function api.admin_cancel_listing(p_listing uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_admin();
  v_org uuid;
  v_title text;
begin
  select organization_id, title into v_org, v_title from public.food_listings where id = p_listing;
  if v_org is null then
    perform private.fail('not_found', 'Listing not found.');
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then
    perform private.fail('invalid_input', 'Explain why the listing is being removed.');
  end if;
  perform private.cancel_listing_internal(p_listing, 'Removed by administrator: ' || btrim(p_reason), true);
  perform private.notify_org(v_org, 'listing_expired', format('Listing removed: %s', v_title),
    'A platform administrator removed this listing: ' || left(btrim(p_reason), 250),
    format('/app/business/surplus/%s', p_listing), 'listing', p_listing);
end
$$;

create or replace function api.admin_cancel_donation(p_donation uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_admin();
  d public.donations;
begin
  select * into d from public.donations where id = p_donation for update;
  if d.id is null then
    perform private.fail('not_found', 'Donation not found.');
  end if;
  if d.status not in ('accepted', 'pickup_scheduled', 'handover_pending') then
    perform private.fail('invalid_transition', format('A %s donation cannot be cancelled.', d.status));
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then
    perform private.fail('invalid_input', 'Explain why the donation is being cancelled.');
  end if;
  perform private.cancel_donation_internal(p_donation, 'Cancelled by administrator: ' || btrim(p_reason), null);
end
$$;

create or replace function api.admin_update_issue(p_issue uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_admin();
  i public.reported_issues;
begin
  select * into i from public.reported_issues where id = p_issue for update;
  if i.id is null then
    perform private.fail('not_found', 'Report not found.');
  end if;
  if p_status not in ('open', 'investigating', 'resolved', 'dismissed') then
    perform private.fail('invalid_input', 'Unknown status.');
  end if;
  if p_status in ('resolved', 'dismissed') and (p_note is null or char_length(btrim(p_note)) < 5) then
    perform private.fail('invalid_input', 'Add a resolution note.');
  end if;
  update public.reported_issues
    set status = p_status,
        resolution_note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 2000), ''), resolution_note),
        resolved_by = case when p_status in ('resolved', 'dismissed') then v_uid else null end,
        resolved_at = case when p_status in ('resolved', 'dismissed') then now() else null end
    where id = p_issue;
  if i.reporter_organization_id is not null then
    perform private.notify_org(i.reporter_organization_id, 'issue_updated',
      format('Your report is now %s', p_status), nullif(left(btrim(coalesce(p_note, '')), 300), ''),
      '/app/settings', 'reported_issue', p_issue);
  end if;
end
$$;

create or replace function api.admin_update_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_admin();
  v_sum numeric;
begin
  if p_key = 'match_weights' then
    if jsonb_typeof(p_value) <> 'object'
       or (select count(*) from jsonb_object_keys(p_value)) <> 5
       or not (p_value ?& array['capacity', 'urgency', 'distance', 'category', 'handling']) then
      perform private.fail('invalid_input', 'Weights must define capacity, urgency, distance, category and handling.');
    end if;
    if exists (
      select 1 from jsonb_each(p_value) e
      where jsonb_typeof(e.value) <> 'number' or (e.value #>> '{}')::numeric < 0 or (e.value #>> '{}')::numeric > 1
    ) then
      perform private.fail('invalid_input', 'Each weight must be a number between 0 and 1.');
    end if;
    select sum((e.value #>> '{}')::numeric) into v_sum from jsonb_each(p_value) e;
    if abs(v_sum - 1) > 0.001 then
      perform private.fail('invalid_input', format('Weights must sum to 1 (they sum to %s).', round(v_sum, 3)));
    end if;
  elsif p_key = 'offer_expiry_hours' then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric not between 1 and 168
       or (p_value #>> '{}')::numeric <> round((p_value #>> '{}')::numeric) then
      perform private.fail('invalid_input', 'Offer expiry must be a whole number of hours between 1 and 168.');
    end if;
  else
    perform private.fail('invalid_input', 'Unknown setting.');
  end if;
  update public.platform_settings set value = p_value, updated_by = v_uid, updated_at = now() where key = p_key;
end
$$;

-- -----------------------------------------------------------------------------
-- Maintenance: expire offers & listings, raise deadline warnings.
-- Run by the application server (system connection) on a schedule and lazily.
-- -----------------------------------------------------------------------------
create or replace function private.run_maintenance() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_offers integer := 0;
  v_listings integer := 0;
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

  return jsonb_build_object('expired_offers', v_offers, 'expired_listings', v_listings, 'deadline_warnings', v_warnings, 'ran_at', now());
end
$$;

-- -----------------------------------------------------------------------------
-- Privileges for workflow functions
-- -----------------------------------------------------------------------------
revoke all on schema api from public;
grant usage on schema api to authenticated;
revoke all on all functions in schema api from public, anon;
grant execute on all functions in schema api to authenticated;
alter default privileges in schema api revoke execute on functions from public;

-- New private helpers stay internal (only the owner / server may call them).
revoke all on all functions in schema private from public, anon, authenticated;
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
