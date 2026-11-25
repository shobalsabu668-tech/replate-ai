import type { FoodCategory, QuantityUnit, StorageRequirement } from "../constants";

export interface MatchListing {
  id: string;
  title?: string;
  category: FoodCategory | string;
  quantity: number;
  unit: QuantityUnit;
  status: string;
  availableFrom: Date;
  collectionDeadline: Date;
  storageRequirement: StorageRequirement | string;
  dietaryTags: readonly string[];
  allergens: readonly string[];
  allergensConfirmed: boolean;
  pickupLatitude: number | null;
  pickupLongitude: number | null;
}

export interface MatchRecipient {
  id: string;
  name: string;
  orgType?: string;
  city?: string;
  timezone: string;
  verified: boolean;
  approxLatitude: number | null;
  approxLongitude: number | null;
  capacityKgPerDay: number;
  capacityPortionsPerDay: number;
  committedKgToday: number;
  committedPortionsToday: number;
  acceptedCategories: readonly string[];
  preferredCategories: readonly string[];
  requiredDietaryTags: readonly string[];
  excludedAllergens: readonly string[];
  hasRefrigeration: boolean;
  hasFreezer: boolean;
  hasHotHolding: boolean;
  hasRefrigeratedTransport: boolean;
  maxPickupRadiusKm: number;
  pickupDays: readonly number[];
  pickupStart: string;
  pickupEnd: string;
}

/** Weights for S = wC·C + wU·U + wD·D + wT·T + wH·H. Must sum to 1. */
export interface MatchWeights {
  capacity: number;
  urgency: number;
  distance: number;
  category: number;
  handling: number;
}

/** All components are normalised to [0, 1]. Distance is null when coordinates are missing. */
export interface MatchComponents {
  capacity: number;
  urgency: number;
  distance: number | null;
  category: number;
  handling: number;
}

export type DistanceStatus = "calculated" | "listing_location_missing" | "recipient_location_missing";

export interface MatchResult {
  listingId: string;
  recipientId: string;
  eligible: boolean;
  /** Hard-requirement failures. Non-empty ⇒ not eligible (score is null). */
  ineligibilityReasons: string[];
  score: number | null;
  components: MatchComponents | null;
  /** Weights actually applied (re-normalised when a component is unavailable). */
  appliedWeights: MatchWeights | null;
  distanceKm: number | null;
  distanceStatus: DistanceStatus;
  /** Quantity (in the listing's unit) the recipient can absorb today. */
  acceptableQuantity: number;
  earliestPickup: Date | null;
  /** Human-readable reasons behind the score. */
  explanation: string[];
}
