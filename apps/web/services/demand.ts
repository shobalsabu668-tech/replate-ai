import "server-only";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import type { OrgContext } from "@/lib/auth/guards";
import { withSystem, withUser, type Tx } from "@/lib/db";
import { MAX_CSV_BYTES, parseDemandCsv, type CsvIssue, type DemandRow } from "@/lib/domain/forecast/csv";
import { addDays, localDateString } from "@/lib/domain/time";
import { DomainError } from "@/lib/errors";
import type { demandObservationSchema } from "@/lib/validation";

export interface ImportSummary {
  datasetId: string | null;
  imported: number;
  rejected: number;
  errors: CsvIssue[];
  warnings: CsvIssue[];
  missingColumns: string[];
  dateStart: string | null;
  dateEnd: string | null;
  menuItems: number;
  missingOptionalValues: Record<string, number>;
  /** Rows that replaced an existing observation for the same date and menu item. */
  replaced: number;
}

/**
 * Write observations. Real data (CSV or manual) replaces an existing row for
 * the same date and menu item: the latest upload wins and the row moves to the
 * new dataset. Synthetic demo rows never replace anything: real history always
 * wins. `is_synthetic` follows `source` (database trigger), so real data that
 * replaces a synthetic row stops being labelled synthetic.
 */
async function insertObservations(
  tx: Tx,
  ctx: OrgContext,
  datasetId: string,
  rows: DemandRow[],
  source: "csv" | "manual" | "synthetic_demo",
): Promise<{ inserted: number; replaced: number; skipped: number }> {
  const chunk = 500;
  const counts = { inserted: 0, replaced: 0, skipped: 0 };
  for (let i = 0; i < rows.length; i += chunk) {
    const values = rows.slice(i, i + chunk).map((r) => ({
      organizationId: ctx.organization.id,
      datasetId,
      observedOn: r.observedOn,
      menuItem: r.menuItem,
      category: r.category,
      quantityPrepared: r.quantityPrepared,
      quantityServed: r.quantityServed,
      quantityDiscarded: r.quantityDiscarded,
      unit: r.unit,
      expectedCustomers: r.expectedCustomers,
      actualCustomers: r.actualCustomers,
      isHoliday: r.isHoliday,
      specialEvent: r.specialEvent,
      source,
      createdBy: ctx.user.id,
    }));
    if (source === "synthetic_demo") {
      const written = await tx`
        insert into public.demand_observations ${tx(values as never)}
        on conflict (organization_id, observed_on, lower(menu_item)) do nothing
        returning id`;
      counts.inserted += written.length;
      counts.skipped += values.length - written.length;
      continue;
    }
    const written = await tx<{ inserted: boolean }[]>`
      insert into public.demand_observations ${tx(values as never)}
      on conflict (organization_id, observed_on, lower(menu_item)) do update set
        dataset_id = excluded.dataset_id, category = excluded.category,
        quantity_prepared = excluded.quantity_prepared, quantity_served = excluded.quantity_served,
        quantity_discarded = excluded.quantity_discarded, unit = excluded.unit,
        expected_customers = excluded.expected_customers, actual_customers = excluded.actual_customers,
        is_holiday = excluded.is_holiday, special_event = excluded.special_event, source = excluded.source
      returning (xmax = 0) as inserted`;
    for (const w of written) {
      if (w.inserted) counts.inserted += 1;
      else counts.replaced += 1;
    }
  }
  return counts;
}

export async function importDemandCsv(ctx: OrgContext, text: string, filename: string): Promise<ImportSummary> {
  if (Buffer.byteLength(text, "utf8") > MAX_CSV_BYTES) {
    throw new DomainError("invalid_file", "CSV files must be 2 MB or smaller.");
  }
  const today = localDateString(new Date(), ctx.organization.timezone);
  const parsed = parseDemandCsv(text, { today });
  const summary: ImportSummary = {
    datasetId: null,
    imported: 0,
    rejected: parsed.stats.invalidRows,
    errors: parsed.errors.slice(0, 100),
    warnings: parsed.warnings,
    missingColumns: parsed.missingColumns,
    dateStart: parsed.stats.dateStart,
    dateEnd: parsed.stats.dateEnd,
    menuItems: parsed.stats.menuItems,
    missingOptionalValues: parsed.stats.missingOptionalValues,
    replaced: 0,
  };
  if (parsed.missingColumns.length > 0 || parsed.rows.length === 0) return summary;

  const checksum = createHash("sha256").update(text).digest("hex");
  const { datasetId, replaced } = await withUser(ctx.user.id, async (tx) => {
    const [dataset] = await tx<{ id: string }[]>`
      insert into public.demand_datasets (organization_id, source, filename, checksum, row_count, rejected_count, date_start, date_end, uploaded_by)
      values (${ctx.organization.id}, 'csv', ${filename.slice(0, 200)}, ${checksum}, ${parsed.rows.length}, ${parsed.stats.invalidRows},
              ${parsed.stats.dateStart}, ${parsed.stats.dateEnd}, ${ctx.user.id})
      returning id`;
    const counts = await insertObservations(tx, ctx, dataset.id, parsed.rows, "csv");
    return { datasetId: dataset.id, replaced: counts.replaced };
  });
  summary.datasetId = datasetId;
  summary.imported = parsed.rows.length;
  summary.replaced = replaced;
  if (replaced > 0) {
    summary.warnings.push({
      row: 0,
      message: `${replaced} row(s) replaced existing observations for the same date and menu item. Those rows now belong to this upload, so deleting this upload deletes them.`,
    });
  }
  return summary;
}

