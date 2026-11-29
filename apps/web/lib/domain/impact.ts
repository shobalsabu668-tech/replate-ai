import type { QuantityUnit } from "./constants";
import { sumByDimension, type DimensionTotals } from "./units";

/**
 * Impact Intelligence — canonical metric definitions.
 * Every dashboard, report and the AI Analyst uses these definitions; listed or
 * accepted food is NEVER counted as redistributed, and estimated figures are
 * never added to verified ones.
 */
export const METRIC_DEFINITIONS = {
  listed: {
    label: "Listed food",
    definition: "Quantity published in surplus listings (excludes drafts).",
    basis: "recorded",
  },
  accepted: {
    label: "Accepted food",
    definition: "Quantity a recipient has accepted (includes donations still awaiting pickup; excludes cancelled).",
    basis: "recorded",
  },
  collected: {
    label: "Collected food",
    definition: "Quantity the recipient has confirmed collecting (awaiting the business's handover confirmation or completed).",
    basis: "recorded",
  },
  redistributed: {
    label: "Redistributed food",
    definition:
      "Quantity from donations whose handover both organisations confirmed. Counts the lower of the two confirmed quantities, once per donation.",
    basis: "verified",
  },
  expired: {
    label: "Expired or unclaimed",
    definition: "Quantity on listings whose collection deadline passed before collection.",
    basis: "recorded",
  },
  recordedWaste: {
    label: "Recorded food waste",
    definition: "Quantity explicitly recorded as discarded in waste logs.",
    basis: "recorded",
  },
  estimatedPrevention: {
    label: "Estimated avoidable overproduction",
    definition:
      "Model-based estimate: typical preparation minus the recommended preparation for forecast days. An estimate, not a measured outcome.",
    basis: "estimated",
  },
  verifiedPrevention: {
    label: "Observed change in recorded waste",
    definition:
      "Change in average recorded waste per logged day between two equal-length periods with at least 7 logged days each. Observational — it does not prove causation.",
    basis: "observed",
  },
  diversion: {
    label: "Diverted from disposal",
    definition:
      "Share of recorded waste with a known destination that went to animal feed, compost or anaerobic digestion instead of landfill, incineration or the drain. Logs without a destination are excluded.",
    basis: "recorded",
  },
  surplusRecovery: {
    label: "Surplus kept from disposal",
    definition:
      "Verified redistribution plus recorded waste sent to animal feed, compost or anaerobic digestion, as a share of those plus recorded waste sent to landfill, incineration or the drain. Waste without a recorded destination is excluded, and estimates are never included.",
    basis: "recorded",
  },
} as const;

export type MetricKey = keyof typeof METRIC_DEFINITIONS;

export interface QuantityRecord {
  quantity: number;
  unit: QuantityUnit;
}

export function totals(records: readonly QuantityRecord[]): DimensionTotals {
  return sumByDimension(records);
}

/**
 * Donation success rate = completed ÷ (completed + cancelled). Donations still in
 * progress are excluded because their outcome is unknown. Null when no donation
 * has reached an outcome.
 */
export function donationSuccessRate(counts: { completed: number; cancelled: number }): number | null {
  const decided = counts.completed + counts.cancelled;
  return decided === 0 ? null : counts.completed / decided;
}

/** Offer acceptance rate = accepted ÷ responded-or-expired offers. */
export function offerAcceptanceRate(counts: {
  accepted: number;
  declined: number;
  expired: number;
}): number | null {
  const decided = counts.accepted + counts.declined + counts.expired;
  return decided === 0 ? null : counts.accepted / decided;
}

export interface WastePeriodInput {
  loggedOn: string;
  quantity: number;
  unit: QuantityUnit;
}

export interface WastePeriodComparison {
  eligible: boolean;
  reason: string | null;
  baseline: { start: string; end: string; loggedDays: number; perDayKg: number; perDayPortions: number };
  comparison: { start: string; end: string; loggedDays: number; perDayKg: number; perDayPortions: number };
  changeKgPct: number | null;
  changePortionsPct: number | null;
}

export const MIN_LOGGED_DAYS_FOR_COMPARISON = 7;

function summarisePeriod(logs: readonly WastePeriodInput[], start: string, end: string) {
  const inRange = logs.filter((l) => l.loggedOn >= start && l.loggedOn <= end);
  const loggedDays = new Set(inRange.map((l) => l.loggedOn)).size;
  const t = sumByDimension(inRange);
  return {
    start,
    end,
    loggedDays,
    perDayKg: loggedDays ? t.kg / loggedDays : 0,
    perDayPortions: loggedDays ? t.portions / loggedDays : 0,
  };
}

/**
 * Compare recorded waste between a baseline period and a comparison period of
 * the same length. Only reported when both periods have enough logged days.
 */
export function compareWastePeriods(
  logs: readonly WastePeriodInput[],
  baseline: { start: string; end: string },
  comparison: { start: string; end: string },
): WastePeriodComparison {
  const b = summarisePeriod(logs, baseline.start, baseline.end);
  const c = summarisePeriod(logs, comparison.start, comparison.end);
  const enough = b.loggedDays >= MIN_LOGGED_DAYS_FOR_COMPARISON && c.loggedDays >= MIN_LOGGED_DAYS_FOR_COMPARISON;
  const pct = (before: number, after: number) => (before > 0 ? (after - before) / before : null);
  return {
    eligible: enough,
    reason: enough
      ? null
      : `Needs at least ${MIN_LOGGED_DAYS_FOR_COMPARISON} logged days in each period (baseline ${b.loggedDays}, comparison ${c.loggedDays}).`,
    baseline: b,
    comparison: c,
    changeKgPct: enough ? pct(b.perDayKg, c.perDayKg) : null,
    changePortionsPct: enough ? pct(b.perDayPortions, c.perDayPortions) : null,
  };
}
