-- =============================================================================
-- REPLATE AI — 0100 Foundation
-- Schemas, shared helpers, reference data, identity & organisations, platform
-- settings, audit logging, notifications and rate limiting.
-- =============================================================================

create schema if not exists private;  -- internal helpers; never exposed through the Supabase Data API
create schema if not exists api;      -- SECURITY DEFINER workflow functions called by the application server

-- -----------------------------------------------------------------------------
-- Generic helpers
-- -----------------------------------------------------------------------------
create or replace function private.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- Raise a domain error. `message` is a stable machine-readable code that the
-- application maps to UI copy; `detail` carries a human-readable explanation.
create or replace function private.fail(p_code text, p_detail text default null) returns void
language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = p_code, detail = coalesce(p_detail, p_code);
end
$$;

-- -----------------------------------------------------------------------------
-- Reference data
-- -----------------------------------------------------------------------------
create table public.food_categories (
  slug text primary key check (slug ~ '^[a-z_]+$'),
  label text not null,
  description text,
  sort_order smallint not null default 0
);

insert into public.food_categories (slug, label, description, sort_order) values
  ('prepared_meals', 'Prepared meals', 'Cooked dishes and ready-to-eat meals', 1),
  ('bakery', 'Bakery', 'Bread, pastries and other baked goods', 2),
  ('fruits', 'Fruits', 'Whole or cut fruit', 3),
  ('vegetables', 'Vegetables', 'Whole or prepared vegetables', 4),
  ('dairy', 'Dairy', 'Milk, yoghurt, cheese and other dairy products', 5),
  ('packaged_food', 'Packaged food', 'Sealed, labelled packaged products', 6),
  ('other', 'Other', 'Food that does not fit another category', 7)
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- Identity
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text check (full_name is null or char_length(full_name) <= 120),
  is_platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

-- Platform-admin status can only be granted by a privileged connection
-- (scripts/grant-admin), never by an end-user session.
create or replace function private.profiles_guard() returns trigger
language plpgsql as $$
begin
  if new.is_platform_admin is distinct from old.is_platform_admin
     and current_user in ('authenticated', 'anon') then
    perform private.fail('not_authorized', 'Administrator status cannot be changed by users.');
  end if;
  if new.id <> old.id then
    perform private.fail('not_authorized', 'Profile identifiers are immutable.');
  end if;
  return new;
end
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function private.profiles_guard();

-- Create a profile for every new auth user (Supabase Auth or the local adapter).
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120), '')
  )
  on conflict (id) do nothing;
  return new;
end
$$;

create or replace function private.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = coalesce(new.email, '') where id = new.id;
  end if;
  return new;
end
$$;

drop trigger if exists replate_on_auth_user_created on auth.users;
create trigger replate_on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

drop trigger if exists replate_on_auth_user_email_changed on auth.users;
create trigger replate_on_auth_user_email_changed after update of email on auth.users
  for each row execute function private.handle_user_email_change();

-- -----------------------------------------------------------------------------
-- Organisations
-- -----------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('business', 'recipient')),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  org_type text not null check (org_type ~ '^[a-z_]{2,40}$'),
  description text check (description is null or char_length(description) <= 1000),
  contact_name text not null check (char_length(btrim(contact_name)) between 2 and 120),
  contact_email text not null check (
    char_length(contact_email) <= 254 and contact_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  contact_phone text not null check (char_length(btrim(contact_phone)) between 5 and 32),
  address_line text not null check (char_length(btrim(address_line)) between 3 and 200),
  city text not null check (char_length(btrim(city)) between 2 and 80),
  postal_code text not null check (char_length(btrim(postal_code)) between 2 and 16),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected', 'suspended')),
  status_reason text check (status_reason is null or char_length(status_reason) <= 1000),
  verified_at timestamptz,
  is_demo boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organizations_coordinates_pair check ((latitude is null) = (longitude is null))
);

create index organizations_kind_status_idx on public.organizations (kind, status);
create index organizations_created_at_idx on public.organizations (created_at desc);

create trigger organizations_set_updated_at before update on public.organizations
  for each row execute function private.set_updated_at();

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
    if current_user in ('authenticated', 'anon') and (
      new.status is distinct from old.status
      or new.is_demo is distinct from old.is_demo
      or new.created_by is distinct from old.created_by
      or new.verified_at is distinct from old.verified_at
    ) then
      perform private.fail('not_authorized', 'Verification fields are managed by platform administrators.');
    end if;
  end if;
  return new;
end
$$;

create trigger organizations_guard before insert or update on public.organizations
  for each row execute function private.organizations_guard();

create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'manager', 'staff')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id),
  -- MVP constraint: an account belongs to exactly one organisation.
  constraint organization_members_one_org_per_user unique (user_id)
);

