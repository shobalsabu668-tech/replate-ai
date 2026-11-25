import { labelFor } from "../constants";
import { earliestPickupWithinWindow, formatRelative } from "../time";
import { dimensionOf, formatQuantity, round, toKg } from "../units";
import type { MatchComponents, MatchListing, MatchRecipient, MatchResult, MatchWeights, DistanceStatus } from "./types";
import { DEFAULT_MATCH_WEIGHTS, WEIGHT_KEYS } from "./weights";

/**
 * Match AI — explainable recipient recommendation.
 *
 * 1. Hard eligibility filters run first. Any failure makes the pair ineligible
 *    and it is never given a score (hard requirements override the ranking).
 * 2. Eligible pairs receive normalised components C, U, D, T, H ∈ [0, 1].
 * 3. S = Σ wᵢ·xᵢ / Σ wᵢ over the components that could be computed. When
 *    distance cannot be computed (missing coordinates) it is excluded and the
 *    remaining weights are re-normalised — it is never guessed.
 */

const EARTH_RADIUS_KM = 6371.0088;

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

export const CATEGORY_ACCEPTED_NOT_PREFERRED = 0.6;
export const HANDLING_WITHOUT_COLD_TRANSPORT = 0.6;

function listingQuantityInCapacityUnits(listing: MatchListing): number {
  return dimensionOf(listing.unit) === "mass" ? (toKg(listing.quantity, listing.unit) as number) : listing.quantity;
}

function remainingCapacity(listing: MatchListing, recipient: MatchRecipient): { capacity: number; remaining: number } {
  if (dimensionOf(listing.unit) === "mass") {
    return {
      capacity: recipient.capacityKgPerDay,
      remaining: Math.max(0, recipient.capacityKgPerDay - recipient.committedKgToday),
    };
  }
  return {
    capacity: recipient.capacityPortionsPerDay,
    remaining: Math.max(0, recipient.capacityPortionsPerDay - recipient.committedPortionsToday),
  };
}

function computeDistance(listing: MatchListing, recipient: MatchRecipient): { km: number | null; status: DistanceStatus } {
  if (listing.pickupLatitude === null || listing.pickupLongitude === null) {
    return { km: null, status: "listing_location_missing" };
  }
  if (recipient.approxLatitude === null || recipient.approxLongitude === null) {
    return { km: null, status: "recipient_location_missing" };
  }
  return {
    km: haversineKm(listing.pickupLatitude, listing.pickupLongitude, recipient.approxLatitude, recipient.approxLongitude),
    status: "calculated",
  };
}

/** Hard requirements. Returns human-readable failures (empty when eligible). */
export function hardEligibility(
  listing: MatchListing,
  recipient: MatchRecipient,
  now: Date,
): { reasons: string[]; earliestPickup: Date | null; distanceKm: number | null; distanceStatus: DistanceStatus } {
  const reasons: string[] = [];

  if (!recipient.verified) reasons.push("Organization is not verified");
  if (!(listing.status === "available" || listing.status === "reserved")) {
    reasons.push("Listing is no longer open for offers");
  }
  if (listing.collectionDeadline.getTime() <= now.getTime()) reasons.push("Collection deadline has passed");

  if (!recipient.acceptedCategories.includes(listing.category)) {
    reasons.push(`Does not accept ${labelFor("category", listing.category).toLowerCase()}`);
  }
  const missingDietary = recipient.requiredDietaryTags.filter((t) => !listing.dietaryTags.includes(t));
  if (missingDietary.length > 0) {
    reasons.push(`Requires ${missingDietary.map((t) => labelFor("dietary", t).toLowerCase()).join(", ")} food`);
  }
  const conflicting = recipient.excludedAllergens.filter((a) => listing.allergens.includes(a));
  if (conflicting.length > 0) {
    reasons.push(`Contains excluded allergens: ${conflicting.map((a) => labelFor("allergen", a).toLowerCase()).join(", ")}`);
  }
  if (!listing.allergensConfirmed) reasons.push("Allergen information has not been confirmed");

  if (listing.storageRequirement === "refrigerated" && !recipient.hasRefrigeration) {
    reasons.push("Requires refrigerated storage");
  } else if (listing.storageRequirement === "frozen" && !recipient.hasFreezer) {
    reasons.push("Requires freezer storage");
  } else if (listing.storageRequirement === "hot_holding" && !recipient.hasHotHolding) {
    reasons.push("Requires hot-holding equipment");
  }

  const { capacity, remaining } = remainingCapacity(listing, recipient);
  if (capacity <= 0) {
    reasons.push(
      dimensionOf(listing.unit) === "mass"
        ? "Does not accept mass-measured donations"
        : "Does not accept portion-counted donations",
    );
  } else if (remaining <= 0) {
    reasons.push("Today's receiving capacity is fully committed");
  }

  const from = new Date(Math.max(now.getTime(), listing.availableFrom.getTime()));
  const earliestPickup = earliestPickupWithinWindow(from, {
    days: recipient.pickupDays,
    start: recipient.pickupStart,
    end: recipient.pickupEnd,
    timeZone: recipient.timezone,
  });
  if (!earliestPickup || earliestPickup.getTime() > listing.collectionDeadline.getTime()) {
    reasons.push("Cannot collect within their pickup hours before the deadline");
  }

  const distance = computeDistance(listing, recipient);
  if (distance.km !== null && distance.km > recipient.maxPickupRadiusKm) {
    reasons.push(`Outside their ${recipient.maxPickupRadiusKm} km pickup radius (≈${round(distance.km, 1)} km away)`);
  }

  return { reasons, earliestPickup, distanceKm: distance.km, distanceStatus: distance.status };
}

