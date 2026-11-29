import { SCENARIO_BY_SLOT } from "../home/match-scenario";

/**
 * Where things live in the world, per screen shape. Portrait screens are
 * art-directed rather than shrunk: the forecast becomes two stacked weeks and
 * the recipient map stretches along the depth axis, which a high camera turns
 * into screen height.
 */
export interface RecipientSlot {
  x: number;
  z: number;
  name: string;
  eligible: boolean;
  score: number | null;
  reason: string | null;
  /** The top-ranked eligible recipient receives the food. */
  top: boolean;
}

export interface StageLayout {
  portrait: boolean;
  /** Direction of the gap in the business plate's rim (radians, from +X toward +Z). */
  gapAngle: number;
  /** Gap direction on the recipient plate: points to the top of the screen in the final shot. */
  recipientGapAngle: number;
  chart: { rows: number; perRow: number; spacing: number; rowBaseY: number[]; columnRadius: number; heightScale: number };
  recipients: RecipientSlot[];
  /** Position of the top match (where the food is re-plated). */
  recipientPlate: { x: number; z: number };
}

const LANDSCAPE_SLOTS: [number, number][] = [
  [2.2, -1.5],
  [-1.15, -3.4],
  [-1.75, 1.05],
  [0.45, -2.05],
  [-1.95, -0.75],
  [2.2, 1.3],
];

const PORTRAIT_SLOTS: [number, number][] = [
  [1.15, -2.25],
  [-1.15, -3.0],
  [-1.4, 0.95],
  [0.0, -3.7],
  [-1.55, -1.25],
  [1.45, 1.1],
];

export function computeLayout(portrait: boolean): StageLayout {
  const slots = portrait ? PORTRAIT_SLOTS : LANDSCAPE_SLOTS;
  const topIndex = SCENARIO_BY_SLOT.findIndex((r) => r.rank === 1);
  const recipients: RecipientSlot[] = SCENARIO_BY_SLOT.map((r, i) => ({
    x: slots[i][0],
    z: slots[i][1],
    name: r.recipient.name,
    eligible: r.eligible,
    score: r.score,
    reason: r.ineligibilityReasons[0] ?? null,
    top: i === topIndex,
  }));
  const top = recipients[topIndex];
  return {
    portrait,
    gapAngle: (8 * Math.PI) / 180,
    recipientGapAngle: -Math.PI / 2,
    // Raised well above the (empty) plate so the chart floats as its own object.
    chart: portrait
      ? { rows: 2, perRow: 7, spacing: 0.2, rowBaseY: [2.05, 0.95], columnRadius: 0.062, heightScale: 0.9 }
      : { rows: 1, perRow: 14, spacing: 0.158, rowBaseY: [1.35], columnRadius: 0.06, heightScale: 1 },
    recipients,
    recipientPlate: { x: top.x, z: top.z },
  };
}
