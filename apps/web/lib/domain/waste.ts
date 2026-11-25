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

/** Discarded share of prepared food, when prepared is known. */
export function wasteRate(q: WasteQuantities): number | null {
  if (q.quantityPrepared === null || q.quantityPrepared <= 0) return null;
  return q.quantityDiscarded / q.quantityPrepared;
}
