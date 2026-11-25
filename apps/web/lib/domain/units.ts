import type { QuantityUnit } from "./constants";

/**
 * Quantity handling.
 *
 * Mass units (kg, g) convert with the exact factor 1 kg = 1000 g.
 * Portions are a separate dimension and are NEVER converted to or from mass —
 * the platform has no defined portion weight, so all totals are reported
 * separately for mass (kg) and portions.
 */
export type QuantityDimension = "mass" | "portions";

export function dimensionOf(unit: QuantityUnit): QuantityDimension {
  return unit === "portions" ? "portions" : "mass";
}

/** Convert a mass quantity to kilograms. Returns null for portions. */
export function toKg(quantity: number, unit: QuantityUnit): number | null {
  if (unit === "kg") return quantity;
  if (unit === "g") return quantity / 1000;
  return null;
}

/** Express a quantity in its dimension's reporting unit (kg for mass, portions for portions). */
export function toReportingUnit(quantity: number, unit: QuantityUnit): { value: number; dimension: QuantityDimension } {
  const dimension = dimensionOf(unit);
  return { value: dimension === "mass" ? (toKg(quantity, unit) as number) : quantity, dimension };
}

export function sameDimension(a: QuantityUnit, b: QuantityUnit): boolean {
  return dimensionOf(a) === dimensionOf(b);
}

/** Convert between units of the same dimension. Throws for mass ↔ portions. */
export function convertQuantity(quantity: number, from: QuantityUnit, to: QuantityUnit): number {
  if (from === to) return quantity;
  if (!sameDimension(from, to)) {
    throw new Error(`Cannot convert ${from} to ${to}: mass and portions are not interchangeable.`);
  }
  const kg = toKg(quantity, from) as number;
  return to === "kg" ? kg : kg * 1000;
}

export interface DimensionTotals {
  kg: number;
  portions: number;
}

export function emptyTotals(): DimensionTotals {
  return { kg: 0, portions: 0 };
}

/** Sum quantities into separate kg and portion totals. */
export function sumByDimension(items: Iterable<{ quantity: number; unit: QuantityUnit }>): DimensionTotals {
  const totals = emptyTotals();
  for (const item of items) {
    const { value, dimension } = toReportingUnit(item.quantity, item.unit);
    if (dimension === "mass") totals.kg += value;
    else totals.portions += value;
  }
  totals.kg = round(totals.kg, 3);
  totals.portions = round(totals.portions, 3);
  return totals;
}

export function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const compactFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 1, notation: "compact" });

export function formatNumber(value: number, options?: { compact?: boolean }): string {
  if (!Number.isFinite(value)) return "—";
  return options?.compact && Math.abs(value) >= 10_000 ? compactFormat.format(value) : numberFormat.format(value);
}

export function formatQuantity(quantity: number | null | undefined, unit: QuantityUnit | string): string {
  if (quantity === null || quantity === undefined || !Number.isFinite(quantity)) return "—";
  if (unit === "portions") return `${numberFormat.format(quantity)} ${quantity === 1 ? "portion" : "portions"}`;
  return `${numberFormat.format(quantity)} ${unit}`;
}

/** "12.5 kg · 40 portions" style summary for dimension totals; omits empty dimensions. */
export function formatTotals(totals: DimensionTotals, emptyLabel = "0 kg"): string {
  const parts: string[] = [];
  if (totals.kg > 0) parts.push(formatQuantity(totals.kg, "kg"));
  if (totals.portions > 0) parts.push(formatQuantity(totals.portions, "portions"));
  return parts.length ? parts.join(" · ") : emptyLabel;
}
