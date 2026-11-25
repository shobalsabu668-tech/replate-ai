import { describe, expect, it } from "vitest";
import {
  clamp01,
  evaluateMatch,
  haversineKm,
  rankRecipients,
  weightedScore,
} from "@/lib/domain/matching/engine";
import type { MatchListing, MatchRecipient } from "@/lib/domain/matching/types";
import { DEFAULT_MATCH_WEIGHTS, parseWeights, validateWeights } from "@/lib/domain/matching/weights";

// Monday 25 Nov 2026 is a Wednesday; we pin "now" to 10:00 UTC on Wed 25 Nov 2026.
const NOW = new Date("2026-11-25T10:00:00Z");
const hours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

function listing(overrides: Partial<MatchListing> = {}): MatchListing {
  return {
    id: "listing-1",
    category: "prepared_meals",
    quantity: 20,
    unit: "kg",
    status: "available",
    availableFrom: NOW,
    collectionDeadline: hours(6),
    storageRequirement: "ambient",
    dietaryTags: ["vegetarian"],
    allergens: ["milk"],
    allergensConfirmed: true,
    pickupLatitude: 51.5074,
    pickupLongitude: -0.1278,
    ...overrides,
  };
}

function recipient(overrides: Partial<MatchRecipient> = {}): MatchRecipient {
  return {
    id: "r-1",
    name: "Riverside Community Kitchen",
    timezone: "UTC",
    verified: true,
    approxLatitude: 51.52,
    approxLongitude: -0.13,
    capacityKgPerDay: 50,
    capacityPortionsPerDay: 200,
    committedKgToday: 0,
    committedPortionsToday: 0,
    acceptedCategories: ["prepared_meals", "bakery"],
    preferredCategories: [],
    requiredDietaryTags: [],
    excludedAllergens: [],
    hasRefrigeration: true,
    hasFreezer: false,
    hasHotHolding: false,
    hasRefrigeratedTransport: false,
    maxPickupRadiusKm: 15,
    pickupDays: [0, 1, 2, 3, 4, 5, 6],
    pickupStart: "08:00",
    pickupEnd: "20:00",
    ...overrides,
  };
}

describe("haversineKm", () => {
  it("is zero for identical points and symmetric", () => {
    expect(haversineKm(51.5, -0.1, 51.5, -0.1)).toBe(0);
    expect(haversineKm(51.5, -0.1, 48.85, 2.35)).toBeCloseTo(haversineKm(48.85, 2.35, 51.5, -0.1), 9);
  });
  it("matches the known London–Paris great-circle distance (~344 km)", () => {
    expect(haversineKm(51.5074, -0.1278, 48.8566, 2.3522)).toBeGreaterThan(340);
    expect(haversineKm(51.5074, -0.1278, 48.8566, 2.3522)).toBeLessThan(346);
  });
});

describe("weights", () => {
  it("defaults implement S = 0.30C + 0.25U + 0.20D + 0.15T + 0.10H", () => {
    expect(DEFAULT_MATCH_WEIGHTS).toEqual({ capacity: 0.3, urgency: 0.25, distance: 0.2, category: 0.15, handling: 0.1 });
    expect(validateWeights(DEFAULT_MATCH_WEIGHTS)).toBeNull();
  });
  it("rejects weights that do not sum to 1 or are out of range", () => {
    expect(validateWeights({ ...DEFAULT_MATCH_WEIGHTS, capacity: 0.5 })).toMatch(/sum to 1/);
    expect(validateWeights({ ...DEFAULT_MATCH_WEIGHTS, capacity: -0.1, urgency: 0.65 })).toMatch(/between 0 and 1/);
  });
  it("falls back to defaults for malformed stored settings", () => {
    expect(parseWeights({ capacity: "x" })).toEqual(DEFAULT_MATCH_WEIGHTS);
    expect(parseWeights(null)).toEqual(DEFAULT_MATCH_WEIGHTS);
  });
});

