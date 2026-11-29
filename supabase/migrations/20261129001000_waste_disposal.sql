-- =============================================================================
-- REPLATE AI — where discarded food went (food recovery hierarchy)
--
-- A waste log already says what was discarded and why. This adds where it went,
-- so a kitchen can see how much of its unavoidable waste was kept out of
-- disposal (animal feed, compost, anaerobic digestion) and how much was
-- landfilled, incinerated or poured down the drain.
--
-- Existing logs get 'not_recorded'. Diversion rates exclude those logs rather
-- than guessing. The application list lives in apps/web/lib/domain/constants.ts
-- (DISPOSAL_ROUTES); an integration test keeps the two in sync.
-- =============================================================================

alter table public.waste_logs
  add column disposal_route text not null default 'not_recorded';

alter table public.waste_logs
  add constraint waste_logs_disposal_route check (
    disposal_route in ('animal_feed', 'compost', 'anaerobic_digestion', 'incineration', 'landfill', 'sewer', 'not_recorded')
  );

comment on column public.waste_logs.disposal_route is
  'Where the discarded food went. animal_feed, compost and anaerobic_digestion are diverted from disposal; incineration, landfill and sewer are disposal; not_recorded is excluded from diversion rates.';

-- Column-level grants: members may set the destination on their own logs (RLS
-- policies waste_logs_insert_own / waste_logs_update_own still apply).
grant insert (disposal_route), update (disposal_route) on public.waste_logs to authenticated;
