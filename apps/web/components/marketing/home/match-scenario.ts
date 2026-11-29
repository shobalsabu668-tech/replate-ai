import { evaluateMatch, rankRecipients } from "@/lib/domain/matching/engine";
import type { MatchListing, MatchRecipient, MatchResult } from "@/lib/domain/matching/types";

/**
 * The illustrative scenario shown on the home page, scored by the product's own
 * Match AI engine (lib/domain/matching/engine.ts), not by a copy of it. The
 * listing and the six recipients are invented for illustration and say so
 * wherever they appear. The reference time is fixed so the result is
 * deterministic and identical on the server and in the browser.
 */
export const SCENARIO_NOW = new Date("2026-11-25T18:30:00Z");

const KM_PER_DEGREE = 111.195; // haversine sphere used by the engine
const BASE = { lat: 0, lon: 0 };

function at(distanceKm: number, bearingDeg: number) {
  const b = (bearingDeg * Math.PI) / 180;
  return {
    approxLatitude: BASE.lat + (distanceKm * Math.cos(b)) / KM_PER_DEGREE,
    approxLongitude: BASE.lon + (distanceKm * Math.sin(b)) / KM_PER_DEGREE,
  };
}

export const SCENARIO_LISTING: MatchListing = {
  id: "illustrative-listing",
  title: "Vegetable biryani",
  category: "prepared_meals",
  quantity: 24,
  unit: "portions",
  status: "available",
  availableFrom: SCENARIO_NOW,
  collectionDeadline: new Date(SCENARIO_NOW.getTime() + 150 * 60_000),
  storageRequirement: "refrigerated",
  dietaryTags: ["vegetarian"],
  allergens: ["milk"],
  allergensConfirmed: true,
  pickupLatitude: BASE.lat,
  pickupLongitude: BASE.lon,
};

function recipient(partial: Partial<MatchRecipient> & Pick<MatchRecipient, "id" | "name">): MatchRecipient {
  return {
    timezone: "UTC",
    verified: true,
    approxLatitude: null,
    approxLongitude: null,
    capacityKgPerDay: 0,
    capacityPortionsPerDay: 100,
    committedKgToday: 0,
    committedPortionsToday: 0,
    acceptedCategories: ["prepared_meals"],
    preferredCategories: [],
    requiredDietaryTags: [],
    excludedAllergens: [],
    hasRefrigeration: true,
    hasFreezer: false,
    hasHotHolding: false,
    hasRefrigeratedTransport: true,
    maxPickupRadiusKm: 10,
    pickupDays: [0, 1, 2, 3, 4, 5, 6],
    pickupStart: "09:00",
    pickupEnd: "22:00",
    ...partial,
  };
}

/** Order matters: it fixes each recipient's place in the 3D map. */
export const SCENARIO_RECIPIENTS: MatchRecipient[] = [
  recipient({
    id: "community-kitchen",
    name: "Community kitchen",
    ...at(4, 60),
    capacityPortionsPerDay: 120,
    committedPortionsToday: 30,
    preferredCategories: ["prepared_meals"],
  }),
  recipient({
    id: "food-bank",
    name: "Food bank",
    ...at(7, 200),
    capacityPortionsPerDay: 200,
    acceptedCategories: ["packaged_food", "prepared_meals", "bakery"],
    preferredCategories: ["packaged_food"],
    maxPickupRadiusKm: 12,
    pickupStart: "08:00",
    pickupEnd: "20:00",
  }),
  recipient({
    id: "night-shelter",
    name: "Night shelter",
    ...at(2.4, 290),
    capacityPortionsPerDay: 40,
    committedPortionsToday: 20,
    hasRefrigeratedTransport: false,
    maxPickupRadiusKm: 6,
    pickupStart: "19:30",
    pickupEnd: "23:00",
  }),
  recipient({ id: "pantry", name: "Neighbourhood pantry", ...at(1.2, 120), hasRefrigeration: false }),
  recipient({ id: "day-centre", name: "Day centre", ...at(3.1, 250), pickupStart: "08:00", pickupEnd: "16:00" }),
  recipient({
    id: "meal-programme",
    name: "Youth meal programme",
    ...at(5, 20),
    capacityPortionsPerDay: 60,
    committedPortionsToday: 60,
  }),
];

export type ScenarioResult = MatchResult & { recipient: MatchRecipient; rank: number | null };

/** Ranked exactly as the app ranks recipients for a listing. */
export const SCENARIO_RANKED: ScenarioResult[] = rankRecipients(SCENARIO_LISTING, SCENARIO_RECIPIENTS, {
  now: SCENARIO_NOW,
});

/** Results in SCENARIO_RECIPIENTS order (index i ↔ map slot i). */
export const SCENARIO_BY_SLOT: ScenarioResult[] = SCENARIO_RECIPIENTS.map(
  (r) => SCENARIO_RANKED.find((x) => x.recipientId === r.id) as ScenarioResult,
);

/** Re-score one recipient with visitor-adjusted capabilities (the interactive explainer). */
export function evaluateScenario(recipientOverride: MatchRecipient): MatchResult {
  return evaluateMatch(SCENARIO_LISTING, recipientOverride, { now: SCENARIO_NOW });
}

export function scoreLabel(score: number | null): string {
  return score === null ? "—" : String(Math.round(score * 100));
}
