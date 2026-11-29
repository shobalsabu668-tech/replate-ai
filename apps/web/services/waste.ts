import "server-only";
import type { z } from "zod";
import type { OrgContext } from "@/lib/auth/guards";
import { withUser } from "@/lib/db";
import { DISPOSAL_ROUTES, type DisposalRoute, type QuantityUnit } from "@/lib/domain/constants";
import { summarizeDiversion } from "@/lib/domain/waste";
import { NotFoundError } from "@/lib/errors";
import type { wasteLogSchema } from "@/lib/validation";

export type WasteLogInput = z.output<typeof wasteLogSchema>;

export interface WasteLog {
  id: string;
  loggedOn: string;
  foodItem: string;
  category: string;
  quantityPrepared: number | null;
  quantityServed: number | null;
  quantityDiscarded: number;
  unit: QuantityUnit;
  reason: string;
  disposalRoute: DisposalRoute;
  notes: string | null;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
  edited: boolean;
}

function row(input: WasteLogInput) {
  return {
    loggedOn: input.loggedOn,
    foodItem: input.foodItem,
    category: input.category,
    quantityPrepared: input.quantityPrepared ?? null,
    quantityServed: input.quantityServed ?? null,
    quantityDiscarded: input.quantityDiscarded,
    unit: input.unit,
    reason: input.reason,
    disposalRoute: input.disposalRoute,
    notes: input.notes ?? null,
  };
}

export async function createWasteLog(ctx: OrgContext, input: WasteLogInput): Promise<string> {
  return withUser(ctx.user.id, async (tx) => {
    const [r] = await tx<{ id: string }[]>`
      insert into public.waste_logs ${tx({ ...row(input), organizationId: ctx.organization.id, createdBy: ctx.user.id, updatedBy: ctx.user.id } as never)}
      returning id`;
    return r.id;
  });
}

export async function updateWasteLog(ctx: OrgContext, id: string, input: WasteLogInput): Promise<void> {
  await withUser(ctx.user.id, async (tx) => {
    const updated = await tx`
      update public.waste_logs set ${tx({ ...row(input), updatedBy: ctx.user.id } as never)}
      where id = ${id} and organization_id = ${ctx.organization.id} returning id`;
    if (updated.length === 0) throw NotFoundError("Waste log");
  });
}

export async function deleteWasteLog(ctx: OrgContext, id: string): Promise<void> {
  await withUser(ctx.user.id, async (tx) => {
    const deleted = await tx`delete from public.waste_logs where id = ${id} and organization_id = ${ctx.organization.id} returning id`;
    if (deleted.length === 0) throw NotFoundError("Waste log");
  });
}

