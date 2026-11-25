-- =============================================================================
-- REPLATE AI — 0200 Food operations
-- Surplus listings (with an enforced lifecycle), listing images, status
-- history, historical demand observations and waste logs.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Listing lifecycle. The application mirrors this table in
-- apps/web/lib/domain/listing-lifecycle.ts and an integration test asserts the
-- two definitions are identical.
-- -----------------------------------------------------------------------------
create table private.listing_status_transitions (
  from_status text not null,
  to_status text not null,
  primary key (from_status, to_status)
);

insert into private.listing_status_transitions (from_status, to_status) values
  ('draft', 'available'),
  ('draft', 'cancelled'),
  ('available', 'reserved'),
  ('available', 'accepted'),
  ('available', 'expired'),
  ('available', 'cancelled'),
  ('reserved', 'available'),
  ('reserved', 'accepted'),
  ('reserved', 'expired'),
  ('reserved', 'cancelled'),
  ('accepted', 'pickup_scheduled'),
  ('accepted', 'available'),
  ('accepted', 'expired'),
  ('accepted', 'cancelled'),
  ('pickup_scheduled', 'handover_pending'),
  ('pickup_scheduled', 'available'),
  ('pickup_scheduled', 'expired'),
  ('pickup_scheduled', 'cancelled'),
  ('handover_pending', 'completed'),
  ('handover_pending', 'cancelled');  -- administrator dispute resolution only

create table public.food_listings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  parent_listing_id uuid references public.food_listings (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text check (description is null or char_length(description) <= 2000),
  category text not null references public.food_categories (slug),
  quantity numeric(12, 3) not null check (quantity > 0 and quantity <= 1000000),
  unit text not null check (unit in ('kg', 'g', 'portions')),
  portions integer check (portions is null or (portions > 0 and portions <= 1000000)),
  prepared_at timestamptz,
  available_from timestamptz not null,
  collection_deadline timestamptz not null,
  storage_requirement text not null check (storage_requirement in ('ambient', 'refrigerated', 'frozen', 'hot_holding')),
  dietary_tags text[] not null default '{}' check (
    dietary_tags <@ array['vegetarian', 'vegan', 'halal', 'kosher', 'gluten_free', 'dairy_free', 'nut_free']::text[]
  ),
  allergens text[] not null default '{}' check (
    allergens <@ array['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soybeans', 'milk', 'tree_nuts',
                       'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs']::text[]
  ),
  allergens_confirmed boolean not null default false,
  ingredients text check (ingredients is null or char_length(ingredients) <= 2000),
  pickup_address text not null check (char_length(btrim(pickup_address)) between 3 and 240),
  pickup_latitude double precision check (pickup_latitude between -90 and 90),
  pickup_longitude double precision check (pickup_longitude between -180 and 180),
  instructions text check (instructions is null or char_length(instructions) <= 1000),
  tags text[] not null default '{}' check (cardinality(tags) <= 12),
  status text not null default 'draft' check (status in (
    'draft', 'available', 'reserved', 'accepted', 'pickup_scheduled', 'handover_pending', 'completed', 'expired', 'cancelled'
  )),
  status_changed_at timestamptz not null default now(),
  cancellation_reason text check (cancellation_reason is null or char_length(cancellation_reason) <= 500),
  ai_assisted boolean not null default false,
  safety_attestation boolean not null default false,
  is_demo boolean not null default false,
  published_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint food_listings_window check (collection_deadline > available_from),
  constraint food_listings_prepared_before_deadline check (prepared_at is null or prepared_at <= collection_deadline),
  constraint food_listings_coordinates_pair check ((pickup_latitude is null) = (pickup_longitude is null)),
  constraint food_listings_portions_only_for_mass check (unit <> 'portions' or portions is null)
);

create index food_listings_org_status_idx on public.food_listings (organization_id, status, collection_deadline);
create index food_listings_open_idx on public.food_listings (collection_deadline) where status in ('available', 'reserved');
create index food_listings_parent_idx on public.food_listings (parent_listing_id) where parent_listing_id is not null;
create index food_listings_created_idx on public.food_listings (organization_id, created_at desc);

create trigger food_listings_set_updated_at before update on public.food_listings
  for each row execute function private.set_updated_at();

create or replace function private.food_listings_guard() returns trigger
language plpgsql as $$
declare
  v_content_changed boolean;
begin
  if new.organization_id <> old.organization_id or new.created_by is distinct from old.created_by then
    perform private.fail('not_authorized', 'A listing cannot be moved to another organization.');
  end if;

  if new.status is distinct from old.status then
    if not exists (
      select 1 from private.listing_status_transitions t
      where t.from_status = old.status and t.to_status = new.status
    ) then
      perform private.fail('invalid_transition', format('A listing cannot move from %s to %s.', old.status, new.status));
    end if;
    new.status_changed_at := now();
    if new.status = 'available' and new.published_at is null then
      new.published_at := now();
    end if;
  end if;

  -- End users may only edit listing content while it is a draft or available
  -- with no engagement. Workflow functions (SECURITY DEFINER) run as the table
  -- owner and may adjust quantity when splitting a partial acceptance.
  if current_user in ('authenticated', 'anon') then
    v_content_changed := (to_jsonb(new) - array['status', 'status_changed_at', 'updated_at', 'published_at', 'cancellation_reason'])
                         is distinct from
                         (to_jsonb(old) - array['status', 'status_changed_at', 'updated_at', 'published_at', 'cancellation_reason']);
    if v_content_changed and old.status not in ('draft', 'available') then
      perform private.fail('listing_locked', 'This listing can no longer be edited because recipients are engaged with it.');
    end if;
    if v_content_changed and new.collection_deadline <= now() and new.collection_deadline is distinct from old.collection_deadline then
      perform private.fail('deadline_passed', 'The collection deadline must be in the future.');
    end if;
  end if;
  return new;
