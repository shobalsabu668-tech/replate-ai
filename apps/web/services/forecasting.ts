import "server-only";
import { createHash } from "node:crypto";
import type { OrgContext } from "@/lib/auth/guards";
import { withSystem, withUser } from "@/lib/db";
import { evaluateBaseline, forecastBaseline, type SeriesPoint } from "@/lib/domain/forecast/baseline";
import { addDays, localDateString } from "@/lib/domain/time";
import { DomainError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { observationsForModel, type ObservationForModel } from "./demand";
import { mlConfigured, mlRunForecast, MlServiceError, type MlForecastResponse } from "./ml-client";

export type ForecastEngine = "ml_service" | "fallback_baseline";

export interface ForecastRunResult {
  modelId: string;
  engine: ForecastEngine;
  status: string;
  notice?: string;
}

const minDate = (a: string, b: string) => (a < b ? a : b);

function fingerprintOf(obs: ObservationForModel[]): string {
  const rows = obs
    .map((o) => [o.date, o.menuItem.toLowerCase(), o.quantityPrepared, o.quantityServed, o.unit, o.expectedCustomers, o.isHoliday, o.specialEvent ?? ""])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[1]).localeCompare(String(b[1])));
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

/**
 * Transparent fallback when the ML service is unavailable. It computes the
 * same-weekday historical average and evaluates it on the last 14 days. No
 * model is trained and no uncertainty interval is produced.
 */
function fallbackRun(obs: ObservationForModel[], horizonDays: number, origin: string): MlForecastResponse {
  const byItem = new Map<string, SeriesPoint[]>();
  const units = new Map<string, "kg" | "portions">();
  for (const o of obs) {
    const list = byItem.get(o.menuItem) ?? [];
    list.push({ date: o.date, served: o.quantityServed, prepared: o.quantityPrepared });
    byItem.set(o.menuItem, list);
    units.set(o.menuItem, o.unit);
  }
  const evaluation = evaluateBaseline(byItem, 14);
  const targets = Array.from({ length: horizonDays }, (_, i) => addDays(origin, i + 1));
  const fc = forecastBaseline(byItem, targets);
  const dates = obs.map((o) => o.date).sort();
  return {
    model_version: `fallback-historical_average-${new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15)}Z`,
    model_ref: "fallback",
    model_source: "trained",
    data_fingerprint: fingerprintOf(obs),
    trained_at: new Date().toISOString(),
    engine: "ml_service",
    is_synthetic: obs.some((o) => o.isSynthetic),
    dataset: { rows: obs.length, menu_items: byItem.size, start: dates[0], end: dates.at(-1) as string, excluded_items: [] },
    evaluation: {
      status: evaluation.n > 0 ? "baseline_only" : "insufficient_data",
      message:
        evaluation.n > 0
          ? `Fallback baseline evaluated on the last 14 days (${evaluation.n} item-days). The ML service was unavailable, so no models were trained.`
          : "The ML service was unavailable and there is too little history to evaluate the fallback baseline.",
      train_rows: obs.length - evaluation.n,
      test_rows: evaluation.n,
      train_start: dates[0] ?? null,
      train_end: evaluation.testStart ? addDays(evaluation.testStart, -1) : null,
      test_start: evaluation.testStart,
      test_end: evaluation.testEnd,
      candidates: evaluation.n > 0 ? [{ algorithm: "historical_average", mae: evaluation.mae, rmse: evaluation.rmse, wape: evaluation.wape, n: evaluation.n }] : [],
      selected_algorithm: "historical_average",
      selection_reason: "Fallback: the Python forecasting service could not be reached, so the transparent same-weekday average was used.",
    },
    interval: null,
    forecasts: fc.map((f) => {
      const unit = units.get(f.item) ?? "portions";
      const pred = Math.max(0, f.predicted);
      return {
        menu_item: f.item,
        date: f.date,
        unit,
        predicted_demand: Math.round(pred * 1000) / 1000,
        lower_bound: null,
        upper_bound: null,
        recommended_preparation: unit === "portions" ? Math.ceil(pred - 1e-9) : Math.ceil(pred * 10 - 1e-9) / 10,
        typical_preparation: f.typicalPreparation,
        expected_surplus_if_typical: f.typicalPreparation === null ? null : Math.max(0, f.typicalPreparation - pred),
      };
    }),
    backtest: [],
    patterns: [],
    feature_spec: { method: "same-weekday mean of the previous 4 weeks", min_lag_days: 7 },
    warnings: ["The ML service was unavailable. These forecasts come from the fallback baseline and carry no uncertainty interval."],
  };
}