create table public.organization_verification (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  action text not null check (action in ('submitted', 'verified', 'rejected', 'suspended', 'reinstated', 'returned_to_review')),
  from_status text,
  to_status text not null,
  notes text check (notes is null or char_length(notes) <= 1000),
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index organization_verification_org_idx on public.organization_verification (organization_id, created_at desc);

-- Recipient receiving capabilities (1:1 with recipient organisations).
create table public.recipient_capabilities (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  capacity_kg_per_day numeric(10, 2) not null default 0 check (capacity_kg_per_day between 0 and 100000),
  capacity_portions_per_day integer not null default 0 check (capacity_portions_per_day between 0 and 1000000),
  accepted_categories text[] not null default '{}' check (
    accepted_categories <@ array['prepared_meals', 'bakery', 'fruits', 'vegetables', 'dairy', 'packaged_food', 'other']::text[]
  ),
  preferred_categories text[] not null default '{}' check (
    preferred_categories <@ array['prepared_meals', 'bakery', 'fruits', 'vegetables', 'dairy', 'packaged_food', 'other']::text[]
  ),
  required_dietary_tags text[] not null default '{}' check (
    required_dietary_tags <@ array['vegetarian', 'vegan', 'halal', 'kosher', 'gluten_free', 'dairy_free', 'nut_free']::text[]
  ),
  excluded_allergens text[] not null default '{}' check (
    excluded_allergens <@ array['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soybeans', 'milk', 'tree_nuts',
                                'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs']::text[]
  ),
  has_refrigeration boolean not null default false,
  has_freezer boolean not null default false,
  has_hot_holding boolean not null default false,
  has_refrigerated_transport boolean not null default false,
  max_pickup_radius_km numeric(6, 2) not null default 15 check (max_pickup_radius_km > 0 and max_pickup_radius_km <= 500),
  pickup_days smallint[] not null default '{0,1,2,3,4,5,6}' check (
    cardinality(pickup_days) >= 1 and pickup_days <@ '{0,1,2,3,4,5,6}'::smallint[]
  ),
  pickup_start time not null default '08:00',
  pickup_end time not null default '20:00',
  handling_notes text check (handling_notes is null or char_length(handling_notes) <= 1000),
  updated_at timestamptz not null default now(),
  constraint recipient_capabilities_window check (pickup_end > pickup_start),
  constraint recipient_capabilities_some_capacity check (capacity_kg_per_day > 0 or capacity_portions_per_day > 0),
  constraint recipient_capabilities_accepts_something check (cardinality(accepted_categories) >= 1)
);

create trigger recipient_capabilities_set_updated_at before update on public.recipient_capabilities
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Session helpers used by RLS policies and workflow functions.
-- SECURITY DEFINER so policies can consult membership without recursive RLS.
-- -----------------------------------------------------------------------------
create or replace function private.current_org_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.organization_id from public.organization_members m where m.user_id = auth.uid()
$$;

create or replace function private.current_member_role() returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.organization_members m where m.user_id = auth.uid()
$$;

create or replace function private.current_org_kind() returns text
language sql stable security definer set search_path = '' as $$
  select o.kind from public.organizations o
  join public.organization_members m on m.organization_id = o.id
  where m.user_id = auth.uid()
$$;

create or replace function private.current_org_status() returns text
language sql stable security definer set search_path = '' as $$
  select o.status from public.organizations o
  join public.organization_members m on m.organization_id = o.id
  where m.user_id = auth.uid()
$$;

create or replace function private.org_status(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select o.status from public.organizations o where o.id = p_org
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_platform_admin from public.profiles p where p.id = auth.uid()), false)
$$;

create or replace function private.shares_org(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members a
    join public.organization_members b on b.organization_id = a.organization_id
    where a.user_id = auth.uid() and b.user_id = p_user
  )
$$;

