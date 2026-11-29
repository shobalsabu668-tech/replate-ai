import "server-only";
import type { AppContext } from "@/lib/auth";
import type { OrgContext } from "@/lib/auth/guards";
import { withUser, type Tx } from "@/lib/db";
import { compareWastePeriods, donationSuccessRate, offerAcceptanceRate } from "@/lib/domain/impact";
import { addDays, localDateString, localInputToUtc } from "@/lib/domain/time";
import { summarizeDiversion } from "@/lib/domain/waste";
import type { DimensionTotals } from "@/lib/domain/units";

/**
 * Impact Intelligence queries. Every figure follows lib/domain/impact.ts
 * METRIC_DEFINITIONS: redistributed = verified impact records only; estimates
 * are returned separately and never added to verified totals.
 */

export interface DateRange {
  from: string; // YYYY-MM-DD (organisation-local, inclusive)
  to: string; // YYYY-MM-DD (inclusive)
}

export function resolveRange(preset: string | undefined, timezone: string, custom?: { from?: string; to?: string }): DateRange & { preset: string } {
  const today = localDateString(new Date(), timezone);
  const valid = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
  if (preset === "custom" && valid(custom?.from) && valid(custom?.to) && custom!.from! <= custom!.to!) {
    return { from: custom!.from!, to: custom!.to!, preset: "custom" };
  }
  const days = preset === "7d" ? 7 : preset === "90d" ? 90 : preset === "365d" ? 365 : 30;
  return { from: addDays(today, -(days - 1)), to: today, preset: `${days}d` };
}

function bounds(range: DateRange, tz: string) {
  return { start: localInputToUtc(`${range.from}T00:00`, tz), end: localInputToUtc(`${addDays(range.to, 1)}T00:00`, tz) };
}

const KG = (col: string, unitCol = "unit") =>
  `coalesce(sum(case ${unitCol} when 'kg' then ${col} when 'g' then ${col} / 1000.0 end), 0)::float8`;
const PORTIONS = (col: string, unitCol = "unit") => `coalesce(sum(case when ${unitCol} = 'portions' then ${col} end), 0)::float8`;

type Totals = DimensionTotals & { count: number };

async function totalsQuery(tx: Tx, query: string, params: unknown[]): Promise<Totals> {
  const [row] = await tx.unsafe<Totals[]>(query, params as never[]);
  return { kg: row?.kg ?? 0, portions: row?.portions ?? 0, count: row?.count ?? 0 };
}

export interface DailyPoint {
  day: string;
  listedKg: number;
  listedPortions: number;
  redistributedKg: number;
  redistributedPortions: number;
  wasteKg: number;
  wastePortions: number;
}

function fillDays(range: DateRange): string[] {
  const out: string[] = [];
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) out.push(d);
  return out;
}

