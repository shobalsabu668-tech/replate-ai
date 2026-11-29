import "server-only";
import { getEnv } from "@/lib/env";

/**
 * Client for the Python Predict AI service (services/ml-api).
 * Authenticated with a shared secret header; never called from the browser.
 */
export interface MlCandidate {
  algorithm: "historical_average" | "linear_regression" | "random_forest";
  mae: number | null;
  rmse: number | null;
  wape: number | null;
  n: number;
}

export interface MlForecastResponse {
  model_version: string;
  model_ref: string;
  model_source: "trained" | "loaded_from_cache";
  data_fingerprint: string;
  trained_at: string;
  engine: "ml_service";
  is_synthetic: boolean;
  dataset: { rows: number; menu_items: number; start: string; end: string; excluded_items: string[] };
  evaluation: {
    status: "evaluated" | "baseline_only" | "insufficient_data";
    message: string;
    train_rows: number;
    test_rows: number;
    train_start: string | null;
    train_end: string | null;
    test_start: string | null;
    test_end: string | null;
    candidates: MlCandidate[];
    selected_algorithm: MlCandidate["algorithm"];
    selection_reason: string;
  };
  interval: {
    method: string;
    lower_quantile: number;
    upper_quantile: number;
    n_residuals: number;
    service_level: number;
    buffer_by_item: Record<string, number>;
  } | null;
  forecasts: {
    menu_item: string;
    date: string;
    unit: "kg" | "portions";
    predicted_demand: number;
    lower_bound: number | null;
    upper_bound: number | null;
    recommended_preparation: number;
    typical_preparation: number | null;
    expected_surplus_if_typical: number | null;
  }[];
  backtest: { menu_item: string; date: string; actual: number; predicted: number }[];
  patterns: { menu_item: string; unit: string; days_observed: number; weekday_mean: Record<string, number> }[];
  feature_spec: Record<string, unknown>;
  warnings: string[];
}

export class MlServiceError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = "MlServiceError";
  }
}

export function mlConfigured(): boolean {
  return Boolean(getEnv().ML_API_URL);
}

/**
 * Health checks use a short timeout. They also act as a warm-up: on hosts that
 * sleep when idle (Render's free plan) the request wakes the service even if
 * it times out here, so it is usually ready by the time a forecast is run.
 */
const HEALTH_TIMEOUT_MS = 3000;

async function call<T>(pathname: string, init: RequestInit = {}, timeoutMs?: number): Promise<T> {
  const env = getEnv();
  if (!env.ML_API_URL) throw new MlServiceError("ML service is not configured (ML_API_URL).");
  const url = new URL(pathname, env.ML_API_URL.endsWith("/") ? env.ML_API_URL : `${env.ML_API_URL}/`);
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...(env.ML_API_KEY ? { "x-api-key": env.ML_API_KEY } : {}),
        ...init.headers,
      },
      signal: AbortSignal.timeout(timeoutMs ?? env.ML_API_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    const reason = error instanceof Error && error.name === "TimeoutError" ? "timed out" : "is unreachable";
    throw new MlServiceError(`The forecasting service ${reason}.`);
  }
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* ignore */
    }
    throw new MlServiceError(`The forecasting service rejected the request: ${detail}`, response.status);
  }
  return (await response.json()) as T;
}

export async function mlHealth(): Promise<{ ok: boolean; detail?: Record<string, unknown> }> {
  if (!mlConfigured()) return { ok: false };
  try {
    const detail = await call<Record<string, unknown>>("health", { method: "GET" }, HEALTH_TIMEOUT_MS);
    return { ok: detail.status === "ok", detail };
  } catch {
    return { ok: false };
  }
}

export async function mlRunForecast(body: Record<string, unknown>): Promise<MlForecastResponse> {
  return call<MlForecastResponse>("v1/forecasts/run", { method: "POST", body: JSON.stringify(body) });
}