describe("score normalisation", () => {
  it("clamps components to [0, 1]", () => {
    expect(clamp01(-2)).toBe(0);
    expect(clamp01(7)).toBe(1);
    expect(clamp01(Number.NaN)).toBe(0);
  });
  it("produces 1.0 for perfect components and 0 for all-zero components", () => {
    const perfect = weightedScore({ capacity: 1, urgency: 1, distance: 1, category: 1, handling: 1 }, DEFAULT_MATCH_WEIGHTS);
    expect(perfect.score).toBe(1);
    const zero = weightedScore({ capacity: 0, urgency: 0, distance: 0, category: 0, handling: 0 }, DEFAULT_MATCH_WEIGHTS);
    expect(zero.score).toBe(0);
  });
  it("re-normalises weights when distance is unavailable instead of guessing it", () => {
    const { score, applied } = weightedScore(
      { capacity: 1, urgency: 1, distance: null, category: 1, handling: 1 },
      DEFAULT_MATCH_WEIGHTS,
    );
    expect(score).toBe(1);
    expect(applied.distance).toBe(0);
    expect(applied.capacity).toBeCloseTo(0.3 / 0.8, 10);
    const sum = Object.values(applied).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });
  it("applies the documented weighted formula", () => {
    const { score } = weightedScore({ capacity: 0.5, urgency: 1, distance: 0.25, category: 0.6, handling: 1 }, DEFAULT_MATCH_WEIGHTS);
    expect(score).toBeCloseTo(0.3 * 0.5 + 0.25 * 1 + 0.2 * 0.25 + 0.15 * 0.6 + 0.1 * 1, 4);
  });
});

describe("hard eligibility", () => {
  it("accepts a compatible, verified recipient", () => {
    const r = evaluateMatch(listing(), recipient(), { now: NOW });
    expect(r.eligible).toBe(true);
    expect(r.score).toBeGreaterThan(0);
    expect(r.explanation.length).toBeGreaterThan(0);
  });

  const cases: Array<[string, Partial<MatchListing>, Partial<MatchRecipient>, RegExp]> = [
    ["unverified recipient", {}, { verified: false }, /not verified/],
    ["category not accepted", { category: "dairy" }, {}, /does not accept dairy/i],
    ["missing mandatory dietary tag", {}, { requiredDietaryTags: ["halal"] }, /requires halal/i],
    ["excluded allergen present", {}, { excludedAllergens: ["milk"] }, /excluded allergens: milk/i],
    ["unconfirmed allergens", { allergensConfirmed: false }, {}, /allergen information/i],
    ["refrigeration needed", { storageRequirement: "refrigerated" }, { hasRefrigeration: false }, /refrigerated storage/],
    ["freezer needed", { storageRequirement: "frozen" }, {}, /freezer/],
    ["hot holding needed", { storageRequirement: "hot_holding" }, {}, /hot-holding/],
    ["no capacity in dimension", { unit: "portions", quantity: 30 }, { capacityPortionsPerDay: 0 }, /portion-counted/],
    ["capacity fully committed", {}, { committedKgToday: 50 }, /fully committed/],
    ["expired listing", { collectionDeadline: hours(-1), availableFrom: hours(-5) }, {}, /deadline has passed/],
    ["listing not open", { status: "accepted" }, {}, /no longer open/],
    ["outside pickup radius", {}, { approxLatitude: 52.2, approxLongitude: 0.12 }, /pickup radius/],
    ["pickup hours miss the deadline", { collectionDeadline: hours(2) }, { pickupStart: "14:00", pickupEnd: "18:00" }, /pickup hours/],
  ];
  it.each(cases)("rejects: %s", (_name, l, r, reason) => {
    const result = evaluateMatch(listing(l), recipient(r), { now: NOW });
    expect(result.eligible).toBe(false);
    expect(result.score).toBeNull();
    expect(result.ineligibilityReasons.join("; ")).toMatch(reason);
  });

  it("never scores an ineligible recipient even if every soft component would be perfect", () => {
    const r = evaluateMatch(listing({ allergens: ["peanuts"] }), recipient({ excludedAllergens: ["peanuts"] }), { now: NOW });
    expect(r.eligible).toBe(false);
    expect(r.score).toBeNull();
    expect(r.components).toBeNull();
  });
});

