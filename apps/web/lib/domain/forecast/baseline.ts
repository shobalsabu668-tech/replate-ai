import { addDays, isoWeekday } from "../time";
import { evaluateForecast, type ForecastMetrics } from "./metrics";

/**
 * Transparent fallback forecaster, used ONLY when the Python ML service is
 * unreachable. Mirrors the "historical_average" baseline in the ML service:
 *
 *   prediction(item, date) = mean demand of the same item on the same weekday
 *                            over the previous 4 weeks (lags 7, 14, 21, 28 days),
 *                            falling back to the item's mean over all days at
 *                            least 7 days earlier.
 *
 * No model is trained; results are labelled "fallback baseline" in the UI.
 */
export interface SeriesPoint {
  date: string; // YYYY-MM-DD
  served: number;
  prepared: number;
}

export interface BaselineForecast {
  item: string;
  date: string;
  predicted: number;
  typicalPreparation: number | null;
}

function indexByDate(points: readonly SeriesPoint[]): Map<string, SeriesPoint> {
  return new Map(points.map((p) => [p.date, p]));
}

export function baselinePrediction(points: readonly SeriesPoint[], target: string): number | null {
  const byDate = indexByDate(points);
  const sameWeekday = [7, 14, 21, 28]
    .map((lag) => byDate.get(addDays(target, -lag)))
    .filter((p): p is SeriesPoint => p !== undefined);
  if (sameWeekday.length > 0) return sameWeekday.reduce((a, p) => a + p.served, 0) / sameWeekday.length;
  const cutoff = addDays(target, -7);
  const earlier = points.filter((p) => p.date <= cutoff);
  if (earlier.length === 0) return null;
  return earlier.reduce((a, p) => a + p.served, 0) / earlier.length;
}

export function typicalPreparation(points: readonly SeriesPoint[], target: string): number | null {
  const byDate = indexByDate(points);
  const same = [7, 14, 21, 28]
    .map((lag) => byDate.get(addDays(target, -lag)))
    .filter((p): p is SeriesPoint => p !== undefined);
  if (same.length === 0) return null;
  return same.reduce((a, p) => a + p.prepared, 0) / same.length;
}

/** Hold out the last `testDays` dates and evaluate the baseline on them. */
export function evaluateBaseline(
  seriesByItem: ReadonlyMap<string, readonly SeriesPoint[]>,
  testDays = 14,
): (ForecastMetrics & { testStart: string | null; testEnd: string | null }) {
  const allDates = [...new Set([...seriesByItem.values()].flatMap((s) => s.map((p) => p.date)))].sort();
  if (allDates.length < testDays + 7) return { n: 0, mae: null, rmse: null, wape: null, testStart: null, testEnd: null };
  const testDates = new Set(allDates.slice(-testDays));
  const actual: number[] = [];
  const predicted: number[] = [];
  for (const series of seriesByItem.values()) {
    for (const point of series) {
      if (!testDates.has(point.date)) continue;
      // Only history strictly before the test window start is not required here:
      // every lag used is ≥ 7 days, so no same-day leakage is possible.
      const pred = baselinePrediction(series.filter((p) => p.date < point.date), point.date);
      if (pred === null) continue;
      actual.push(point.served);
      predicted.push(pred);
    }
  }
  const sortedTest = [...testDates].sort();
  return { ...evaluateForecast(actual, predicted), testStart: sortedTest[0], testEnd: sortedTest[sortedTest.length - 1] };
}

export function forecastBaseline(
  seriesByItem: ReadonlyMap<string, readonly SeriesPoint[]>,
  targetDates: readonly string[],
): BaselineForecast[] {
  const out: BaselineForecast[] = [];
  for (const [item, series] of seriesByItem) {
    for (const date of targetDates) {
      const predicted = baselinePrediction(series, date);
      if (predicted === null) continue;
      out.push({ item, date, predicted, typicalPreparation: typicalPreparation(series, date) });
    }
  }
  return out;
}

export { isoWeekday };