export function computeComponents(
  listing: MatchListing,
  recipient: MatchRecipient,
  now: Date,
  earliestPickup: Date,
  distanceKm: number | null,
): MatchComponents {
  const needed = listingQuantityInCapacityUnits(listing);
  const { remaining } = remainingCapacity(listing, recipient);
  const capacity = clamp01(needed > 0 ? remaining / needed : 0);

  const window = listing.collectionDeadline.getTime() - now.getTime();
  const wait = Math.max(0, earliestPickup.getTime() - now.getTime());
  const urgency = window > 0 ? clamp01(1 - wait / window) : 0;

  const distance = distanceKm === null ? null : clamp01(1 - distanceKm / recipient.maxPickupRadiusKm);

  const category =
    recipient.preferredCategories.length === 0 || recipient.preferredCategories.includes(listing.category)
      ? 1
      : CATEGORY_ACCEPTED_NOT_PREFERRED;

  const needsColdChain = listing.storageRequirement === "refrigerated" || listing.storageRequirement === "frozen";
  const handling = needsColdChain && !recipient.hasRefrigeratedTransport ? HANDLING_WITHOUT_COLD_TRANSPORT : 1;

  return { capacity, urgency, distance, category, handling };
}

/** Weighted score over the available components (re-normalising weights). */
export function weightedScore(
  components: MatchComponents,
  weights: MatchWeights,
): { score: number; applied: MatchWeights } {
  const available = WEIGHT_KEYS.filter((k) => components[k] !== null);
  const total = available.reduce((acc, k) => acc + weights[k], 0);
  const applied = Object.fromEntries(
    WEIGHT_KEYS.map((k) => [k, components[k] === null || total === 0 ? 0 : weights[k] / total]),
  ) as unknown as MatchWeights;
  const score = available.reduce((acc, k) => acc + applied[k] * (components[k] as number), 0);
  return { score: round(clamp01(score), 4), applied };
}

function explain(
  listing: MatchListing,
  recipient: MatchRecipient,
  components: MatchComponents,
  acceptable: number,
  earliestPickup: Date,
  distanceKm: number | null,
  distanceStatus: DistanceStatus,
  now: Date,
): string[] {
  const lines: string[] = [];
  const reportingUnit = dimensionOf(listing.unit) === "mass" ? "kg" : "portions";
  if (components.capacity >= 1) {
    lines.push(`Can receive the full ${formatQuantity(listing.quantity, listing.unit)} within today's capacity`);
  } else {
    lines.push(
      `Capacity for about ${formatQuantity(round(acceptable, 2), listing.unit)} today (partial acceptance; capacity in ${reportingUnit})`,
    );
  }
  const waitMs = earliestPickup.getTime() - now.getTime();
  lines.push(
    waitMs <= 60_000
      ? "Can collect now — within their pickup hours"
      : `Earliest collection ${formatRelative(earliestPickup, now)} (within their pickup hours), before the deadline`,
  );
  if (distanceKm !== null) {
    lines.push(`≈${round(distanceKm, 1)} km away (approximate) of a ${recipient.maxPickupRadiusKm} km pickup radius`);
  } else {
    lines.push(
      distanceStatus === "listing_location_missing"
        ? "Distance not scored: the listing has no pickup coordinates"
        : "Distance not scored: the recipient has not shared a location",
    );
  }
  lines.push(
    components.category >= 1
      ? recipient.preferredCategories.includes(listing.category)
        ? `Prefers ${labelFor("category", listing.category).toLowerCase()}`
        : `Accepts ${labelFor("category", listing.category).toLowerCase()}`
      : `Accepts ${labelFor("category", listing.category).toLowerCase()} (not a stated preference)`,
  );
  if (listing.storageRequirement === "refrigerated" || listing.storageRequirement === "frozen") {
    lines.push(
      recipient.hasRefrigeratedTransport
        ? "Has refrigerated transport for chilled or frozen food"
        : "Has cold storage but no refrigerated transport",
    );
  } else if (listing.storageRequirement === "hot_holding") {
    lines.push("Has hot-holding equipment");
  }
  return lines;
}