export async function businessAnalytics(ctx: OrgContext, range: DateRange) {
  const org = ctx.organization.id;
  const tz = ctx.organization.timezone;
  const { start, end } = bounds(range, tz);
  const prevRange = { from: addDays(range.from, -(fillDays(range).length)), to: addDays(range.from, -1) };

  return withUser(ctx.user.id, async (tx) => {
    const p = [org, start, end];
    const [listed, accepted, collected, redistributed, expired, waste] = await Promise.all([
      totalsQuery(tx, `select ${KG("quantity")} as kg, ${PORTIONS("quantity")} as portions, count(*)::int as count
        from public.food_listings where organization_id = $1 and published_at >= $2 and published_at < $3`, p),
      totalsQuery(tx, `select ${KG("quantity")} as kg, ${PORTIONS("quantity")} as portions, count(*)::int as count
        from public.donations where business_organization_id = $1 and status <> 'cancelled' and accepted_at >= $2 and accepted_at < $3`, p),
      totalsQuery(tx, `select ${KG("h.confirmed_quantity", "d.unit")} as kg, ${PORTIONS("h.confirmed_quantity", "d.unit")} as portions, count(*)::int as count
        from public.handover_confirmations h join public.donations d on d.id = h.donation_id
        where d.business_organization_id = $1 and h.party = 'recipient' and h.confirmed_at >= $2 and h.confirmed_at < $3`, p),
      totalsQuery(tx, `select coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions, count(*)::int as count
        from public.impact_records where business_organization_id = $1 and verified_at >= $2 and verified_at < $3`, p),
      totalsQuery(tx, `select ${KG("quantity")} as kg, ${PORTIONS("quantity")} as portions, count(*)::int as count
        from public.food_listings where organization_id = $1 and status = 'expired' and status_changed_at >= $2 and status_changed_at < $3`, p),
      totalsQuery(tx, `select ${KG("quantity_discarded")} as kg, ${PORTIONS("quantity_discarded")} as portions, count(*)::int as count
        from public.waste_logs where organization_id = $1 and logged_on between $2::date and $3::date`, [org, range.from, range.to]),
    ]);

    const [[outcomes], [matchTime], offerCounts, estimated, scoreBands] = await Promise.all([
      tx<{ completed: number; cancelled: number }[]>`
        select count(*) filter (where status = 'completed' and completed_at >= ${start} and completed_at < ${end})::int as completed,
               count(*) filter (where status = 'cancelled' and cancelled_at >= ${start} and cancelled_at < ${end})::int as cancelled
        from public.donations where business_organization_id = ${org}`,
      tx<{ hours: number | null; n: number }[]>`
        select avg(extract(epoch from (d.accepted_at - l.published_at)) / 3600.0)::float8 as hours, count(*)::int as n
        from public.donations d join public.food_listings l on l.id = d.listing_id
        where d.business_organization_id = ${org} and d.accepted_at >= ${start} and d.accepted_at < ${end} and l.published_at is not null`,
      tx<{ status: string; direction: string; n: number }[]>`
        select status, direction, count(*)::int as n from public.donation_offers
        where business_organization_id = ${org} and created_at >= ${start} and created_at < ${end}
        group by status, direction`,
      tx<{ unit: string; avoidable: number; days: number }[]>`
        select unit, coalesce(sum(greatest(0, typical_preparation - recommended_preparation)), 0)::float8 as avoidable,
               count(distinct target_date)::int as days
        from (
          select distinct on (lower(menu_item), target_date) unit, typical_preparation, recommended_preparation, target_date
          from public.forecasts
          where organization_id = ${org} and target_date between ${range.from} and ${range.to} and typical_preparation is not null
          order by lower(menu_item), target_date, generated_at desc
        ) f group by unit`,
      tx<{ band: string; accepted: number; total: number }[]>`
        select case when match_score >= 0.8 then '0.80–1.00' when match_score >= 0.6 then '0.60–0.79' else '< 0.60' end as band,
               count(*) filter (where status = 'accepted')::int as accepted,
               count(*) filter (where status in ('accepted', 'declined', 'expired'))::int as total
        from public.donation_offers
        where business_organization_id = ${org} and match_score is not null and created_at >= ${start} and created_at < ${end}
        group by 1 order by 1 desc`,
    ]);

    const wasteRoutes = await tx.unsafe<{ route: string; kg: number; portions: number; logs: number }[]>(
      `select disposal_route as route, ${KG("quantity_discarded")} as kg, ${PORTIONS("quantity_discarded")} as portions, count(*)::int as logs
       from public.waste_logs where organization_id = $1 and logged_on between $2::date and $3::date group by 1`,
      [org, range.from, range.to] as never[],
    );

    const [listedDaily, redistributedDaily, wasteDaily, byCategory, monthly, wasteLogs] = await Promise.all([
      tx<{ day: string; kg: number; portions: number }[]>`
        select to_char((published_at at time zone ${tz})::date, 'YYYY-MM-DD') as day,
               coalesce(sum(case unit when 'kg' then quantity when 'g' then quantity / 1000.0 end), 0)::float8 as kg,
               coalesce(sum(case when unit = 'portions' then quantity end), 0)::float8 as portions
        from public.food_listings where organization_id = ${org} and published_at >= ${start} and published_at < ${end}
        group by 1`,
      tx<{ day: string; kg: number; portions: number }[]>`
        select to_char((verified_at at time zone ${tz})::date, 'YYYY-MM-DD') as day,
               coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions
        from public.impact_records where business_organization_id = ${org} and verified_at >= ${start} and verified_at < ${end}
        group by 1`,
      tx<{ day: string; kg: number; portions: number }[]>`
        select to_char(logged_on, 'YYYY-MM-DD') as day,
               coalesce(sum(case unit when 'kg' then quantity_discarded when 'g' then quantity_discarded / 1000.0 end), 0)::float8 as kg,
               coalesce(sum(case when unit = 'portions' then quantity_discarded end), 0)::float8 as portions
        from public.waste_logs where organization_id = ${org} and logged_on between ${range.from} and ${range.to}
        group by 1`,
      tx<{ category: string; listedKg: number; listedPortions: number; redistributedKg: number; redistributedPortions: number }[]>`
        with l as (
          select category, coalesce(sum(case unit when 'kg' then quantity when 'g' then quantity / 1000.0 end), 0)::float8 as kg,
                 coalesce(sum(case when unit = 'portions' then quantity end), 0)::float8 as portions
          from public.food_listings where organization_id = ${org} and published_at >= ${start} and published_at < ${end} group by category
        ), r as (
          select category, coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions
          from public.impact_records where business_organization_id = ${org} and verified_at >= ${start} and verified_at < ${end} group by category
        )
        select coalesce(l.category, r.category) as category, coalesce(l.kg, 0) as listed_kg, coalesce(l.portions, 0) as listed_portions,
               coalesce(r.kg, 0) as redistributed_kg, coalesce(r.portions, 0) as redistributed_portions
        from l full outer join r on r.category = l.category order by 2 desc`,
      tx<{ month: string; kg: number; portions: number; donations: number }[]>`
        select to_char(date_trunc('month', verified_at at time zone ${tz}), 'YYYY-MM') as month,
               coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions, count(*)::int as donations
        from public.impact_records where business_organization_id = ${org} and verified_at >= now() - interval '12 months'
        group by 1 order by 1`,
      tx<{ loggedOn: string; quantity: number; unit: "kg" | "g" | "portions" }[]>`
        select logged_on, quantity_discarded as quantity, unit from public.waste_logs
        where organization_id = ${org} and logged_on between ${prevRange.from} and ${range.to}`,
    ]);

    const index = (rows: { day: string; kg: number; portions: number }[]) => new Map(rows.map((r) => [r.day, r]));
    const L = index(listedDaily);
    const R = index(redistributedDaily);
    const W = index(wasteDaily);
    const daily: DailyPoint[] = fillDays(range).map((day) => ({
      day,
      listedKg: L.get(day)?.kg ?? 0,
      listedPortions: L.get(day)?.portions ?? 0,
      redistributedKg: R.get(day)?.kg ?? 0,
      redistributedPortions: R.get(day)?.portions ?? 0,
      wasteKg: W.get(day)?.kg ?? 0,
      wastePortions: W.get(day)?.portions ?? 0,
    }));

    const offerTotals = (s: string) => offerCounts.filter((o) => o.status === s).reduce((a, o) => a + o.n, 0);
    const estimatedTotals = {
      kg: estimated.find((e) => e.unit === "kg")?.avoidable ?? 0,
      portions: estimated.find((e) => e.unit === "portions")?.avoidable ?? 0,
      days: Math.max(0, ...estimated.map((e) => e.days)),
    };

    return {
      range,
      kpis: { listed, accepted, collected, redistributed, expired, waste },
      donations: { completed: outcomes.completed, cancelled: outcomes.cancelled, successRate: donationSuccessRate(outcomes) },
      matching: {
        avgHoursToMatch: matchTime.n > 0 ? matchTime.hours : null,
        matchedDonations: matchTime.n,
        offers: {
          sent: offerCounts.filter((o) => o.direction === "offer").reduce((a, o) => a + o.n, 0),
          requestsReceived: offerCounts.filter((o) => o.direction === "request").reduce((a, o) => a + o.n, 0),
          accepted: offerTotals("accepted"),
          declined: offerTotals("declined"),
          expired: offerTotals("expired"),
          pending: offerTotals("pending"),
          acceptanceRate: offerAcceptanceRate({ accepted: offerTotals("accepted"), declined: offerTotals("declined"), expired: offerTotals("expired") }),
        },
        scoreBands,
      },
      estimated: estimatedTotals,
      diversion: summarizeDiversion(wasteRoutes),
      observedWasteChange: compareWastePeriods(wasteLogs, { start: prevRange.from, end: prevRange.to }, { start: range.from, end: range.to }),
      daily,
      byCategory,
      monthly,
    };
  });
}

