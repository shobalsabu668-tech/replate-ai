-- =============================================================================
-- REPLATE AI — 0400 Redistribution
-- Offers & requests, donations, pickup events, dual handover confirmation,
-- verified impact records and reported issues.
-- All writes to these tables go through the SECURITY DEFINER workflow
-- functions in 0600_workflows.sql; end users have read-only table access.
-- =============================================================================

create table public.donation_offers (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.food_listings (id) on delete restrict,
  business_organization_id uuid not null references public.organizations (id) on delete restrict,
  recipient_organization_id uuid not null references public.organizations (id) on delete restrict,
  direction text not null check (direction in ('offer', 'request')),  -- offer: business → recipient; request: recipient → business
  quantity numeric(12, 3) not null check (quantity > 0),
  unit text not null check (unit in ('kg', 'g', 'portions')),
  message text check (message is null or char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn', 'expired', 'superseded')),
  match_score numeric(6, 5) check (match_score is null or (match_score >= 0 and match_score <= 1)),
  expires_at timestamptz not null,
  created_by uuid references public.profiles (id) on delete set null,
  responded_by uuid references public.profiles (id) on delete set null,
  responded_at timestamptz,
  response_note text check (response_note is null or char_length(response_note) <= 500),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint donation_offers_distinct_orgs check (business_organization_id <> recipient_organization_id)
);

create unique index donation_offers_one_pending_per_pair_idx
  on public.donation_offers (listing_id, recipient_organization_id) where status = 'pending';
create index donation_offers_recipient_idx on public.donation_offers (recipient_organization_id, status, created_at desc);
create index donation_offers_business_idx on public.donation_offers (business_organization_id, status, created_at desc);
create index donation_offers_listing_idx on public.donation_offers (listing_id);
create index donation_offers_pending_expiry_idx on public.donation_offers (expires_at) where status = 'pending';

create trigger donation_offers_set_updated_at before update on public.donation_offers
  for each row execute function private.set_updated_at();
create trigger audit_donation_offers after insert or update on public.donation_offers
  for each row execute function private.audit_row_change();

-- Donation lifecycle (mirrored in apps/web/lib/domain/donation-lifecycle.ts).
create table private.donation_status_transitions (
  from_status text not null,
  to_status text not null,
  primary key (from_status, to_status)
);

insert into private.donation_status_transitions (from_status, to_status) values
  ('accepted', 'pickup_scheduled'),
  ('accepted', 'cancelled'),
  ('pickup_scheduled', 'handover_pending'),
  ('pickup_scheduled', 'cancelled'),
  ('handover_pending', 'completed'),
  ('handover_pending', 'cancelled');

create table public.donations (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.food_listings (id) on delete restrict,
  offer_id uuid unique references public.donation_offers (id) on delete restrict,
  business_organization_id uuid not null references public.organizations (id) on delete restrict,
  recipient_organization_id uuid not null references public.organizations (id) on delete restrict,
  quantity numeric(12, 3) not null check (quantity > 0),
  unit text not null check (unit in ('kg', 'g', 'portions')),
  status text not null default 'accepted' check (status in ('accepted', 'pickup_scheduled', 'handover_pending', 'completed', 'cancelled')),
  accepted_at timestamptz not null default now(),
  scheduled_pickup_at timestamptz,
  collected_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text check (cancellation_reason is null or char_length(cancellation_reason) <= 500),
  cancelled_by uuid references public.profiles (id) on delete set null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint donations_completed_has_time check (status <> 'completed' or completed_at is not null),
  constraint donations_cancelled_has_time check (status <> 'cancelled' or cancelled_at is not null),
  constraint donations_distinct_orgs check (business_organization_id <> recipient_organization_id)
);

-- A listing can have at most one live donation (partial acceptances split the
-- remainder into a new listing), so food can never be allocated twice.
create unique index donations_one_active_per_listing_idx on public.donations (listing_id) where status <> 'cancelled';
create index donations_business_idx on public.donations (business_organization_id, status, accepted_at desc);
create index donations_recipient_idx on public.donations (recipient_organization_id, status, accepted_at desc);

create trigger donations_set_updated_at before update on public.donations
  for each row execute function private.set_updated_at();

create or replace function private.donations_guard() returns trigger
language plpgsql as $$
begin
  if new.listing_id <> old.listing_id
     or new.quantity <> old.quantity
     or new.unit <> old.unit
     or new.business_organization_id <> old.business_organization_id
     or new.recipient_organization_id <> old.recipient_organization_id then
    perform private.fail('not_authorized', 'Donation terms are immutable once accepted.');
  end if;
  if new.status is distinct from old.status then
    if not exists (
      select 1 from private.donation_status_transitions t
      where t.from_status = old.status and t.to_status = new.status
    ) then
      perform private.fail('invalid_transition', format('A donation cannot move from %s to %s.', old.status, new.status));
    end if;
    if new.status = 'completed' then new.completed_at := coalesce(new.completed_at, now()); end if;
    if new.status = 'cancelled' then new.cancelled_at := coalesce(new.cancelled_at, now()); end if;
  end if;
  return new;
end
$$;

create trigger donations_guard before update on public.donations
  for each row execute function private.donations_guard();
create trigger audit_donations after insert or update on public.donations
  for each row execute function private.audit_row_change();

create table public.pickup_events (
  id uuid primary key default gen_random_uuid(),
  donation_id uuid not null references public.donations (id) on delete cascade,
  event_type text not null check (event_type in ('scheduled', 'rescheduled', 'collected', 'handed_over', 'cancelled')),
  scheduled_for timestamptz,
  notes text check (notes is null or char_length(notes) <= 500),
  actor_user_id uuid references public.profiles (id) on delete set null,
  actor_organization_id uuid references public.organizations (id) on delete set null,
  created_at timestamptz not null default now()
);

create index pickup_events_donation_idx on public.pickup_events (donation_id, created_at);

create table public.handover_confirmations (
  id uuid primary key default gen_random_uuid(),
  donation_id uuid not null references public.donations (id) on delete restrict,
  party text not null check (party in ('business', 'recipient')),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  confirmed_by uuid references public.profiles (id) on delete set null,
  confirmed_quantity numeric(12, 3) not null check (confirmed_quantity > 0),
  discrepancy_note text check (discrepancy_note is null or char_length(discrepancy_note) <= 500),
  confirmed_at timestamptz not null default now(),
  unique (donation_id, party)
);

create trigger audit_handover_confirmations after insert on public.handover_confirmations
  for each row execute function private.audit_row_change();

-- Verified redistribution. Exactly one record per completed donation (unique
-- donation_id) so food can never be double counted.
create table public.impact_records (
  id uuid primary key default gen_random_uuid(),
  donation_id uuid not null unique references public.donations (id) on delete restrict,
  listing_id uuid not null references public.food_listings (id) on delete restrict,
  business_organization_id uuid not null references public.organizations (id) on delete restrict,
  recipient_organization_id uuid not null references public.organizations (id) on delete restrict,
  category text not null references public.food_categories (slug),
  unit text not null check (unit in ('kg', 'g', 'portions')),
  quantity_redistributed numeric(12, 3) not null check (quantity_redistributed > 0),
  quantity_kg numeric(12, 3),        -- mass donations only (g converted with the exact factor 1 kg = 1000 g)
  quantity_portions numeric(12, 3),  -- portion donations only; never converted to mass
  business_confirmed_quantity numeric(12, 3) not null,
  recipient_confirmed_quantity numeric(12, 3) not null,
  discrepancy numeric(12, 3) not null default 0 check (discrepancy >= 0),
  verification_method text not null default 'dual_confirmation',
  verified_at timestamptz not null default now(),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint impact_records_dimension check (
    (unit in ('kg', 'g') and quantity_kg is not null and quantity_portions is null)
    or (unit = 'portions' and quantity_portions is not null and quantity_kg is null)
  )
);

create index impact_records_business_idx on public.impact_records (business_organization_id, verified_at desc);
create index impact_records_recipient_idx on public.impact_records (recipient_organization_id, verified_at desc);

create trigger audit_impact_records after insert on public.impact_records
  for each row execute function private.audit_row_change();

create table public.reported_issues (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid references public.profiles (id) on delete set null,
  reporter_organization_id uuid references public.organizations (id) on delete set null,
  subject_type text not null check (subject_type in ('listing', 'donation', 'organization', 'platform')),
  subject_id uuid,
  subject_organization_id uuid references public.organizations (id) on delete set null,
  category text not null check (category in (
    'food_safety', 'no_show', 'quantity_discrepancy', 'inappropriate_content', 'account_concern', 'technical_problem', 'other'
  )),
  description text not null check (char_length(btrim(description)) between 10 and 2000),
  status text not null default 'open' check (status in ('open', 'investigating', 'resolved', 'dismissed')),
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 2000),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reported_issues_status_idx on public.reported_issues (status, created_at desc);
create index reported_issues_reporter_idx on public.reported_issues (reporter_organization_id, created_at desc);

create trigger reported_issues_set_updated_at before update on public.reported_issues
  for each row execute function private.set_updated_at();
create trigger audit_reported_issues after insert or update on public.reported_issues
  for each row execute function private.audit_row_change();

-- -----------------------------------------------------------------------------
-- Relationship helpers (need the tables above)
-- -----------------------------------------------------------------------------
create or replace function private.is_counterparty(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.donation_offers o
    where (o.business_organization_id = p_org and o.recipient_organization_id = private.current_org_id())
       or (o.recipient_organization_id = p_org and o.business_organization_id = private.current_org_id())
  )
$$;

create or replace function private.listing_involves_current_org(p_listing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.donation_offers o
    where o.listing_id = p_listing and o.recipient_organization_id = private.current_org_id()
  ) or exists (
    select 1 from public.donations d
    where d.listing_id = p_listing and d.recipient_organization_id = private.current_org_id()
  )
$$;