export function evaluateMatch(
  listing: MatchListing,
  recipient: MatchRecipient,
  options: { now?: Date; weights?: MatchWeights } = {},
): MatchResult {
  const now = options.now ?? new Date();
  const weights = options.weights ?? DEFAULT_MATCH_WEIGHTS;
  const hard = hardEligibility(listing, recipient, now);
  const { remaining } = remainingCapacity(listing, recipient);
  const needed = listingQuantityInCapacityUnits(listing);
  const acceptableInCapacityUnits = Math.min(remaining, needed);
  const acceptableQuantity =
    listing.unit === "g" ? acceptableInCapacityUnits * 1000 : acceptableInCapacityUnits;

  if (hard.reasons.length > 0 || !hard.earliestPickup) {
    return {
      listingId: listing.id,
      recipientId: recipient.id,
      eligible: false,
      ineligibilityReasons: hard.reasons,
      score: null,
      components: null,
      appliedWeights: null,
      distanceKm: hard.distanceKm,
      distanceStatus: hard.distanceStatus,
      acceptableQuantity: 0,
      earliestPickup: hard.earliestPickup,
      explanation: [],
    };
  }

  const components = computeComponents(listing, recipient, now, hard.earliestPickup, hard.distanceKm);
  const { score, applied } = weightedScore(components, weights);
  return {
    listingId: listing.id,
    recipientId: recipient.id,
    eligible: true,
    ineligibilityReasons: [],
    score,
    components,
    appliedWeights: applied,
    distanceKm: hard.distanceKm,
    distanceStatus: hard.distanceStatus,
    acceptableQuantity: round(acceptableQuantity, 3),
    earliestPickup: hard.earliestPickup,
    explanation: explain(
      listing,
      recipient,
      components,
      acceptableQuantity,
      hard.earliestPickup,
      hard.distanceKm,
      hard.distanceStatus,
      now,
    ),
  };
}

function compareResults(a: MatchResult, b: MatchResult, nameOf: (r: MatchResult) => string): number {
  if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
  const sa = a.score ?? -1;
  const sb = b.score ?? -1;
  if (sb !== sa) return sb - sa;
  const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
  const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
  if (da !== db) return da - db;
  return nameOf(a).localeCompare(nameOf(b));
}

/** Rank recipients for a listing: eligible first by score (desc), then ineligible. */
export function rankRecipients(
  listing: MatchListing,
  recipients: readonly MatchRecipient[],
  options: { now?: Date; weights?: MatchWeights } = {},
): Array<MatchResult & { recipient: MatchRecipient; rank: number | null }> {
  const byId = new Map(recipients.map((r) => [r.id, r]));
  const results = recipients.map((r) => evaluateMatch(listing, r, options));
  results.sort((a, b) => compareResults(a, b, (x) => byId.get(x.recipientId)?.name ?? ""));
  let rank = 0;
  return results.map((r) => ({
    ...r,
    recipient: byId.get(r.recipientId) as MatchRecipient,
    rank: r.eligible ? ++rank : null,
  }));
}

/** Rank open listings for one recipient. */
export function rankListingsForRecipient<L extends MatchListing>(
  recipient: MatchRecipient,
  listings: readonly L[],
  options: { now?: Date; weights?: MatchWeights } = {},
): Array<MatchResult & { listing: L; rank: number | null }> {
  const byId = new Map(listings.map((l) => [l.id, l]));
  const results = listings.map((l) => evaluateMatch(l, recipient, options));
  results.sort((a, b) =>
    compareResults(a, b, (x) => {
      const l = byId.get(x.listingId);
      return l ? String(l.collectionDeadline.getTime()).padStart(16, "0") : "";
    }),
  );
  let rank = 0;
  return results.map((r) => ({ ...r, listing: byId.get(r.listingId) as L, rank: r.eligible ? ++rank : null }));
}