export async function addObservation(ctx: OrgContext, input: z.output<typeof demandObservationSchema>): Promise<void> {
  const today = localDateString(new Date(), ctx.organization.timezone);
  if (input.observedOn > today) throw new DomainError("invalid_input", "Observations cannot be dated in the future.");
  await withUser(ctx.user.id, async (tx) => {
    let [dataset] = await tx<{ id: string }[]>`
      select id from public.demand_datasets where organization_id = ${ctx.organization.id} and source = 'manual' limit 1`;
    if (!dataset) {
      [dataset] = await tx<{ id: string }[]>`
        insert into public.demand_datasets (organization_id, source, filename, row_count, uploaded_by)
        values (${ctx.organization.id}, 'manual', 'Manual entries', 0, ${ctx.user.id}) returning id`;
    }
    await insertObservations(tx, ctx, dataset.id, [
      {
        observedOn: input.observedOn,
        menuItem: input.menuItem,
        category: input.category ?? null,
        quantityPrepared: input.quantityPrepared,
        quantityServed: input.quantityServed,
        quantityDiscarded: input.quantityDiscarded ?? null,
        unit: input.unit,
        expectedCustomers: input.expectedCustomers ?? null,
        actualCustomers: input.actualCustomers ?? null,
        isHoliday: input.isHoliday,
        specialEvent: input.specialEvent ?? null,
      },
    ], "manual");
  });
}

