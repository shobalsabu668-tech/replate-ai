/**
 * Shared domain vocabulary. These lists mirror CHECK constraints in
 * supabase/migrations — keep them in sync (an integration test verifies the
 * critical ones against the live schema).
 */

export const FOOD_CATEGORIES = [
  { value: "prepared_meals", label: "Prepared meals" },
  { value: "bakery", label: "Bakery" },
  { value: "fruits", label: "Fruits" },
  { value: "vegetables", label: "Vegetables" },
  { value: "dairy", label: "Dairy" },
  { value: "packaged_food", label: "Packaged food" },
  { value: "other", label: "Other" },
] as const;
export type FoodCategory = (typeof FOOD_CATEGORIES)[number]["value"];
export const FOOD_CATEGORY_VALUES = FOOD_CATEGORIES.map((c) => c.value) as [FoodCategory, ...FoodCategory[]];

export const QUANTITY_UNITS = [
  { value: "kg", label: "Kilograms (kg)", short: "kg" },
  { value: "g", label: "Grams (g)", short: "g" },
  { value: "portions", label: "Portions", short: "portions" },
] as const;
export type QuantityUnit = (typeof QUANTITY_UNITS)[number]["value"];
export const QUANTITY_UNIT_VALUES = QUANTITY_UNITS.map((u) => u.value) as [QuantityUnit, ...QuantityUnit[]];

export const DIETARY_TAGS = [
  { value: "vegetarian", label: "Vegetarian" },
  { value: "vegan", label: "Vegan" },
  { value: "halal", label: "Halal" },
  { value: "kosher", label: "Kosher" },
  { value: "gluten_free", label: "Gluten-free" },
  { value: "dairy_free", label: "Dairy-free" },
  { value: "nut_free", label: "Nut-free" },
] as const;
export type DietaryTag = (typeof DIETARY_TAGS)[number]["value"];
export const DIETARY_TAG_VALUES = DIETARY_TAGS.map((t) => t.value) as [DietaryTag, ...DietaryTag[]];

/** The 14 major allergens commonly required on food labelling. */
export const ALLERGENS = [
  { value: "gluten", label: "Cereals containing gluten" },
  { value: "crustaceans", label: "Crustaceans" },
  { value: "eggs", label: "Eggs" },
  { value: "fish", label: "Fish" },
  { value: "peanuts", label: "Peanuts" },
  { value: "soybeans", label: "Soybeans" },
  { value: "milk", label: "Milk" },
  { value: "tree_nuts", label: "Tree nuts" },
  { value: "celery", label: "Celery" },
  { value: "mustard", label: "Mustard" },
  { value: "sesame", label: "Sesame" },
  { value: "sulphites", label: "Sulphites" },
  { value: "lupin", label: "Lupin" },
  { value: "molluscs", label: "Molluscs" },
] as const;
export type Allergen = (typeof ALLERGENS)[number]["value"];
export const ALLERGEN_VALUES = ALLERGENS.map((a) => a.value) as [Allergen, ...Allergen[]];

export const STORAGE_REQUIREMENTS = [
  { value: "ambient", label: "Ambient", description: "Room temperature" },
  { value: "refrigerated", label: "Refrigerated", description: "Keep chilled" },
  { value: "frozen", label: "Frozen", description: "Keep frozen" },
  { value: "hot_holding", label: "Hot holding", description: "Keep hot until served" },
] as const;
export type StorageRequirement = (typeof STORAGE_REQUIREMENTS)[number]["value"];
export const STORAGE_REQUIREMENT_VALUES = STORAGE_REQUIREMENTS.map((s) => s.value) as [
  StorageRequirement,
  ...StorageRequirement[],
];

export const WASTE_REASONS = [
  { value: "overproduction", label: "Overproduction" },
  { value: "spoilage", label: "Spoilage" },
  { value: "unsold", label: "Unsold food" },
  { value: "preparation_waste", label: "Preparation waste" },
  { value: "quality_rejection", label: "Quality rejection" },
  { value: "other", label: "Other" },
] as const;
export type WasteReason = (typeof WASTE_REASONS)[number]["value"];
export const WASTE_REASON_VALUES = WASTE_REASONS.map((r) => r.value) as [WasteReason, ...WasteReason[]];

/**
 * Where discarded food went, in food-recovery-hierarchy order (after prevention
 * and redistribution, which happen before anything is discarded). "diverted"
 * routes recover value from the food; "disposed" routes don't. Logs whose
 * destination is not recorded are excluded from diversion rates.
 */
