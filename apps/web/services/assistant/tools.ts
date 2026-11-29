import "server-only";
import type { OrgContext } from "@/lib/auth/guards";
import { withUser } from "@/lib/db";
import { DISPOSAL_ROUTES, labelFor, WEEKDAYS } from "@/lib/domain/constants";
import { formatPercent } from "@/lib/domain/forecast/metrics";
import { summarizeDiversion } from "@/lib/domain/waste";
import { addDays, localDateString, localInputToUtc } from "@/lib/domain/time";
import { formatQuantity, formatTotals, round } from "@/lib/domain/units";
import { rankListingsForMe } from "../matching";

/**
 * AI Analyst — allowlisted, read-only, organisation-scoped data functions.
 *
 * These are the ONLY ways the assistant (deterministic or LLM) can read data.
 * Each runs through withUser(), so Row Level Security restricts it to the
 * signed-in user's organisation. No function accepts SQL or table names, and
 * no function returns personal contact details.
 */
export interface Reference {
  label: string;
  href?: string;
}

export interface ToolResult {
  tool: string;
  range?: { from: string; to: string };
  data: unknown;
  /** Plain-language, number-exact summary used by the deterministic mode. */
  summary: string;
  references: Reference[];
  recordCount: number;
  synthetic?: boolean;
}

export interface ToolSpec {
  name: string;
  description: string;
  roles: Array<"business" | "recipient">;
  input_schema: {
    type: "object";
    properties: Record<string, unknown>;
    required: string[];
    additionalProperties: false;
  };
  run: (ctx: OrgContext, input: Record<string, unknown>) => Promise<ToolResult>;
}

const dateProp = { type: "string", description: "Date in YYYY-MM-DD format (organization local time)." };
const rangeSchema = {
  type: "object" as const,
  properties: { from: dateProp, to: dateProp },
  required: ["from", "to"],
  additionalProperties: false as const,
};

function clampRange(ctx: OrgContext, input: Record<string, unknown>): { from: string; to: string } {
  const today = localDateString(new Date(), ctx.organization.timezone);
  const ok = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  let from = ok(input.from) ? (input.from as string) : addDays(today, -29);
  let to = ok(input.to) ? (input.to as string) : today;
  if (from > to) [from, to] = [to, from];
  if (from < addDays(to, -366)) from = addDays(to, -366);
  return { from, to };
}

function instants(ctx: OrgContext, r: { from: string; to: string }) {
  const tz = ctx.organization.timezone;
  return { start: localInputToUtc(`${r.from}T00:00`, tz), end: localInputToUtc(`${addDays(r.to, 1)}T00:00`, tz) };
}

const KG = (c: string) => `coalesce(sum(case unit when 'kg' then ${c} when 'g' then ${c} / 1000.0 end), 0)::float8`;
const PT = (c: string) => `coalesce(sum(case when unit = 'portions' then ${c} end), 0)::float8`;

