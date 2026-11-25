-- =============================================================================
-- REPLATE AI — 0300 Intelligence
-- Predict AI model runs, evaluations and forecasts; Match AI score snapshots.
-- Rows in these tables are written by the application server after it has
-- authorised the request (end users have read-only access), so displayed model
-- metrics cannot be edited by organisation members.
-- =============================================================================

create table public.forecast_models (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  model_version text not null check (char_length(model_version) <= 120),
  status text not null check (status in ('ready', 'insufficient_data', 'failed')),
  engine text not null check (engine in ('ml_service', 'fallback_baseline')),
  selected_algorithm text check (selected_algorithm in ('historical_average', 'linear_regression', 'random_forest')),
  selection_reason text,
  trained_at timestamptz not null default now(),
  training_rows integer not null default 0 check (training_rows >= 0),
  menu_items integer not null default 0 check (menu_items >= 0),
  data_start date,
  data_end date,
  data_fingerprint text check (data_fingerprint is null or data_fingerprint ~ '^[a-f0-9]{64}$'),
  dataset_ids uuid[] not null default '{}',
  is_synthetic_data boolean not null default false,
  ml_model_ref text,
  feature_spec jsonb not null default '{}'::jsonb,
  service_level numeric(4, 3) check (service_level is null or (service_level > 0 and service_level < 1)),
  interval_method text,
  interval_n integer,
  warnings text[] not null default '{}',
  error_message text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, model_version)
);

create index forecast_models_org_idx on public.forecast_models (organization_id, trained_at desc);

create trigger audit_forecast_models after insert on public.forecast_models
  for each row execute function private.audit_row_change();

create table public.model_evaluations (
  id uuid primary key default gen_random_uuid(),
  forecast_model_id uuid not null references public.forecast_models (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  algorithm text not null check (algorithm in ('historical_average', 'linear_regression', 'random_forest')),
  mae numeric(14, 4) check (mae is null or mae >= 0),
  rmse numeric(14, 4) check (rmse is null or rmse >= 0),
  wape numeric(10, 6) check (wape is null or wape >= 0),   -- fraction (0.12 = 12 %); null when undefined
  train_rows integer,
  test_rows integer,
  test_start date,
  test_end date,
  is_selected boolean not null default false,
  created_at timestamptz not null default now(),
  unique (forecast_model_id, algorithm)
);

create index model_evaluations_org_idx on public.model_evaluations (organization_id);

create table public.forecasts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  forecast_model_id uuid not null references public.forecast_models (id) on delete cascade,
  menu_item text not null,
  target_date date not null,
  unit text not null check (unit in ('kg', 'portions')),
  predicted_demand numeric(12, 3) not null check (predicted_demand >= 0),
  lower_bound numeric(12, 3),
  upper_bound numeric(12, 3),
  recommended_preparation numeric(12, 3) not null check (recommended_preparation >= 0),
  typical_preparation numeric(12, 3),
  expected_surplus_if_typical numeric(12, 3),
  algorithm text not null,
  is_synthetic_data boolean not null default false,
  generated_at timestamptz not null default now(),
  unique (forecast_model_id, menu_item, target_date)
);

create index forecasts_org_target_idx on public.forecasts (organization_id, target_date);

create table public.match_recommendations (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.food_listings (id) on delete cascade,
  business_organization_id uuid not null references public.organizations (id) on delete cascade,
  recipient_organization_id uuid not null references public.organizations (id) on delete cascade,
  eligible boolean not null,
  score numeric(6, 5) check (score is null or (score >= 0 and score <= 1)),
  rank integer,
  components jsonb not null default '{}'::jsonb,
  weights jsonb not null default '{}'::jsonb,
  reasons text[] not null default '{}',
  distance_km numeric(8, 2),
  computed_at timestamptz not null default now(),
  unique (listing_id, recipient_organization_id)
);

create index match_recommendations_recipient_idx on public.match_recommendations (recipient_organization_id);
create index match_recommendations_business_idx on public.match_recommendations (business_organization_id, computed_at desc);