export async function runForecast(ctx: OrgContext, opts: { horizonDays: number; serviceLevel: number }): Promise<ForecastRunResult> {
  const obs = await observationsForModel(ctx);
  if (obs.length === 0) {
    throw new DomainError("no_data", "Add historical demand data (CSV upload or manual entry) before forecasting.");
  }
  const lastDate = obs.reduce((m, o) => (o.date > m ? o.date : m), obs[0].date);
  const today = localDateString(new Date(), ctx.organization.timezone);
  // Forecasts cover origin+1 … origin+horizon. Every target date needs the
  // demand observed 7 days earlier, so the latest usable origin is
  // lastDate + (7 − horizon). Forecast from today (i.e. starting tomorrow)
  // whenever the data allows it.
  const origin = minDate(today, addDays(lastDate, 7 - opts.horizonDays));
  const isSynthetic = obs.some((o) => o.isSynthetic);

  let engine: ForecastEngine = "ml_service";
  let result: MlForecastResponse;
  let notice: string | undefined;
  try {
    if (!mlConfigured()) throw new MlServiceError("ML service is not configured.");
    result = await mlRunForecast({
      organization_id: ctx.organization.id,
      horizon_days: opts.horizonDays,
      service_level: opts.serviceLevel,
      origin_date: origin,
      is_synthetic: isSynthetic,
      observations: obs.map((o) => ({
        date: o.date,
        menu_item: o.menuItem,
        quantity_prepared: o.quantityPrepared,
        quantity_served: Math.min(o.quantityServed, o.quantityPrepared),
        unit: o.unit,
        expected_customers: o.expectedCustomers,
        is_holiday: o.isHoliday,
        special_event: o.specialEvent,
      })),
    });
  } catch (error) {
    if (!(error instanceof MlServiceError)) throw error;
    if (error.status === 422) throw new DomainError("invalid_input", error.message);
    logger.warn("ML service unavailable; using fallback baseline", { reason: error.message });
    engine = "fallback_baseline";
    result = fallbackRun(obs, opts.horizonDays, origin);
    notice = "The ML service was unavailable, so a transparent fallback baseline was used.";
  }
  if (origin < today) {
    result.warnings.push(
      `The most recent observation is ${lastDate}, so these forecasts cover ${addDays(origin, 1)} to ${addDays(origin, opts.horizonDays)} ` +
        "(each forecast needs the demand from 7 days earlier). Add data up to yesterday to forecast from tomorrow.",
    );
  }

  const modelId = await persistRun(ctx, result, engine, opts, isSynthetic);
  return { modelId, engine, status: result.evaluation.status, notice };
}