export async function recipientAnalytics(ctx: OrgContext, range: DateRange) {
  const org = ctx.organization.id;
  const tz = ctx.organization.timezone;
  const { start, end } = bounds(range, tz);
  return withUser(ctx.user.id, async (tx) => {
    const [received, accepted] = await Promise.all([
      totalsQuery(tx, `select coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions, count(*)::int as count
        from public.impact_records where recipient_organization_id = $1 and verified_at >= $2 and verified_at < $3`, [org, start, end]),
      totalsQuery(tx, `select ${KG("quantity")} as kg, ${PORTIONS("quantity")} as portions, count(*)::int as count
        from public.donations where recipient_organization_id = $1 and status <> 'cancelled' and accepted_at >= $2 and accepted_at < $3`, [org, start, end]),
    ]);
    const [daily, byCategory, byBusiness, monthly, [outcomes]] = await Promise.all([
      tx<{ day: string; kg: number; portions: number }[]>`
        select to_char((verified_at at time zone ${tz})::date, 'YYYY-MM-DD') as day,
               coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions
        from public.impact_records where recipient_organization_id = ${org} and verified_at >= ${start} and verified_at < ${end}
        group by 1`,
      tx<{ category: string; kg: number; portions: number; donations: number }[]>`
        select category, coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions, count(*)::int as donations
        from public.impact_records where recipient_organization_id = ${org} and verified_at >= ${start} and verified_at < ${end}
        group by category order by donations desc`,
      tx<{ name: string; kg: number; portions: number; donations: number }[]>`
        select o.name, coalesce(sum(i.quantity_kg), 0)::float8 as kg, coalesce(sum(i.quantity_portions), 0)::float8 as portions, count(*)::int as donations
        from public.impact_records i join public.organizations o on o.id = i.business_organization_id
        where i.recipient_organization_id = ${org} and i.verified_at >= ${start} and i.verified_at < ${end}
        group by o.name order by donations desc limit 10`,
      tx<{ month: string; kg: number; portions: number; donations: number }[]>`
        select to_char(date_trunc('month', verified_at at time zone ${tz}), 'YYYY-MM') as month,
               coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions, count(*)::int as donations
        from public.impact_records where recipient_organization_id = ${org} and verified_at >= now() - interval '12 months'
        group by 1 order by 1`,
      tx<{ completed: number; cancelled: number }[]>`
        select count(*) filter (where status = 'completed' and completed_at >= ${start} and completed_at < ${end})::int as completed,
               count(*) filter (where status = 'cancelled' and cancelled_at >= ${start} and cancelled_at < ${end})::int as cancelled
        from public.donations where recipient_organization_id = ${org}`,
    ]);
    const D = new Map(daily.map((d) => [d.day, d]));
    return {
      range,
      received,
      accepted,
      donations: { ...outcomes, successRate: donationSuccessRate(outcomes) },
      daily: fillDays(range).map((day) => ({ day, kg: D.get(day)?.kg ?? 0, portions: D.get(day)?.portions ?? 0 })),
      byCategory,
      byBusiness,
      monthly,
    };
  });
}