end
$$;

create trigger food_listings_guard before update on public.food_listings
  for each row execute function private.food_listings_guard();

-- Status history (every lifecycle change, including creation).
create table public.listing_status_history (
  id bigint generated always as identity primary key,
  listing_id uuid not null references public.food_listings (id) on delete cascade,
  from_status text,
  to_status text not null,
  reason text,
  actor_user_id uuid,
  created_at timestamptz not null default now()
);

create index listing_status_history_listing_idx on public.listing_status_history (listing_id, created_at);

create or replace function private.food_listings_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.listing_status_history (listing_id, from_status, to_status, reason, actor_user_id)
    values (new.id, null, new.status,
            coalesce(nullif(current_setting('replate.transition_reason', true), ''), 'Listing created'), auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.listing_status_history (listing_id, from_status, to_status, reason, actor_user_id)
    values (new.id, old.status, new.status, nullif(current_setting('replate.transition_reason', true), ''), auth.uid());
  end if;
  return null;
end
$$;

create trigger food_listings_history after insert or update of status on public.food_listings
  for each row execute function private.food_listings_history();

create trigger audit_food_listings after insert or update or delete on public.food_listings
  for each row execute function private.audit_row_change();

-- -----------------------------------------------------------------------------
-- Listing images (objects live in Supabase Storage or local disk storage)
-- -----------------------------------------------------------------------------
create table public.food_images (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.food_listings (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  storage_path text not null check (
    char_length(storage_path) <= 300 and storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
  ),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  alt_text text check (alt_text is null or char_length(alt_text) <= 200),
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint food_images_path_in_org_folder check (starts_with(storage_path, organization_id::text || '/'))
);

create index food_images_listing_idx on public.food_images (listing_id);

create trigger audit_food_images after insert or delete on public.food_images
  for each row execute function private.audit_row_change();

-- -----------------------------------------------------------------------------
-- Historical demand (Predict AI training data)
-- -----------------------------------------------------------------------------
create table public.demand_datasets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  source text not null check (source in ('csv', 'manual', 'synthetic_demo')),
  filename text check (filename is null or char_length(filename) <= 200),
  checksum text check (checksum is null or checksum ~ '^[a-f0-9]{64}$'),
  row_count integer not null default 0 check (row_count >= 0),
  rejected_count integer not null default 0 check (rejected_count >= 0),
  date_start date,
  date_end date,
  is_synthetic boolean not null default false,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index demand_datasets_org_idx on public.demand_datasets (organization_id, created_at desc);

create trigger audit_demand_datasets after insert or delete on public.demand_datasets
  for each row execute function private.audit_row_change();

create table public.demand_observations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  dataset_id uuid references public.demand_datasets (id) on delete cascade,
  observed_on date not null,
  weekday smallint generated always as (extract(isodow from observed_on)::smallint) stored,  -- 1 = Monday … 7 = Sunday
  menu_item text not null check (char_length(btrim(menu_item)) between 1 and 120),
  category text references public.food_categories (slug),
  quantity_prepared numeric(12, 3) not null check (quantity_prepared >= 0),
  quantity_served numeric(12, 3) not null check (quantity_served >= 0),
  quantity_discarded numeric(12, 3) check (quantity_discarded is null or quantity_discarded >= 0),
  unit text not null check (unit in ('kg', 'g', 'portions')),
  expected_customers integer check (expected_customers is null or expected_customers >= 0),
  actual_customers integer check (actual_customers is null or actual_customers >= 0),
  is_holiday boolean not null default false,
  special_event text check (special_event is null or char_length(special_event) <= 120),
  source text not null check (source in ('csv', 'manual', 'synthetic_demo')),
  is_synthetic boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint demand_observations_quantities check (
    quantity_served + coalesce(quantity_discarded, 0) <= quantity_prepared
  )
);

create unique index demand_observations_unique_idx
  on public.demand_observations (organization_id, observed_on, lower(menu_item));
create index demand_observations_org_date_idx on public.demand_observations (organization_id, observed_on);

create trigger demand_observations_set_updated_at before update on public.demand_observations
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Waste logs (recorded food waste — the basis of verified operational analysis)
-- -----------------------------------------------------------------------------
create table public.waste_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  logged_on date not null,
  food_item text not null check (char_length(btrim(food_item)) between 1 and 120),
  category text not null references public.food_categories (slug),
  quantity_prepared numeric(12, 3) check (quantity_prepared is null or quantity_prepared >= 0),
  quantity_served numeric(12, 3) check (quantity_served is null or quantity_served >= 0),
  quantity_discarded numeric(12, 3) not null check (quantity_discarded > 0),
  unit text not null check (unit in ('kg', 'g', 'portions')),
  reason text not null check (reason in ('overproduction', 'spoilage', 'unsold', 'preparation_waste', 'quality_rejection', 'other')),
  notes text check (notes is null or char_length(notes) <= 1000),
  is_demo boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Quantities on one row share a unit, so they are directly comparable.
  constraint waste_logs_served_requires_prepared check (quantity_served is null or quantity_prepared is not null),
  constraint waste_logs_quantities check (
    quantity_prepared is null or coalesce(quantity_served, 0) + quantity_discarded <= quantity_prepared
  )
);

create index waste_logs_org_date_idx on public.waste_logs (organization_id, logged_on desc);

create trigger waste_logs_set_updated_at before update on public.waste_logs
  for each row execute function private.set_updated_at();

create trigger audit_waste_logs after insert or update or delete on public.waste_logs
  for each row execute function private.audit_row_change();