describe("components", () => {
  it("capacity C is the share of the listing that fits remaining capacity", () => {
    const r = evaluateMatch(listing({ quantity: 20 }), recipient({ capacityKgPerDay: 15, committedKgToday: 5 }), { now: NOW });
    expect(r.components?.capacity).toBeCloseTo(0.5, 10);
    expect(r.acceptableQuantity).toBe(10);
  });
  it("converts grams to kilograms for capacity, but never converts portions", () => {
    const grams = evaluateMatch(listing({ quantity: 5000, unit: "g" }), recipient({ capacityKgPerDay: 10 }), { now: NOW });
    expect(grams.components?.capacity).toBe(1);
    const portions = evaluateMatch(listing({ quantity: 100, unit: "portions" }), recipient({ capacityPortionsPerDay: 50 }), { now: NOW });
    expect(portions.components?.capacity).toBeCloseTo(0.5, 10);
  });
  it("urgency U is 1 when the recipient can collect immediately and lower when they must wait", () => {
    const now = evaluateMatch(listing(), recipient(), { now: NOW });
    expect(now.components?.urgency).toBe(1);
    // Window opens at 13:00 UTC, deadline 16:00 UTC → wait 3 h of a 6 h window → U = 0.5
    const later = evaluateMatch(listing(), recipient({ pickupStart: "13:00" }), { now: NOW });
    expect(later.components?.urgency).toBeCloseTo(0.5, 6);
  });
  it("distance D decreases linearly with distance and is null without coordinates", () => {
    const r = evaluateMatch(listing(), recipient(), { now: NOW });
    expect(r.distanceStatus).toBe("calculated");
    expect(r.components?.distance).toBeGreaterThan(0.8);
    const noCoords = evaluateMatch(listing({ pickupLatitude: null, pickupLongitude: null }), recipient(), { now: NOW });
    expect(noCoords.eligible).toBe(true);
    expect(noCoords.distanceKm).toBeNull();
    expect(noCoords.components?.distance).toBeNull();
    expect(noCoords.explanation.join(" ")).toMatch(/no pickup coordinates/);
  });
  it("category T rewards preferred categories", () => {
    const preferred = evaluateMatch(listing(), recipient({ preferredCategories: ["prepared_meals"] }), { now: NOW });
    const notPreferred = evaluateMatch(listing(), recipient({ preferredCategories: ["bakery"] }), { now: NOW });
    expect(preferred.components?.category).toBe(1);
    expect(notPreferred.components?.category).toBe(0.6);
  });
  it("handling H rewards cold-chain transport for chilled food", () => {
    const chilled = listing({ storageRequirement: "refrigerated" });
    expect(evaluateMatch(chilled, recipient({ hasRefrigeratedTransport: true }), { now: NOW }).components?.handling).toBe(1);
    expect(evaluateMatch(chilled, recipient(), { now: NOW }).components?.handling).toBe(0.6);
  });
});

describe("ranking", () => {
  it("orders eligible recipients by score and places ineligible ones last without a rank", () => {
    const near = recipient({ id: "near", name: "Near", approxLatitude: 51.508, approxLongitude: -0.128 });
    const far = recipient({ id: "far", name: "Far", approxLatitude: 51.58, approxLongitude: -0.2 });
    const small = recipient({ id: "small", name: "Small", capacityKgPerDay: 5 });
    const blocked = recipient({ id: "blocked", name: "Blocked", excludedAllergens: ["milk"] });
    const ranked = rankRecipients(listing(), [blocked, far, small, near], { now: NOW });
    expect(ranked.map((r) => r.recipientId)).toEqual(["near", "far", "small", "blocked"]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3, null]);
  });
  it("respects custom weights", () => {
    const near = recipient({ id: "near", name: "Near", capacityKgPerDay: 5, approxLatitude: 51.508, approxLongitude: -0.128 });
    const big = recipient({ id: "big", name: "Big", capacityKgPerDay: 500, approxLatitude: 51.6, approxLongitude: -0.2 });
    const distanceHeavy = { capacity: 0, urgency: 0, distance: 1, category: 0, handling: 0 };
    const capacityHeavy = { capacity: 1, urgency: 0, distance: 0, category: 0, handling: 0 };
    expect(rankRecipients(listing(), [near, big], { now: NOW, weights: distanceHeavy })[0].recipientId).toBe("near");
    expect(rankRecipients(listing(), [near, big], { now: NOW, weights: capacityHeavy })[0].recipientId).toBe("big");
  });
});
