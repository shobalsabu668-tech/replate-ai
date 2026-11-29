import { disposalGroup } from "./constants";

/**
 * Waste-log quantity rules. All quantities on one log share a unit, so they
 * are directly comparable: served + discarded must not exceed prepared.
 */
export interface WasteQuantities {
  quantityPrepared: number | null;
  quantityServed: number | null;
  quantityDiscarded: number;
}

export function validateWasteQuantities(q: WasteQuantities): { field: keyof WasteQuantities; message: string } | null {
  if (!(q.quantityDiscarded > 0)) return { field: "quantityDiscarded", message: "Discarded quantity must be greater than 0." };
  if (q.quantityServed !== null && q.quantityPrepared === null) {
    return { field: "quantityPrepared", message: "Enter the prepared quantity when recording a served quantity." };
  }
  if (q.quantityPrepared !== null) {
    if (q.quantityPrepared < 0) return { field: "quantityPrepared", message: "Prepared quantity cannot be negative." };
    const served = q.quantityServed ?? 0;
    if (served < 0) return { field: "quantityServed", message: "Served quantity cannot be negative." };
    if (served + q.quantityDiscarded > q.quantityPrepared + 1e-9) {
      return {
        field: "quantityDiscarded",
        message: "Served plus discarded cannot exceed the prepared quantity.",
      };
    }
  }
  return null;
}

export interface RouteTotals {
  route: string;
  kg: number;
  portions: number;
  logs: number;
}

export interface GroupTotals {
  kg: number;
  portions: number;
  logs: number;
}

export interface DiversionSummary {
  diverted: GroupTotals;
  disposed: GroupTotals;
  unknown: GroupTotals;
  /** diverted ÷ (diverted + disposed) in kg; null when no kg waste has a known destination. */
  rateKg: number | null;
  /** The same for portions (mass and portions are never mixed). */
  ratePortions: number | null;
  /** Share of logs that have a recorded destination; null when there are no logs. */
  coverage: number | null;
}

/**
 * Splits recorded waste by destination into diverted (animal feed, compost,
 * anaerobic digestion), disposed (incineration, landfill, drain) and not
 * recorded. Rates are computed only over waste with a known destination.
 */
export function summarizeDiversion(rows: readonly RouteTotals[]): DiversionSummary {
  const empty = (): GroupTotals => ({ kg: 0, portions: 0, logs: 0 });
  const out = { diverted: empty(), disposed: empty(), unknown: empty() };
  for (const r of rows) {
    const g = out[disposalGroup(r.route)];
    g.kg += Number(r.kg) || 0;
    g.portions += Number(r.portions) || 0;
    g.logs += Number(r.logs) || 0;
  }
  const rate = (a: number, b: number) => (a + b > 0 ? a / (a + b) : null);
  const logs = out.diverted.logs + out.disposed.logs + out.unknown.logs;
  return {
    ...out,
    rateKg: rate(out.diverted.kg, out.disposed.kg),
    ratePortions: rate(out.diverted.portions, out.disposed.portions),
    coverage: logs > 0 ? (out.diverted.logs + out.disposed.logs) / logs : null,
  };
}

/**
 * Share of surplus that kept some value: verified redistribution plus waste
 * diverted from disposal, over those plus waste that was disposed of. Waste with
 * no recorded destination is left out. Null when there is nothing to compare.
 */
export function surplusRecoveryShare(redistributed: number, diverted: number, disposed: number): number | null {
  const total = redistributed + diverted + disposed;
  return total > 0 ? (redistributed + diverted) / total : null;
}

/** Discarded share of prepared food, when prepared is known. */
export function wasteRate(q: WasteQuantities): number | null {
  if (q.quantityPrepared === null || q.quantityPrepared <= 0) return null;
  return q.quantityDiscarded / q.quantityPrepared;
}