export async function listWasteLogs(ctx: OrgContext, opts: { from?: string; to?: string; page?: number; pageSize?: number } = {}) {
  const pageSize = Math.min(opts.pageSize ?? 25, 100);
  const page = Math.max(1, opts.page ?? 1);
  return withUser(ctx.user.id, async (tx) => {
    const rows = await tx<(WasteLog & { total: number })[]>`
      select w.*, (w.updated_at > w.created_at) as edited, count(*) over ()::int as total
      from public.waste_logs w
      where w.organization_id = ${ctx.organization.id}
        ${opts.from ? tx`and w.logged_on >= ${opts.from}` : tx``}
        ${opts.to ? tx`and w.logged_on <= ${opts.to}` : tx``}
      order by w.logged_on desc, w.created_at desc
      limit ${pageSize} offset ${(page - 1) * pageSize}`;
    const total = rows[0]?.total ?? 0;
    return { items: rows.map(({ total: _t, ...r }) => r as WasteLog), total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
  });
}

export interface WasteBucket {
  period: string;
  kg: number;
  portions: number;
  logs: number;
}

/** Recorded waste grouped by day, ISO week or month (separate kg and portion totals). */
export async function wasteReport(ctx: OrgContext, granularity: "day" | "week" | "month", from: string, to: string) {
  return withUser(ctx.user.id, async (tx) => {
    const trunc = granularity;
    const buckets = await tx<WasteBucket[]>`
      select to_char(date_trunc(${trunc}, logged_on::timestamp), 'YYYY-MM-DD') as period,
             coalesce(sum(case unit when 'kg' then quantity_discarded when 'g' then quantity_discarded / 1000 end), 0)::numeric(12,3) as kg,
             coalesce(sum(case when unit = 'portions' then quantity_discarded end), 0)::numeric(12,3) as portions,
             count(*)::int as logs
      from public.waste_logs
      where organization_id = ${ctx.organization.id} and logged_on between ${from} and ${to}
      group by 1 order by 1`;
    const byReason = await tx<{ reason: string; kg: number; portions: number; logs: number }[]>`
      select reason,
             coalesce(sum(case unit when 'kg' then quantity_discarded when 'g' then quantity_discarded / 1000 end), 0)::numeric(12,3) as kg,
             coalesce(sum(case when unit = 'portions' then quantity_discarded end), 0)::numeric(12,3) as portions,
             count(*)::int as logs
      from public.waste_logs
      where organization_id = ${ctx.organization.id} and logged_on between ${from} and ${to}
      group by reason order by logs desc`;
    const byCategory = await tx<{ category: string; kg: number; portions: number; logs: number }[]>`
      select category,
             coalesce(sum(case unit when 'kg' then quantity_discarded when 'g' then quantity_discarded / 1000 end), 0)::numeric(12,3) as kg,
             coalesce(sum(case when unit = 'portions' then quantity_discarded end), 0)::numeric(12,3) as portions,
             count(*)::int as logs
      from public.waste_logs
      where organization_id = ${ctx.organization.id} and logged_on between ${from} and ${to}
      group by category order by logs desc`;
    const byItem = await tx<{ foodItem: string; unit: string; discarded: number; prepared: number | null; logs: number }[]>`
      select food_item, case when unit = 'g' then 'kg' else unit end as unit,
             sum(case when unit = 'g' then quantity_discarded / 1000 else quantity_discarded end)::numeric(12,3) as discarded,
             sum(case when unit = 'g' then quantity_prepared / 1000 else quantity_prepared end)::numeric(12,3) as prepared,
             count(*)::int as logs
      from public.waste_logs
      where organization_id = ${ctx.organization.id} and logged_on between ${from} and ${to}
      group by 1, 2 order by logs desc, discarded desc limit 10`;
    const routeRows = await tx<{ route: DisposalRoute; kg: number; portions: number; logs: number }[]>`
      select disposal_route as route,
             coalesce(sum(case unit when 'kg' then quantity_discarded when 'g' then quantity_discarded / 1000 end), 0)::float8 as kg,
             coalesce(sum(case when unit = 'portions' then quantity_discarded end), 0)::float8 as portions,
             count(*)::int as logs
      from public.waste_logs
      where organization_id = ${ctx.organization.id} and logged_on between ${from} and ${to}
      group by 1`;
    // Every destination in hierarchy order, including those with nothing recorded.
    const byRoute = DISPOSAL_ROUTES.map((r) => routeRows.find((x) => x.route === r.value) ?? { route: r.value, kg: 0, portions: 0, logs: 0 });
    return { buckets, byReason, byCategory, byItem, byRoute, diversion: summarizeDiversion(routeRows) };
  });
}

/** Edit history for one waste log, from the database audit trail. */
export async function wasteLogHistory(ctx: OrgContext, id: string) {
  return withUser(ctx.user.id, (tx) => tx<{ action: string; occurredAt: Date; oldData: Record<string, unknown> | null; newData: Record<string, unknown> | null; actorName: string | null }[]>`
    select a.action, a.occurred_at, a.old_data, a.new_data, p.full_name as actor_name
    from public.audit_logs a left join public.profiles p on p.id = a.actor_user_id
    where a.entity_type = 'waste_logs' and a.entity_id = ${id} and a.organization_id = ${ctx.organization.id}
    order by a.occurred_at`);
}