async function persistRun(
  ctx: OrgContext,
  r: MlForecastResponse,
  engine: ForecastEngine,
  opts: { horizonDays: number; serviceLevel: number },
  isSynthetic: boolean,
): Promise<string> {
  // Persisted with the system connection after authorisation so that model
  // metrics cannot be edited by organisation members (they have read access only).
  return withSystem(async (tx) => {
    const version = engine === "fallback_baseline" ? r.model_version : r.model_version;
    const [model] = await tx<{ id: string }[]>`
      insert into public.forecast_models (
        organization_id, model_version, status, engine, selected_algorithm, selection_reason, trained_at,
        training_rows, menu_items, data_start, data_end, data_fingerprint, is_synthetic_data, ml_model_ref,
        feature_spec, service_level, interval_method, interval_n, warnings, created_by, backtest, patterns,
        model_source, horizon_days)
      values (
        ${ctx.organization.id}, ${`${version}-${Date.now().toString(36)}`},
        ${r.evaluation.status === "insufficient_data" ? "insufficient_data" : "ready"}, ${engine},
        ${r.evaluation.selected_algorithm}, ${r.evaluation.selection_reason}, ${new Date(r.trained_at)},
        ${r.dataset.rows}, ${r.dataset.menu_items}, ${r.dataset.start}, ${r.dataset.end}, ${r.data_fingerprint},
        ${isSynthetic}, ${r.model_ref}, ${tx.json({ ...r.feature_spec, evaluation_message: r.evaluation.message, test_start: r.evaluation.test_start, test_end: r.evaluation.test_end, train_rows: r.evaluation.train_rows, test_rows: r.evaluation.test_rows } as never)},
        ${opts.serviceLevel}, ${r.interval?.method ?? null}, ${r.interval?.n_residuals ?? null}, ${r.warnings}, ${ctx.user.id},
        ${tx.json(r.backtest as never)}, ${tx.json(r.patterns as never)},
        ${engine === "fallback_baseline" ? "computed" : r.model_source}, ${opts.horizonDays})
      returning id`;
    for (const c of r.evaluation.candidates) {
      await tx`
        insert into public.model_evaluations (forecast_model_id, organization_id, algorithm, mae, rmse, wape, train_rows, test_rows, test_start, test_end, is_selected)
        values (${model.id}, ${ctx.organization.id}, ${c.algorithm}, ${c.mae}, ${c.rmse}, ${c.wape}, ${r.evaluation.train_rows},
                ${c.n}, ${r.evaluation.test_start}, ${r.evaluation.test_end}, ${c.algorithm === r.evaluation.selected_algorithm})`;
    }
    if (r.forecasts.length > 0) {
      const values = r.forecasts.map((f) => ({
        organizationId: ctx.organization.id,
        forecastModelId: model.id,
        menuItem: f.menu_item,
        targetDate: f.date,
        unit: f.unit,
        predictedDemand: f.predicted_demand,
        lowerBound: f.lower_bound,
        upperBound: f.upper_bound,
        recommendedPreparation: f.recommended_preparation,
        typicalPreparation: f.typical_preparation,
        expectedSurplusIfTypical: f.expected_surplus_if_typical,
        algorithm: r.evaluation.selected_algorithm,
        isSyntheticData: isSynthetic,
      }));
      await tx`insert into public.forecasts ${tx(values as never)}`;
    }
    await tx`
      select private.notify_org(${ctx.organization.id}, 'forecast_ready', 'Forecast available',
        ${`${r.forecasts.length} forecasts generated (${r.evaluation.selected_algorithm.replace(/_/g, " ")}).`},
        '/app/business/forecasts', 'forecast_model', ${model.id}::uuid, null)`;
    return model.id;
  }, ctx.user.id);
}

// ---------------------------------------------------------------------------
// Dashboard queries
// ---------------------------------------------------------------------------
export interface ForecastModelRow {
  id: string;
  modelVersion: string;
  status: string;
  engine: ForecastEngine;
  selectedAlgorithm: string;
  selectionReason: string | null;
  trainedAt: Date;
  trainingRows: number;
  menuItems: number;
  dataStart: string | null;
  dataEnd: string | null;
  dataFingerprint: string | null;
  isSyntheticData: boolean;
  featureSpec: Record<string, unknown>;
  serviceLevel: number | null;
  intervalMethod: string | null;
  intervalN: number | null;
  warnings: string[];
  backtest: { menuItem: string; date: string; actual: number; predicted: number }[];
  patterns: { menuItem: string; unit: string; daysObserved: number; weekdayMean: Record<string, number> }[];
  modelSource: string | null;
  horizonDays: number | null;
  createdAt: Date;
}

