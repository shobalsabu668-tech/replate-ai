-- =============================================================================
-- REPLATE AI — 0800 Forecast artefacts
-- Persist the held-out backtest (actual vs predicted on the evaluation window)
-- and the historical weekday demand pattern returned with each model run, so
-- the forecasting dashboard can show them without re-running the model.
-- =============================================================================
alter table public.forecast_models
  add column if not exists backtest jsonb not null default '[]'::jsonb,
  add column if not exists patterns jsonb not null default '[]'::jsonb,
  add column if not exists model_source text check (model_source is null or model_source in ('trained', 'loaded_from_cache', 'computed')),
  add column if not exists horizon_days smallint check (horizon_days is null or horizon_days between 1 and 7);