/** Platform-wide figures for administrators (admin RLS policies grant read access). */
export async function platformAnalytics(ctx: AppContext, range: DateRange) {
  const { start, end } = bounds(range, "UTC");
  return withUser(ctx.user.id, async (tx) => {
    const [[orgs], listingsByStatus, donationsByStatus, [impact], [waste], [reports], monthly, [demoShare]] = await Promise.all([
      tx<{ businesses: number; recipients: number; pending: number; verified: number; suspended: number; rejected: number }[]>`
        select count(*) filter (where kind = 'business')::int as businesses, count(*) filter (where kind = 'recipient')::int as recipients,
               count(*) filter (where status = 'pending')::int as pending, count(*) filter (where status = 'verified')::int as verified,
               count(*) filter (where status = 'suspended')::int as suspended, count(*) filter (where status = 'rejected')::int as rejected
        from public.organizations`,
      tx<{ status: string; n: number }[]>`select status, count(*)::int as n from public.food_listings group by status order by n desc`,
      tx<{ status: string; n: number }[]>`select status, count(*)::int as n from public.donations group by status order by n desc`,
      tx<{ kg: number; portions: number; count: number; demoCount: number }[]>`
        select coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions,
               count(*)::int as count, count(*) filter (where is_demo)::int as demo_count
        from public.impact_records where verified_at >= ${start} and verified_at < ${end}`,
      tx<{ kg: number; portions: number; count: number }[]>`
        select coalesce(sum(case unit when 'kg' then quantity_discarded when 'g' then quantity_discarded / 1000.0 end), 0)::float8 as kg,
               coalesce(sum(case when unit = 'portions' then quantity_discarded end), 0)::float8 as portions, count(*)::int as count
        from public.waste_logs where logged_on between ${range.from} and ${range.to}`,
      tx<{ open: number; investigating: number }[]>`
        select count(*) filter (where status = 'open')::int as open, count(*) filter (where status = 'investigating')::int as investigating
        from public.reported_issues`,
      tx<{ month: string; kg: number; portions: number; donations: number }[]>`
        select to_char(date_trunc('month', verified_at), 'YYYY-MM') as month, coalesce(sum(quantity_kg), 0)::float8 as kg,
               coalesce(sum(quantity_portions), 0)::float8 as portions, count(*)::int as donations
        from public.impact_records where verified_at >= now() - interval '12 months' group by 1 order by 1`,
      tx<{ demoOrgs: number; totalOrgs: number }[]>`
        select count(*) filter (where is_demo)::int as demo_orgs, count(*)::int as total_orgs from public.organizations`,
    ]);
    return { range, orgs, listingsByStatus, donationsByStatus, impact, waste, reports, monthly, demoShare };
  });
}