export interface EvaluationRow {
  algorithm: string;
  mae: number | null;
  rmse: number | null;
  wape: number | null;
  trainRows: number | null;
  testRows: number | null;
  testStart: string | null;
  testEnd: string | null;
  isSelected: boolean;
}

export interface ForecastRow {
  menuItem: string;
  targetDate: string;
  unit: "kg" | "portions";
  predictedDemand: number;
  lowerBound: number | null;
  upperBound: number | null;
  recommendedPreparation: number;
  typicalPreparation: number | null;
  expectedSurplusIfTypical: number | null;
  algorithm: string;
}

export async function getForecastDashboard(ctx: OrgContext) {
  return withUser(ctx.user.id, async (tx) => {
    const [latest] = await tx<ForecastModelRow[]>`
      select * from public.forecast_models where organization_id = ${ctx.organization.id}
      order by created_at desc limit 1`;
    const history = await tx<(Pick<ForecastModelRow, "id" | "modelVersion" | "status" | "engine" | "selectedAlgorithm" | "trainedAt" | "trainingRows" | "isSyntheticData" | "createdAt"> & { mae: number | null; wape: number | null })[]>`
      select m.id, m.model_version, m.status, m.engine, m.selected_algorithm, m.trained_at, m.training_rows, m.is_synthetic_data, m.created_at,
             e.mae, e.wape
      from public.forecast_models m
      left join public.model_evaluations e on e.forecast_model_id = m.id and e.is_selected
      where m.organization_id = ${ctx.organization.id}
      order by m.created_at desc limit 15`;
    if (!latest) return { latest: null, evaluations: [], forecasts: [], history, realised: [] };
    const [evaluations, forecasts, realised] = await Promise.all([
      tx<EvaluationRow[]>`
        select algorithm, mae, rmse, wape, train_rows, test_rows, test_start, test_end, is_selected
        from public.model_evaluations where forecast_model_id = ${latest.id}
        order by case algorithm when 'historical_average' then 0 when 'linear_regression' then 1 else 2 end`,
      tx<ForecastRow[]>`
        select menu_item, target_date, unit, predicted_demand, lower_bound, upper_bound, recommended_preparation,
               typical_preparation, expected_surplus_if_typical, algorithm
        from public.forecasts where forecast_model_id = ${latest.id} order by target_date, menu_item`,
      // Out-of-sample check: earlier forecasts whose target date now has a recorded actual.
      tx<{ targetDate: string; menuItem: string; unit: string; predicted: number; actual: number }[]>`
        select distinct on (f.target_date, lower(f.menu_item))
               f.target_date, f.menu_item, f.unit, f.predicted_demand as predicted,
               (case when o.unit = 'g' then o.quantity_served / 1000 else o.quantity_served end)::numeric(12,3) as actual
        from public.forecasts f
        join public.demand_observations o on o.organization_id = f.organization_id
          and o.observed_on = f.target_date and lower(o.menu_item) = lower(f.menu_item)
        where f.organization_id = ${ctx.organization.id}
        order by f.target_date, lower(f.menu_item), f.generated_at desc
        limit 500`,
    ]);
    return { latest, evaluations, forecasts, history, realised };
  });
}

/** Forecast summary for the business overview (tomorrow in the org's time zone). */
export async function forecastForDate(ctx: OrgContext, date: string) {
  return withUser(ctx.user.id, (tx) => tx<(ForecastRow & { isSyntheticData: boolean })[]>`
    select distinct on (lower(f.menu_item)) f.menu_item, f.target_date, f.unit, f.predicted_demand, f.lower_bound, f.upper_bound,
           f.recommended_preparation, f.typical_preparation, f.expected_surplus_if_typical, f.algorithm, f.is_synthetic_data
    from public.forecasts f
    where f.organization_id = ${ctx.organization.id} and f.target_date = ${date}
    order by lower(f.menu_item), f.generated_at desc`);
}
