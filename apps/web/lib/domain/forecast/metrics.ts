/**
 * Forecast evaluation metrics. These mirror services/ml-api/app/services/metrics.py.
 *
 *   MAE  = mean |y − ŷ|
 *   RMSE = sqrt(mean (y − ŷ)²)
 *   WAPE = Σ|y − ŷ| / Σ|y|   — undefined (null) when total actual demand is 0,
 *                              which is why it is never reported for all-zero periods.
 */
export interface ForecastMetrics {
  n: number;
  mae: number | null;
  rmse: number | null;
  wape: number | null;
}

export function evaluateForecast(actual: readonly number[], predicted: readonly number[]): ForecastMetrics {
  if (actual.length !== predicted.length) throw new Error("actual and predicted must have the same length");
  const n = actual.length;
  if (n === 0) return { n: 0, mae: null, rmse: null, wape: null };
  let absSum = 0;
  let sqSum = 0;
  let actualAbsSum = 0;
  for (let i = 0; i < n; i += 1) {
    const e = actual[i] - predicted[i];
    absSum += Math.abs(e);
    sqSum += e * e;
    actualAbsSum += Math.abs(actual[i]);
  }
  return {
    n,
    mae: absSum / n,
    rmse: Math.sqrt(sqSum / n),
    wape: actualAbsSum > 0 ? absSum / actualAbsSum : null,
  };
}

/** Empirical quantile (linear interpolation, like numpy's default). */
export function quantile(values: readonly number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function formatPercent(fraction: number | null | undefined, digits = 1): string {
  if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) return "—";
  return `${(fraction * 100).toFixed(digits)}%`;
}