-- -----------------------------------------------------------------------------
-- Platform settings (administrator-managed configuration)
-- -----------------------------------------------------------------------------
create table public.platform_settings (
  key text primary key check (key ~ '^[a-z_]+$'),
  value jsonb not null,
  description text,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (key, value, description) values
  ('match_weights',
   '{"capacity": 0.30, "urgency": 0.25, "distance": 0.20, "category": 0.15, "handling": 0.10}'::jsonb,
   'Match AI weights: S = 0.30C + 0.25U + 0.20D + 0.15T + 0.10H. Must sum to 1.'),
  ('offer_expiry_hours', '24'::jsonb,
   'Maximum lifetime of an offer or request in hours (always capped at the collection deadline).')
on conflict (key) do nothing;

create or replace function private.setting_int(p_key text, p_default integer) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select (s.value #>> '{}')::integer from public.platform_settings s where s.key = p_key), p_default)
$$;

-- -----------------------------------------------------------------------------
-- Audit log (append-only)
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_user_id uuid,          -- no FK: history must survive account deletion
  actor_org_id uuid,
  organization_id uuid,        -- organisation whose members may read the entry
  counterparty_org_id uuid,    -- second organisation for cross-organisation records
  action text not null,
  entity_type text not null,
  entity_id text,
  source text not null default 'db_trigger' check (source in ('db_trigger', 'workflow', 'app', 'system')),
  old_data jsonb,
  new_data jsonb,
  metadata jsonb not null default '{}'::jsonb
);

create index audit_logs_org_idx on public.audit_logs (organization_id, occurred_at desc);
create index audit_logs_counterparty_idx on public.audit_logs (counterparty_org_id, occurred_at desc)
  where counterparty_org_id is not null;
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_occurred_idx on public.audit_logs (occurred_at desc);

create or replace function private.audit_row_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb;
  v_old_diff jsonb;
  v_new_diff jsonb;
  v_org uuid;
begin
  v_row := coalesce(v_new, v_old);
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, n.value), '{}'::jsonb) into v_new_diff
    from jsonb_each(v_new) n
    where n.key not in ('updated_at', 'status_changed_at') and (v_old -> n.key) is distinct from n.value;
    if v_new_diff = '{}'::jsonb then
      return null;  -- nothing meaningful changed
    end if;
    select coalesce(jsonb_object_agg(o.key, o.value), '{}'::jsonb) into v_old_diff
    from jsonb_each(v_old) o where v_new_diff ? o.key;
  else
    v_old_diff := v_old;
    v_new_diff := v_new;
  end if;

  v_org := coalesce(
    (v_row ->> 'organization_id')::uuid,
    (v_row ->> 'business_organization_id')::uuid,
    (v_row ->> 'reporter_organization_id')::uuid,
    case when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid end
  );

  insert into public.audit_logs (
    actor_user_id, actor_org_id, organization_id, counterparty_org_id,
    action, entity_type, entity_id, source, old_data, new_data
  ) values (
    auth.uid(), private.current_org_id(), v_org, (v_row ->> 'recipient_organization_id')::uuid,
    tg_table_name || '.' || lower(tg_op), tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'donation_id', v_row ->> 'organization_id', v_row ->> 'key'),
    'db_trigger', v_old_diff, v_new_diff
  );
  return null;
end
$$;

create trigger audit_profiles after update on public.profiles
  for each row execute function private.audit_row_change();
create trigger audit_organizations after insert or update or delete on public.organizations
  for each row execute function private.audit_row_change();
create trigger audit_organization_members after insert or update or delete on public.organization_members
  for each row execute function private.audit_row_change();
create trigger audit_recipient_capabilities after insert or update on public.recipient_capabilities
  for each row execute function private.audit_row_change();
create trigger audit_platform_settings after insert or update on public.platform_settings
  for each row execute function private.audit_row_change();

-- -----------------------------------------------------------------------------
-- Notifications
-- -----------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete cascade,
  type text not null check (type in (
    'offer_received', 'request_received', 'offer_accepted', 'offer_declined', 'request_accepted',
    'request_declined', 'offer_withdrawn', 'offer_superseded', 'offer_expired', 'pickup_scheduled',
    'handover_confirmed', 'donation_completed', 'donation_cancelled', 'listing_expired',
    'deadline_approaching', 'forecast_ready', 'organization_submitted', 'organization_verified',
    'organization_rejected', 'organization_suspended', 'organization_reinstated', 'issue_reported',
    'issue_updated'
  )),
  title text not null check (char_length(title) <= 200),
  body text check (body is null or char_length(body) <= 1000),
  link text check (link is null or (link ~ '^/[A-Za-z0-9/_?=&.%-]*$' and char_length(link) <= 300)),
  entity_type text,
  entity_id uuid,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
create unique index notifications_dedupe_idx on public.notifications (user_id, dedupe_key) where dedupe_key is not null;

create or replace function private.notify_org(
  p_org uuid, p_type text, p_title text, p_body text, p_link text,
  p_entity_type text default null, p_entity_id uuid default null, p_dedupe text default null
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, organization_id, type, title, body, link, entity_type, entity_id, dedupe_key)
  select m.user_id, p_org, p_type, left(p_title, 200), left(p_body, 1000), p_link, p_entity_type, p_entity_id, p_dedupe
  from public.organization_members m
  where m.organization_id = p_org
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing
$$;

create or replace function private.notify_admins(
  p_type text, p_title text, p_body text, p_link text,
  p_entity_type text default null, p_entity_id uuid default null
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, link, entity_type, entity_id)
  select p.id, p_type, left(p_title, 200), left(p_body, 1000), p_link, p_entity_type, p_entity_id
  from public.profiles p
  where p.is_platform_admin
$$;

-- -----------------------------------------------------------------------------
-- Rate limiting (fixed windows, shared across serverless instances)
-- -----------------------------------------------------------------------------
create table private.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);

create or replace function private.rate_limit_hit(p_key text, p_max integer, p_window_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into private.rate_limits (key, window_start, hits) values (p_key, v_window, 1)
  on conflict (key, window_start) do update set hits = private.rate_limits.hits + 1
  returning hits into v_hits;
  if random() < 0.02 then
    delete from private.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_max;
end
$$;