export const DISPOSAL_ROUTES = [
  { value: "animal_feed", label: "Animal feed", group: "diverted" },
  { value: "compost", label: "Compost", group: "diverted" },
  { value: "anaerobic_digestion", label: "Anaerobic digestion", group: "diverted" },
  { value: "incineration", label: "Incineration", group: "disposed" },
  { value: "landfill", label: "Landfill / general waste", group: "disposed" },
  { value: "sewer", label: "Drain / sewer", group: "disposed" },
  { value: "not_recorded", label: "Not recorded", group: "unknown" },
] as const;
export type DisposalRoute = (typeof DISPOSAL_ROUTES)[number]["value"];
export type DisposalGroup = (typeof DISPOSAL_ROUTES)[number]["group"];
export const DISPOSAL_ROUTE_VALUES = DISPOSAL_ROUTES.map((r) => r.value) as [DisposalRoute, ...DisposalRoute[]];
export function disposalGroup(route: string): DisposalGroup {
  return DISPOSAL_ROUTES.find((r) => r.value === route)?.group ?? "unknown";
}

export const BUSINESS_TYPES = [
  { value: "restaurant", label: "Restaurant" },
  { value: "cafeteria", label: "Cafeteria" },
  { value: "university_dining", label: "University dining" },
  { value: "hostel", label: "Hostel" },
  { value: "hotel", label: "Hotel" },
  { value: "bakery", label: "Bakery" },
  { value: "catering", label: "Catering company" },
  { value: "food_service", label: "Food service provider" },
  { value: "grocery", label: "Grocery / retail" },
  { value: "other_business", label: "Other food business" },
] as const;

export const RECIPIENT_TYPES = [
  { value: "ngo", label: "NGO" },
  { value: "community_kitchen", label: "Community kitchen" },
  { value: "shelter", label: "Shelter" },
  { value: "food_bank", label: "Food bank" },
  { value: "charity", label: "Charitable organization" },
  { value: "food_recovery", label: "Food recovery organization" },
  { value: "other_recipient", label: "Other eligible organization" },
] as const;

export const BUSINESS_TYPE_VALUES = BUSINESS_TYPES.map((t) => t.value) as [string, ...string[]];
export const RECIPIENT_TYPE_VALUES = RECIPIENT_TYPES.map((t) => t.value) as [string, ...string[]];

export const WEEKDAYS = [
  { value: 0, short: "Sun", label: "Sunday" },
  { value: 1, short: "Mon", label: "Monday" },
  { value: 2, short: "Tue", label: "Tuesday" },
  { value: 3, short: "Wed", label: "Wednesday" },
  { value: 4, short: "Thu", label: "Thursday" },
  { value: 5, short: "Fri", label: "Friday" },
  { value: 6, short: "Sat", label: "Saturday" },
] as const;

export const REPORT_CATEGORIES = [
  { value: "food_safety", label: "Food safety concern" },
  { value: "no_show", label: "No-show / missed pickup" },
  { value: "quantity_discrepancy", label: "Quantity discrepancy" },
  { value: "inappropriate_content", label: "Inappropriate content" },
  { value: "account_concern", label: "Account concern" },
  { value: "technical_problem", label: "Technical problem" },
  { value: "other", label: "Other" },
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number]["value"];
export const REPORT_CATEGORY_VALUES = REPORT_CATEGORIES.map((c) => c.value) as [ReportCategory, ...ReportCategory[]];

export type OrganizationKind = "business" | "recipient";
export type OrganizationStatus = "pending" | "verified" | "rejected" | "suspended";

const labelMaps = {
  category: Object.fromEntries(FOOD_CATEGORIES.map((c) => [c.value, c.label])),
  dietary: Object.fromEntries(DIETARY_TAGS.map((c) => [c.value, c.label])),
  allergen: Object.fromEntries(ALLERGENS.map((c) => [c.value, c.label])),
  storage: Object.fromEntries(STORAGE_REQUIREMENTS.map((c) => [c.value, c.label])),
  waste: Object.fromEntries(WASTE_REASONS.map((c) => [c.value, c.label])),
  disposal: Object.fromEntries(DISPOSAL_ROUTES.map((c) => [c.value, c.label])),
  orgType: Object.fromEntries([...BUSINESS_TYPES, ...RECIPIENT_TYPES].map((c) => [c.value, c.label])),
  report: Object.fromEntries(REPORT_CATEGORIES.map((c) => [c.value, c.label])),
} as const;

export type LabelKind = keyof typeof labelMaps;

/** Human label for a vocabulary value; falls back to a readable version of the slug. */
export function labelFor(kind: LabelKind, value: string | null | undefined): string {
  if (!value) return "—";
  const map = labelMaps[kind] as Record<string, string>;
  return map[value] ?? value.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}
