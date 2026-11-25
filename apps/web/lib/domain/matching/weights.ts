import type { MatchWeights } from "./types";

/**
 * Central default weights (also stored in platform_settings.match_weights,
 * which administrators can adjust). S = 0.30C + 0.25U + 0.20D + 0.15T + 0.10H.
 */
export const DEFAULT_MATCH_WEIGHTS: MatchWeights = Object.freeze({
  capacity: 0.3,
  urgency: 0.25,
  distance: 0.2,
  category: 0.15,
  handling: 0.1,
});

export const WEIGHT_KEYS = ["capacity", "urgency", "distance", "category", "handling"] as const;

export const WEIGHT_LABELS: Record<keyof MatchWeights, { symbol: string; label: string; description: string }> = {
  capacity: {
    symbol: "C",
    label: "Capacity suitability",
    description: "Share of the listing the recipient can absorb within today's remaining receiving capacity.",
  },
  urgency: {
    symbol: "U",
    label: "Urgency suitability",
    description: "How early the recipient can collect within their pickup hours, relative to the time left before the deadline.",
  },
  distance: {
    symbol: "D",
    label: "Distance suitability",
    description: "1 − distance ÷ the recipient's maximum pickup radius (approximate, ±1 km).",
  },
  category: {
    symbol: "T",
    label: "Category compatibility",
    description: "1.0 when the category is preferred (or no preference is set), 0.6 when accepted but not preferred.",
  },
  handling: {
    symbol: "H",
    label: "Handling compatibility",
    description: "1.0 for ambient food or when cold-chain transport is available for chilled/frozen food, otherwise 0.6.",
  },
};

export function validateWeights(weights: MatchWeights): string | null {
  for (const key of WEIGHT_KEYS) {
    const v = weights[key];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1) {
      return `Weight "${key}" must be a number between 0 and 1.`;
    }
  }
  const sum = WEIGHT_KEYS.reduce((acc, k) => acc + weights[k], 0);
  if (Math.abs(sum - 1) > 0.001) return `Weights must sum to 1 (currently ${sum.toFixed(3)}).`;
  return null;
}

/** Parse stored weights, falling back to defaults when invalid. */
export function parseWeights(value: unknown): MatchWeights {
  if (value && typeof value === "object") {
    const candidate = value as Record<string, unknown>;
    const parsed = Object.fromEntries(WEIGHT_KEYS.map((k) => [k, Number(candidate[k])])) as unknown as MatchWeights;
    if (validateWeights(parsed) === null) return parsed;
  }
  return { ...DEFAULT_MATCH_WEIGHTS };
}
