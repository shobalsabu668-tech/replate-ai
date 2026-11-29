import type { MatchWeights } from "@/lib/domain/matching/types";

/**
 * Plain-language names for Match AI's five score parts, for the public site.
 * The app's own labels and formulas are in lib/domain/matching/weights.ts;
 * these say the same thing in everyday words.
 */
export const SCORE_PARTS: Record<keyof MatchWeights, { name: string; explain: string }> = {
  capacity: {
    name: "Room",
    explain: "How much of the food the group can take with the room it has left today.",
  },
  urgency: {
    name: "Timing",
    explain: "How soon the group can collect within its pickup hours, compared with the time left before the deadline.",
  },
  distance: {
    name: "Distance",
    explain: "How close the group is, compared with the furthest it will travel to collect (approximate, to about 1 km).",
  },
  category: {
    name: "Food type",
    explain: "Full marks when the group prefers this kind of food (or has no preference), 60% when it accepts it but doesn't prefer it.",
  },
  handling: {
    name: "Transport",
    explain: "Full marks unless the food must stay chilled or frozen and the group has no cold transport; then 60%.",
  },
};

/**
 * Rounds parts to whole numbers that still add up to `total` (largest remainder),
 * so the points shown beside each bar add up to the score above them.
 */
export function roundParts(values: number[], total: number): number[] {
  const parts = values.map((v) => Math.floor(v));
  let left = total - parts.reduce((sum, v) => sum + v, 0);
  const byRemainder = values.map((v, i) => ({ i, rest: v - Math.floor(v) })).sort((a, b) => b.rest - a.rest);
  for (const { i } of byRemainder) {
    if (left <= 0) break;
    parts[i] += 1;
    left -= 1;
  }
  return parts;
}