/** Read the bundled SYNTHETIC dataset and shift it so the last day is yesterday (in the org's time zone). */
export async function readSyntheticDataset(timezone: string): Promise<DemandRow[]> {
  const file = path.join(process.cwd(), "data", "synthetic_demand.csv");
  const text = await fs.readFile(file, "utf8");
  const yesterday = addDays(localDateString(new Date(), timezone), -1);
  const parsed = parseDemandCsv(text, { today: "9999-12-31" });
  const last = parsed.rows.reduce((m, r) => (r.observedOn > m ? r.observedOn : m), "0000-00-00");
  const shift = Math.round((Date.parse(`${yesterday}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / 86_400_000);
  return parsed.rows.map((r) => ({ ...r, observedOn: addDays(r.observedOn, shift) }));
}

/**
 * Load the synthetic demo dataset. Days for which the business already has a
 * real observation of the same menu item are skipped, so real data is never
 * overwritten (and "Remove synthetic data" can never delete it).
 * Returns the number of synthetic rows written and skipped.
 */
export async function loadSyntheticDemo(ctx: OrgContext): Promise<{ rows: number; skipped: number }> {
  const rows = await readSyntheticDataset(ctx.organization.timezone);
  // Written with the system connection because synthetic datasets carry
  // is_synthetic = true, a column end users cannot set. Authorisation: the
  // caller is a member of this business (checked by the server action).
  const counts = await withSystem(async (tx) => {
    await tx`delete from public.demand_datasets where organization_id = ${ctx.organization.id} and source = 'synthetic_demo'`;
    const [dataset] = await tx<{ id: string }[]>`
      insert into public.demand_datasets (organization_id, source, filename, row_count, date_start, date_end, is_synthetic, uploaded_by)
      values (${ctx.organization.id}, 'synthetic_demo', 'REPLATE synthetic demo dataset', ${rows.length},
              ${rows[0]?.observedOn ?? null}, ${rows.at(-1)?.observedOn ?? null}, true, ${ctx.user.id})
      returning id`;
    const result = await insertObservations(tx, ctx, dataset.id, rows, "synthetic_demo");
    await tx`update public.demand_datasets set row_count = ${result.inserted} where id = ${dataset.id}`;
    return result;
  }, ctx.user.id);
  return { rows: counts.inserted, skipped: counts.skipped };
}

export async function removeSyntheticData(ctx: OrgContext): Promise<void> {
  await withUser(ctx.user.id, (tx) => tx`
    delete from public.demand_datasets where organization_id = ${ctx.organization.id} and source = 'synthetic_demo'`);
}

export async function deleteDataset(ctx: OrgContext, id: string): Promise<void> {
  await withUser(ctx.user.id, (tx) => tx`delete from public.demand_datasets where id = ${id} and organization_id = ${ctx.organization.id}`);
}

export interface DemandSummary {
  rows: number;
  items: number;
  start: string | null;
  end: string | null;
  syntheticRows: number;
  datasets: { id: string; source: string; filename: string | null; rowCount: number; rejectedCount: number; dateStart: string | null; dateEnd: string | null; isSynthetic: boolean; createdAt: Date }[];
}

export async function demandSummary(ctx: OrgContext): Promise<DemandSummary> {
  return withUser(ctx.user.id, async (tx) => {
    const [stats] = await tx<{ rows: number; items: number; start: string | null; end: string | null; syntheticRows: number }[]>`
      select count(*)::int as rows, count(distinct lower(menu_item))::int as items, min(observed_on) as start, max(observed_on) as end,
             count(*) filter (where is_synthetic or source = 'synthetic_demo')::int as synthetic_rows
      from public.demand_observations where organization_id = ${ctx.organization.id}`;
    const datasets = await tx<DemandSummary["datasets"]>`
      select d.id, d.source, d.filename, d.date_start, d.date_end, d.is_synthetic, d.created_at, d.rejected_count,
             (select count(*)::int from public.demand_observations o where o.dataset_id = d.id) as row_count
      from public.demand_datasets d where d.organization_id = ${ctx.organization.id}
      order by d.created_at desc limit 20`;
    return { ...stats, datasets };
  });
}

export interface ObservationForModel {
  date: string;
  menuItem: string;
  quantityPrepared: number;
  quantityServed: number;
  unit: "kg" | "portions";
  expectedCustomers: number | null;
  isHoliday: boolean;
  specialEvent: string | null;
  isSynthetic: boolean;
}

/**
 * All observations for the organisation, with grams converted to kilograms
 * (exact factor). Menu items are matched case-insensitively, as the database
 * does, and every row of one item carries its most recent spelling, so
 * "Rice" and "rice" form one series.
 */
export async function observationsForModel(ctx: OrgContext): Promise<ObservationForModel[]> {
  const rows = await withUser(ctx.user.id, (tx) => tx<(Omit<ObservationForModel, "date" | "unit"> & { observedOn: string; unit: string; source: string })[]>`
    select observed_on, menu_item, quantity_prepared, quantity_served, unit, expected_customers, is_holiday, special_event,
           (is_synthetic or source = 'synthetic_demo') as is_synthetic, source
    from public.demand_observations where organization_id = ${ctx.organization.id}
    order by observed_on limit 50000`);
  const spelling = new Map<string, string>();
  for (const r of rows) spelling.set(r.menuItem.trim().toLowerCase(), r.menuItem.trim());
  return rows.map((r) => ({
    date: r.observedOn,
    menuItem: spelling.get(r.menuItem.trim().toLowerCase()) ?? r.menuItem,
    quantityPrepared: r.unit === "g" ? r.quantityPrepared / 1000 : r.quantityPrepared,
    quantityServed: r.unit === "g" ? r.quantityServed / 1000 : r.quantityServed,
    unit: r.unit === "portions" ? "portions" : "kg",
    expectedCustomers: r.expectedCustomers,
    isHoliday: r.isHoliday,
    specialEvent: r.specialEvent,
    isSynthetic: r.isSynthetic,
  }));
}

/** Daily served demand per item for the history chart. */
export async function demandHistory(ctx: OrgContext, days = 90) {
  return withUser(ctx.user.id, (tx) => tx<{ observedOn: string; menuItem: string; unit: string; served: number; prepared: number }[]>`
    select observed_on, menu_item, case when unit = 'g' then 'kg' else unit end as unit,
           (case when unit = 'g' then quantity_served / 1000 else quantity_served end)::numeric(12,3) as served,
           (case when unit = 'g' then quantity_prepared / 1000 else quantity_prepared end)::numeric(12,3) as prepared
    from public.demand_observations
    where organization_id = ${ctx.organization.id}
      and observed_on >= (select max(observed_on) from public.demand_observations where organization_id = ${ctx.organization.id}) - ${days}::int
    order by observed_on`);
}