export const TOOLS: ToolSpec[] = [
  {
    name: "waste_by_category",
    description: "Recorded food waste (from waste logs) grouped by food category, by reason and by where it went (animal feed, compost, anaerobic digestion, incineration, landfill, drain, not recorded) for a date range, with the share diverted from disposal. Mass in kg and portions are reported separately.",
    roles: ["business"],
    input_schema: rangeSchema,
    async run(ctx, input) {
      const range = clampRange(ctx, input);
      const rows = await withUser(ctx.user.id, (tx) => tx.unsafe<{ category: string; kg: number; portions: number; logs: number }[]>(
        `select category, ${KG("quantity_discarded")} as kg, ${PT("quantity_discarded")} as portions, count(*)::int as logs
         from public.waste_logs where organization_id = $1 and logged_on between $2::date and $3::date
         group by category order by kg desc, portions desc`, [ctx.organization.id, range.from, range.to] as never[]));
      const reasons = await withUser(ctx.user.id, (tx) => tx.unsafe<{ reason: string; logs: number }[]>(
        `select reason, count(*)::int as logs from public.waste_logs
         where organization_id = $1 and logged_on between $2::date and $3::date group by reason order by logs desc`,
        [ctx.organization.id, range.from, range.to] as never[]));
      const routes = await withUser(ctx.user.id, (tx) => tx.unsafe<{ route: string; kg: number; portions: number; logs: number }[]>(
        `select disposal_route as route, ${KG("quantity_discarded")} as kg, ${PT("quantity_discarded")} as portions, count(*)::int as logs
         from public.waste_logs where organization_id = $1 and logged_on between $2::date and $3::date group by 1 order by logs desc`,
        [ctx.organization.id, range.from, range.to] as never[]));
      const diversion = summarizeDiversion(routes);
      const known = diversion.diverted.logs + diversion.disposed.logs;
      const rateParts = [
        diversion.rateKg === null ? null : `${formatPercent(diversion.rateKg, 0)} of kg`,
        diversion.ratePortions === null ? null : `${formatPercent(diversion.ratePortions, 0)} of portions`,
      ].filter(Boolean);
      const destination = known === 0
        ? " No log in this period records where the food went."
        : ` Where it went (${known} of ${rows.reduce((a, r) => a + r.logs, 0)} logs record a destination): ` +
          routes.filter((r) => r.route !== "not_recorded").map((r) => `${labelFor("disposal", r.route)} ${formatTotals({ kg: round(r.kg, 2), portions: round(r.portions, 2) })}`).join("; ") +
          `. Diverted from disposal (animal feed, compost, anaerobic digestion): ${rateParts.join(", ")}.`;
      const logs = rows.reduce((a, r) => a + r.logs, 0);
      const summary = rows.length === 0
        ? `No waste was recorded between ${range.from} and ${range.to}.`
        : `Recorded waste ${range.from} to ${range.to} (${logs} log${logs === 1 ? "" : "s"}): ` +
          rows.map((r) => `${labelFor("category", r.category)} ${formatTotals({ kg: round(r.kg, 2), portions: round(r.portions, 2) })}`).join("; ") +
          `. Most common reason: ${labelFor("waste", reasons[0]?.reason)} (${reasons[0]?.logs} logs).` + destination;
      return {
        tool: "waste_by_category", range, data: { categories: rows, reasons, destinations: routes, diversion }, summary, recordCount: logs,
        references: [{ label: `Waste logs ${range.from} → ${range.to}`, href: `/app/business/waste-logs?from=${range.from}&to=${range.to}` }],
      };
    },
  },
  {
    name: "waste_destinations",
    description: "Where recorded food waste went for a date range (animal feed, compost, anaerobic digestion, incineration, landfill, drain) and the share kept out of disposal, by weight and by portions. Use for questions about landfill, compost, recycling, diversion or where waste went.",
    roles: ["business"],
    input_schema: rangeSchema,
    async run(ctx, input) {
      const range = clampRange(ctx, input);
      const routes = await withUser(ctx.user.id, (tx) => tx.unsafe<{ route: string; kg: number; portions: number; logs: number }[]>(
        `select disposal_route as route, ${KG("quantity_discarded")} as kg, ${PT("quantity_discarded")} as portions, count(*)::int as logs
         from public.waste_logs where organization_id = $1 and logged_on between $2::date and $3::date group by 1`,
        [ctx.organization.id, range.from, range.to] as never[]));
      const d = summarizeDiversion(routes);
      const logs = d.diverted.logs + d.disposed.logs + d.unknown.logs;
      const known = d.diverted.logs + d.disposed.logs;
      const list = (group: "diverted" | "disposed") =>
        DISPOSAL_ROUTES.filter((r) => r.group === group)
          .map((r) => routes.find((x) => x.route === r.value))
          .filter((r): r is NonNullable<typeof r> => Boolean(r && r.logs > 0))
          .map((r) => `${labelFor("disposal", r.route).toLowerCase()} ${formatTotals({ kg: round(r.kg, 2), portions: round(r.portions, 2) })}`)
          .join(", ") || "nothing";
      // Lead with weight when there is any; portions are never converted to kg.
      const share = d.rateKg !== null
        ? `${formatPercent(d.rateKg, 0)} of recorded waste with a known destination was kept out of disposal by weight` +
          (d.ratePortions !== null ? ` (${formatPercent(d.ratePortions, 0)} of portions)` : "")
        : `${formatPercent(d.ratePortions, 0)} of recorded portions with a known destination were kept out of disposal`;
      const summary = logs === 0
        ? `No waste was recorded between ${range.from} and ${range.to}.`
        : known === 0
          ? `Between ${range.from} and ${range.to}, none of the ${logs} waste log${logs === 1 ? "" : "s"} record where the food went, so the share kept out of disposal is unknown.`
          : `Between ${range.from} and ${range.to}, ${share}. ` +
            `Diverted: ${list("diverted")}. Disposed of: ${list("disposed")}.` +
            (d.unknown.logs > 0 ? ` ${d.unknown.logs} of ${logs} logs have no recorded destination and are left out.` : "");
      return {
        tool: "waste_destinations", range, data: { destinations: routes, diversion: d }, summary, recordCount: logs,
        references: [{ label: `Waste logs ${range.from} → ${range.to}`, href: `/app/business/waste-logs?from=${range.from}&to=${range.to}` }],
      };
    },
  },
  {
    name: "redistribution_summary",
    description: "Verified redistribution (donations whose handover both organizations confirmed) for a date range: totals in kg and portions, number of donations, and breakdown by category. Listed or accepted food is NOT included.",
    roles: ["business", "recipient"],
    input_schema: rangeSchema,
    async run(ctx, input) {
      const range = clampRange(ctx, input);
      const { start, end } = instants(ctx, range);
      const col = ctx.organization.kind === "business" ? "business_organization_id" : "recipient_organization_id";
      const rows = await withUser(ctx.user.id, (tx) => tx.unsafe<{ category: string; kg: number; portions: number; donations: number }[]>(
        `select category, coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions, count(*)::int as donations
         from public.impact_records where ${col} = $1 and verified_at >= $2 and verified_at < $3 group by category order by donations desc`,
        [ctx.organization.id, start, end] as never[]));
      const total = { kg: round(rows.reduce((a, r) => a + r.kg, 0), 2), portions: round(rows.reduce((a, r) => a + r.portions, 0), 2) };
      const donations = rows.reduce((a, r) => a + r.donations, 0);
      const verb = ctx.organization.kind === "business" ? "redistributed" : "received";
      const summary = donations === 0
        ? `No donations were confirmed as ${verb} between ${range.from} and ${range.to}.`
        : `Confirmed ${verb} ${range.from} to ${range.to}: ${formatTotals(total)} across ${donations} completed donation${donations === 1 ? "" : "s"} (both parties confirmed the handover). By category: ${rows.map((r) => `${labelFor("category", r.category)} ${formatTotals({ kg: round(r.kg, 2), portions: round(r.portions, 2) })}`).join("; ")}.`;
      return {
        tool: "redistribution_summary", range, data: { total, donations, byCategory: rows }, summary, recordCount: donations,
        references: [{
          label: `Completed donations ${range.from} → ${range.to}`,
          href: ctx.organization.kind === "business" ? "/app/business/donations?tab=completed" : "/app/recipient/donations?tab=completed",
        }],
      };
    },
  },
  {
    name: "surplus_by_weekday",
    description: "Surplus published (listings) and waste recorded, grouped by weekday, for a date range. Use to find which weekdays generate the most surplus.",
    roles: ["business"],
    input_schema: rangeSchema,
    async run(ctx, input) {
      const range = clampRange(ctx, input);
      const { start, end } = instants(ctx, range);
      const tz = ctx.organization.timezone;
      const [listed, waste] = await withUser(ctx.user.id, (tx) => Promise.all([
        tx.unsafe<{ dow: number; kg: number; portions: number; listings: number }[]>(
          `select extract(dow from published_at at time zone $4)::int as dow, ${KG("quantity")} as kg, ${PT("quantity")} as portions, count(*)::int as listings
           from public.food_listings where organization_id = $1 and published_at >= $2 and published_at < $3 group by 1`,
          [ctx.organization.id, start, end, tz] as never[]),
        tx.unsafe<{ dow: number; kg: number; portions: number; logs: number }[]>(
          `select extract(dow from logged_on)::int as dow, ${KG("quantity_discarded")} as kg, ${PT("quantity_discarded")} as portions, count(*)::int as logs
           from public.waste_logs where organization_id = $1 and logged_on between $2::date and $3::date group by 1`,
          [ctx.organization.id, range.from, range.to] as never[]),
      ]));
      const days = WEEKDAYS.map((w) => {
        const l = listed.find((x) => x.dow === w.value);
        const wl = waste.find((x) => x.dow === w.value);
        return { weekday: w.label, listedKg: round(l?.kg ?? 0, 2), listedPortions: round(l?.portions ?? 0, 2), listings: l?.listings ?? 0, wasteKg: round(wl?.kg ?? 0, 2), wastePortions: round(wl?.portions ?? 0, 2) };
      });
      const records = listed.reduce((a, r) => a + r.listings, 0) + waste.reduce((a, r) => a + r.logs, 0);
      const top = [...days].sort((a, b) => b.listedKg + b.wasteKg + (b.listedPortions + b.wastePortions) / 100 - (a.listedKg + a.wasteKg + (a.listedPortions + a.wastePortions) / 100));
      const summary = records === 0
        ? `No surplus listings or waste logs between ${range.from} and ${range.to}.`
        : `Between ${range.from} and ${range.to}, the weekdays with the most surplus (listed + recorded waste) were ${top.slice(0, 3).filter((d) => d.listings || d.wasteKg || d.wastePortions).map((d) => `${d.weekday} (${formatTotals({ kg: round(d.listedKg + d.wasteKg, 2), portions: round(d.listedPortions + d.wastePortions, 2) })})`).join(", ")}.`;
      return {
        tool: "surplus_by_weekday", range, data: { days }, summary, recordCount: records,
        references: [{ label: `Analytics ${range.from} → ${range.to}`, href: `/app/business/analytics?range=custom&from=${range.from}&to=${range.to}` }],
      };
    },
  },
  {
    name: "upcoming_deadlines",
    description: "Open listings and active donations whose collection deadline falls within the next N hours.",
    roles: ["business", "recipient"],
    input_schema: {
      type: "object",
      properties: { hours: { type: "integer", description: "Look-ahead window in hours (1–168).", minimum: 1, maximum: 168 } },
      required: ["hours"],
      additionalProperties: false,
    },
    async run(ctx, input) {
      const hours = Math.min(168, Math.max(1, Number(input.hours) || 24));
      const isBusiness = ctx.organization.kind === "business";
      const rows = await withUser(ctx.user.id, (tx) => tx<{ kind: string; id: string; title: string; status: string; deadline: Date; quantity: number; unit: string }[]>`
        select 'listing' as kind, l.id, l.title, l.status, l.collection_deadline as deadline, l.quantity, l.unit
        from public.food_listings l
        where ${isBusiness ? tx`l.organization_id = ${ctx.organization.id}` : tx`false`}
          and l.status in ('available', 'reserved') and l.collection_deadline > now()
          and l.collection_deadline <= now() + make_interval(hours => ${hours})
        union all
        select 'donation', d.id, l.title, d.status, l.collection_deadline, d.quantity, d.unit
        from public.donations d join public.food_listings l on l.id = d.listing_id
        where ${isBusiness ? tx`d.business_organization_id` : tx`d.recipient_organization_id`} = ${ctx.organization.id}
          and d.status in ('accepted', 'pickup_scheduled') and l.collection_deadline > now()
          and l.collection_deadline <= now() + make_interval(hours => ${hours})
        order by deadline limit 25`);
      const summary = rows.length === 0
        ? `Nothing has a collection deadline in the next ${hours} hours.`
        : `${rows.length} item${rows.length === 1 ? "" : "s"} due within ${hours} hours: ` +
          rows.slice(0, 8).map((r) => `${r.title} (${r.kind}, ${r.status.replace(/_/g, " ")}, ${formatQuantity(r.quantity, r.unit)}, due ${r.deadline.toISOString().slice(0, 16).replace("T", " ")} UTC)`).join("; ") + ".";
      return {
        tool: "upcoming_deadlines", data: { hours, items: rows }, summary, recordCount: rows.length,
        references: rows.slice(0, 8).map((r) => ({
          label: r.title,
          href: r.kind === "donation" ? `/app/donations/${r.id}` : isBusiness ? `/app/business/surplus/${r.id}` : `/app/recipient/listings/${r.id}`,
        })),
      };
    },
  },
  {
    name: "forecast_for_date",
    description: "Latest Predict AI forecasts for a target date: predicted demand, recommended preparation and typical preparation per menu item, with the model used and whether it was trained on synthetic data.",
    roles: ["business"],
    input_schema: {
      type: "object",
      properties: { date: dateProp },
      required: ["date"],
      additionalProperties: false,
    },
    async run(ctx, input) {
      const today = localDateString(new Date(), ctx.organization.timezone);
      const date = typeof input.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : addDays(today, 1);
      const rows = await withUser(ctx.user.id, (tx) => tx<{ menuItem: string; unit: string; predictedDemand: number; recommendedPreparation: number; typicalPreparation: number | null; algorithm: string; isSyntheticData: boolean; modelVersion: string; mae: number | null }[]>`
        select distinct on (lower(f.menu_item)) f.menu_item, f.unit, f.predicted_demand, f.recommended_preparation, f.typical_preparation,
               f.algorithm, f.is_synthetic_data, m.model_version, e.mae
        from public.forecasts f join public.forecast_models m on m.id = f.forecast_model_id
        left join public.model_evaluations e on e.forecast_model_id = m.id and e.is_selected
        where f.organization_id = ${ctx.organization.id} and f.target_date = ${date}
        order by lower(f.menu_item), f.generated_at desc`);
      const synthetic = rows.some((r) => r.isSyntheticData);
      const summary = rows.length === 0
        ? `There is no forecast for ${date}. Run a forecast on the Forecasting page first.`
        : `Forecast for ${date} (${rows[0].algorithm.replace(/_/g, " ")}${synthetic ? ", trained on SYNTHETIC demo data" : ""}): ` +
          rows.map((r) => `${r.menuItem}: demand ≈ ${formatQuantity(round(r.predictedDemand, 1), r.unit)}, prepare ${formatQuantity(r.recommendedPreparation, r.unit)}${r.typicalPreparation !== null ? ` (usually ${formatQuantity(round(r.typicalPreparation, 1), r.unit)})` : ""}`).join("; ") + ".";
      return {
        tool: "forecast_for_date", data: { date, items: rows }, summary, recordCount: rows.length, synthetic,
        references: [{ label: `Forecasts for ${date}`, href: "/app/business/forecasts" }],
      };
    },
  },
  {
    name: "unmatched_listings",
    description: "Open surplus listings that have not yet been accepted by any recipient, with the number of pending offers or requests on each.",
    roles: ["business"],
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    async run(ctx) {
      const rows = await withUser(ctx.user.id, (tx) => tx<{ id: string; title: string; status: string; quantity: number; unit: string; deadline: Date; pending: number }[]>`
        select l.id, l.title, l.status, l.quantity, l.unit, l.collection_deadline as deadline,
               (select count(*)::int from public.donation_offers o where o.listing_id = l.id and o.status = 'pending') as pending
        from public.food_listings l
        where l.organization_id = ${ctx.organization.id} and l.status in ('available', 'reserved') and l.collection_deadline > now()
        order by l.collection_deadline limit 25`);
      const summary = rows.length === 0
        ? "Every open listing has been allocated — there are no unmatched listings."
        : `${rows.length} open listing${rows.length === 1 ? " is" : "s are"} not yet accepted: ` +
          rows.slice(0, 8).map((r) => `${r.title} (${formatQuantity(r.quantity, r.unit)}, ${r.pending} pending offer${r.pending === 1 ? "" : "s"}/request${r.pending === 1 ? "" : "s"})`).join("; ") + ".";
      return {
        tool: "unmatched_listings", data: { items: rows }, summary, recordCount: rows.length,
        references: rows.slice(0, 8).map((r) => ({ label: r.title, href: `/app/business/surplus/${r.id}` })),
      };
    },
  },
  {
    name: "overproduction_insights",
    description: "Evidence about recurring overproduction for a date range: menu items with the most recorded waste, average prepared vs served by item from demand history, and the latest preparation recommendations compared with typical preparation.",
    roles: ["business"],
    input_schema: rangeSchema,
    async run(ctx, input) {
      const range = clampRange(ctx, input);
      const [items, demand, recs] = await withUser(ctx.user.id, (tx) => Promise.all([
        tx.unsafe<{ foodItem: string; unit: string; discarded: number; overproductionLogs: number; logs: number }[]>(
          `select food_item, case when unit = 'g' then 'kg' else unit end as unit,
                  sum(case when unit = 'g' then quantity_discarded / 1000.0 else quantity_discarded end)::float8 as discarded,
                  count(*) filter (where reason = 'overproduction')::int as overproduction_logs, count(*)::int as logs
           from public.waste_logs where organization_id = $1 and logged_on between $2::date and $3::date
           group by 1, 2 order by logs desc, discarded desc limit 6`, [ctx.organization.id, range.from, range.to] as never[]),
        tx.unsafe<{ menuItem: string; unit: string; days: number; avgPrepared: number; avgServed: number; synthetic: boolean }[]>(
          `select menu_item, case when unit = 'g' then 'kg' else unit end as unit, count(*)::int as days,
                  avg(case when unit = 'g' then quantity_prepared / 1000.0 else quantity_prepared end)::float8 as avg_prepared,
                  avg(case when unit = 'g' then quantity_served / 1000.0 else quantity_served end)::float8 as avg_served,
                  bool_or(is_synthetic or source = 'synthetic_demo') as synthetic
           from public.demand_observations where organization_id = $1 and observed_on between $2::date and $3::date
           group by 1, 2 having count(*) >= 3 order by (avg(quantity_prepared) - avg(quantity_served)) desc limit 6`,
          [ctx.organization.id, range.from, range.to] as never[]),
        tx<{ menuItem: string; unit: string; avgRecommended: number; avgTypical: number; days: number }[]>`
          select menu_item, unit, avg(recommended_preparation)::float8 as avg_recommended, avg(typical_preparation)::float8 as avg_typical,
                 count(*)::int as days
          from public.forecasts where organization_id = ${ctx.organization.id}
            and forecast_model_id = (select id from public.forecast_models where organization_id = ${ctx.organization.id} order by created_at desc limit 1)
            and typical_preparation is not null
          group by menu_item, unit order by (avg(typical_preparation) - avg(recommended_preparation)) desc limit 6`,
      ]));
      const synthetic = demand.some((d) => d.synthetic);
      const lines: string[] = [];
      for (const d of demand.slice(0, 3)) {
        const gap = d.avgPrepared - d.avgServed;
        if (gap > 0) {
          lines.push(`${d.menuItem}: on average ${formatQuantity(round(d.avgPrepared, 1), d.unit)} prepared vs ${formatQuantity(round(d.avgServed, 1), d.unit)} served over ${d.days} days (≈${Math.round((gap / Math.max(d.avgPrepared, 1e-9)) * 100)}% unserved).`);
        }
      }
      for (const r of recs.slice(0, 3)) {
        if (r.avgTypical > r.avgRecommended) {
          lines.push(`Predict AI recommends about ${formatQuantity(round(r.avgRecommended, 1), r.unit)} of ${r.menuItem} per day versus a typical ${formatQuantity(round(r.avgTypical, 1), r.unit)} (estimate).`);
        }
      }
      for (const w of items.slice(0, 2)) {
        if (w.overproductionLogs > 0) lines.push(`${w.foodItem} has ${w.overproductionLogs} waste log${w.overproductionLogs === 1 ? "" : "s"} citing overproduction (${formatQuantity(round(w.discarded, 2), w.unit)} discarded).`);
      }
      const records = items.reduce((a, r) => a + r.logs, 0) + demand.reduce((a, r) => a + r.days, 0);
      const summary = lines.length === 0
        ? `There is not enough recorded preparation, demand or waste data between ${range.from} and ${range.to} to identify recurring overproduction.`
        : `Evidence of recurring overproduction (${range.from} → ${range.to})${synthetic ? " — based partly on SYNTHETIC demo data" : ""}: ${lines.join(" ")} Suggested actions: prepare closer to the recommended quantities for these items, review same-weekday patterns before ordering, and list predictable surplus earlier so recipients have time to collect.`;
      return {
        tool: "overproduction_insights", range, data: { wasteItems: items, demand, recommendations: recs }, summary, recordCount: records, synthetic,
        references: [
          { label: "Forecasting", href: "/app/business/forecasts" },
          { label: `Waste logs ${range.from} → ${range.to}`, href: `/app/business/waste-logs?from=${range.from}&to=${range.to}` },
        ],
      };
    },
  },
  {
    name: "donation_status_summary",
    description: "Current counts of offers/requests and donations by status for the organization.",
    roles: ["business", "recipient"],
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    async run(ctx) {
      const col = ctx.organization.kind === "business" ? "business_organization_id" : "recipient_organization_id";
      const [offers, donations] = await withUser(ctx.user.id, (tx) => Promise.all([
        tx.unsafe<{ status: string; n: number }[]>(`select status, count(*)::int as n from public.donation_offers where ${col} = $1 group by status`, [ctx.organization.id] as never[]),
        tx.unsafe<{ status: string; n: number }[]>(`select status, count(*)::int as n from public.donations where ${col} = $1 group by status`, [ctx.organization.id] as never[]),
      ]));
      const fmt = (rows: { status: string; n: number }[]) => rows.map((r) => `${r.n} ${r.status.replace(/_/g, " ")}`).join(", ") || "none";
      return {
        tool: "donation_status_summary", data: { offers, donations },
        summary: `Offers and requests: ${fmt(offers)}. Donations: ${fmt(donations)}.`,
        recordCount: offers.reduce((a, r) => a + r.n, 0) + donations.reduce((a, r) => a + r.n, 0),
        references: [{ label: "Donations", href: ctx.organization.kind === "business" ? "/app/business/donations" : "/app/recipient/donations" }],
      };
    },
  },
  {
    name: "available_matches",
    description: "Top open listings the recipient organization is eligible to receive right now, ranked by the Match AI score.",
    roles: ["recipient"],
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    async run(ctx) {
      const { results } = await rankListingsForMe(ctx, { compatibility: "eligible" });
      const top = results.slice(0, 8).map((r) => ({
        id: r.listing.id, title: r.listing.title, business: r.listing.businessName, quantity: r.listing.quantity, unit: r.listing.unit,
        score: r.score, distanceKm: r.distanceKm === null ? null : round(r.distanceKm, 1), deadline: r.listing.collectionDeadline,
      }));
      const summary = top.length === 0
        ? "There are no open listings your organization is currently eligible for."
        : `${results.length} eligible listing${results.length === 1 ? "" : "s"}. Top matches: ${top.slice(0, 5).map((t) => `${t.title} from ${t.business} (${formatQuantity(t.quantity, t.unit)}, score ${Math.round((t.score ?? 0) * 100)})`).join("; ")}.`;
      return {
        tool: "available_matches", data: { items: top }, summary, recordCount: results.length,
        references: top.slice(0, 5).map((t) => ({ label: t.title, href: `/app/recipient/listings/${t.id}` })),
      };
    },
  },
];

export function toolsFor(kind: "business" | "recipient"): ToolSpec[] {
  return TOOLS.filter((t) => t.roles.includes(kind));
}
