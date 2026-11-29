import { z } from "zod";
import {
  ALLERGEN_VALUES,
  BUSINESS_TYPE_VALUES,
  DIETARY_TAG_VALUES,
  DISPOSAL_ROUTE_VALUES,
  FOOD_CATEGORY_VALUES,
  QUANTITY_UNIT_VALUES,
  RECIPIENT_TYPE_VALUES,
  REPORT_CATEGORY_VALUES,
  STORAGE_REQUIREMENT_VALUES,
  WASTE_REASON_VALUES,
} from "@/lib/domain/constants";
import { WEIGHT_KEYS } from "@/lib/domain/matching/weights";
import { isValidTimeZone } from "@/lib/domain/time";
import { validateWasteQuantities } from "@/lib/domain/waste";

/**
 * Validation schemas shared by client forms (React Hook Form + zodResolver)
 * and server actions. The server ALWAYS re-validates — client validation is a
 * convenience only.
 */

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------
const blankToUndefined = (v: unknown) => (v === "" || v === null || v === undefined ? undefined : v);

export const uuid = z.string().uuid("Invalid identifier.");
export const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);
export const password = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(128, "Use at most 128 characters.")
  .regex(/[A-Za-z]/, "Include at least one letter.")
  .regex(/[0-9]/, "Include at least one number.");

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? v.trim() : v),
    z.string().max(max, `Keep this under ${max} characters.`).optional(),
  );

export const requiredText = (min: number, max: number, label = "This field") =>
  z
    .string()
    .trim()
    .min(min, min <= 1 ? `${label} is required.` : `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`);

const optionalNumber = (schema: z.ZodNumber) =>
  z.preprocess((v) => {
    const b = blankToUndefined(v);
    return b === undefined ? undefined : Number(b);
  }, schema.optional());

export const positiveQuantity = z.coerce
  .number({ error: "Enter a number." })
  .refine(Number.isFinite, "Enter a number.")
  .refine((v) => v > 0, "Must be greater than 0.")
  .refine((v) => v <= 1_000_000, "That quantity is too large.");

export const nonNegativeQuantity = z.coerce
  .number({ error: "Enter a number." })
  .refine(Number.isFinite, "Enter a number.")
  .refine((v) => v >= 0, "Cannot be negative.")
  .refine((v) => v <= 1_000_000, "That quantity is too large.");

const latitude = optionalNumber(z.number().min(-90, "Latitude must be between −90 and 90.").max(90, "Latitude must be between −90 and 90."));
const longitude = optionalNumber(
  z.number().min(-180, "Longitude must be between −180 and 180.").max(180, "Longitude must be between −180 and 180."),
);

/** `<input type="datetime-local">` value, interpreted in the organisation's time zone on the server. */
export const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time.");
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.");
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM.");
const phone = z
  .string()
  .trim()
  .min(5, "Enter a phone number.")
  .max(32, "Phone number is too long.")
  .regex(/^[+()0-9\s.-]+$/, "Use digits, spaces and + ( ) - only.");

const timezone = z.string().refine(isValidTimeZone, "Unknown time zone.");

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------
export const signUpSchema = z
  .object({
    fullName: requiredText(2, 120, "Your name"),
    email,
    password,
    confirmPassword: z.string(),
    acceptTerms: z.literal(true, { error: "You must accept the terms to continue." }),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match." });

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password.").max(128),
  next: z.string().optional(),
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string(), token: z.string().max(200).optional() })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match." });

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, "Enter your current password."), newPassword: password, confirmPassword: z.string() })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match." })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ["newPassword"], message: "Choose a new password." });

export const profileSchema = z.object({ fullName: requiredText(2, 120, "Your name") });

// ---------------------------------------------------------------------------
// Organisations
// ---------------------------------------------------------------------------
const organizationBase = {
  name: requiredText(2, 120, "Organization name"),
  description: optionalText(1000),
  contactName: requiredText(2, 120, "Contact name"),
  contactEmail: email,
  contactPhone: phone,
  addressLine: requiredText(3, 200, "Address"),
  city: requiredText(2, 80, "City"),
  postalCode: requiredText(2, 16, "Postal code"),
  latitude,
  longitude,
  timezone,
};

export const recipientCapabilitiesSchema = z
  .object({
    capacityKgPerDay: nonNegativeQuantity.refine((v) => v <= 100_000, "That capacity is too large."),
    capacityPortionsPerDay: z.coerce.number().int("Use a whole number.").min(0).max(1_000_000),
    acceptedCategories: z.array(z.enum(FOOD_CATEGORY_VALUES)).min(1, "Select at least one category you can accept."),
    preferredCategories: z.array(z.enum(FOOD_CATEGORY_VALUES)).default([]),
    requiredDietaryTags: z.array(z.enum(DIETARY_TAG_VALUES)).default([]),
    excludedAllergens: z.array(z.enum(ALLERGEN_VALUES)).default([]),
    hasRefrigeration: z.boolean().default(false),
    hasFreezer: z.boolean().default(false),
    hasHotHolding: z.boolean().default(false),
    hasRefrigeratedTransport: z.boolean().default(false),
    maxPickupRadiusKm: z.coerce.number().positive("Must be greater than 0.").max(500, "Maximum 500 km."),
    pickupDays: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Select at least one pickup day."),
    pickupStart: timeOfDay,
    pickupEnd: timeOfDay,
    handlingNotes: optionalText(1000),
  })
  .refine((v) => v.capacityKgPerDay > 0 || v.capacityPortionsPerDay > 0, {
    path: ["capacityKgPerDay"],
    message: "Set a capacity in kilograms or portions (or both).",
  })
  .refine((v) => v.pickupEnd > v.pickupStart, { path: ["pickupEnd"], message: "Pickup hours must end after they start." })
  .refine((v) => v.preferredCategories.every((c) => v.acceptedCategories.includes(c)), {
    path: ["preferredCategories"],
    message: "Preferred categories must also be accepted categories.",
  });

const coordinatePair = <T extends { latitude?: number; longitude?: number }>(v: T) =>
  (v.latitude === undefined) === (v.longitude === undefined);

export const businessOrganizationSchema = z
  .object({ kind: z.literal("business"), orgType: z.enum(BUSINESS_TYPE_VALUES, { error: "Choose a business type." }), ...organizationBase })
  .refine(coordinatePair, { path: ["longitude"], message: "Provide both latitude and longitude, or neither." });

export const recipientOrganizationSchema = z
  .object({
    kind: z.literal("recipient"),
    orgType: z.enum(RECIPIENT_TYPE_VALUES, { error: "Choose an organization type." }),
    ...organizationBase,
    capabilities: recipientCapabilitiesSchema,
  })
  .refine(coordinatePair, { path: ["longitude"], message: "Provide both latitude and longitude, or neither." });

export const organizationOnboardingSchema = z.discriminatedUnion("kind", [businessOrganizationSchema, recipientOrganizationSchema]);

export const organizationProfileSchema = z
  .object({ orgType: z.string().regex(/^[a-z_]{2,40}$/), ...organizationBase })
  .refine(coordinatePair, { path: ["longitude"], message: "Provide both latitude and longitude, or neither." });

// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------
export const listingSchema = z
  .object({
    title: requiredText(3, 120, "Title"),
    description: optionalText(2000),
    category: z.enum(FOOD_CATEGORY_VALUES, { error: "Choose a category." }),
    quantity: positiveQuantity,
    unit: z.enum(QUANTITY_UNIT_VALUES),
    portions: optionalNumber(z.number().int("Use a whole number.").positive("Must be greater than 0.").max(1_000_000)),
    preparedAt: z.preprocess(blankToUndefined, localDateTime.optional()),
    availableFrom: localDateTime,
    collectionDeadline: localDateTime,
    storageRequirement: z.enum(STORAGE_REQUIREMENT_VALUES),
    dietaryTags: z.array(z.enum(DIETARY_TAG_VALUES)).default([]),
    allergens: z.array(z.enum(ALLERGEN_VALUES)).default([]),
    allergensConfirmed: z.boolean(),
    ingredients: optionalText(2000),
    pickupAddress: requiredText(3, 240, "Pickup address"),
    pickupLatitude: latitude,
    pickupLongitude: longitude,
    instructions: optionalText(1000),
    tags: z.array(z.string().trim().min(1).max(30)).max(12, "Use at most 12 tags.").default([]),
    aiAssisted: z.boolean().default(false),
    safetyAttestation: z.boolean(),
    publish: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (v.collectionDeadline <= v.availableFrom) {
      ctx.addIssue({ code: "custom", path: ["collectionDeadline"], message: "The deadline must be after the available-from time." });
    }
    if (v.preparedAt && v.preparedAt > v.collectionDeadline) {
      ctx.addIssue({ code: "custom", path: ["preparedAt"], message: "Preparation time cannot be after the deadline." });
    }
    if (v.unit === "portions" && v.portions !== undefined) {
      ctx.addIssue({ code: "custom", path: ["portions"], message: "Leave blank when the quantity is already in portions." });
    }
    if ((v.pickupLatitude === undefined) !== (v.pickupLongitude === undefined)) {
      ctx.addIssue({ code: "custom", path: ["pickupLongitude"], message: "Provide both latitude and longitude, or neither." });
    }
    if (v.publish && !v.allergensConfirmed) {
      ctx.addIssue({ code: "custom", path: ["allergensConfirmed"], message: "Confirm the allergen information before publishing." });
    }
    if (v.publish && !v.safetyAttestation) {
      ctx.addIssue({ code: "custom", path: ["safetyAttestation"], message: "Confirm the handling attestation before publishing." });
    }
  });

export const cancelListingSchema = z.object({ listingId: uuid, reason: optionalText(500) });

// ---------------------------------------------------------------------------
// Offers, donations and pickups
// ---------------------------------------------------------------------------
const matchScore = optionalNumber(z.number().min(0).max(1));
const note = optionalText(500);

export const createOfferSchema = z.object({ listingId: uuid, recipientId: uuid, quantity: positiveQuantity, message: note, matchScore });
export const createRequestSchema = z.object({ listingId: uuid, quantity: positiveQuantity, message: note, matchScore });
export const respondOfferSchema = z.object({
  offerId: uuid,
  accept: z.boolean(),
  quantity: optionalNumber(z.number().positive("Must be greater than 0.")),
  note,
});
export const withdrawOfferSchema = z.object({ offerId: uuid, note });
export const schedulePickupSchema = z.object({ donationId: uuid, pickupAt: localDateTime, notes: note });
export const confirmHandoverSchema = z.object({ donationId: uuid, quantity: positiveQuantity, note });
export const cancelDonationSchema = z.object({ donationId: uuid, reason: requiredText(3, 500, "Reason") });

export const reportIssueSchema = z
  .object({
    subjectType: z.enum(["listing", "donation", "organization", "platform"]),
    subjectId: z.preprocess(blankToUndefined, uuid.optional()),
    category: z.enum(REPORT_CATEGORY_VALUES),
    description: requiredText(10, 2000, "Description"),
  })
  .refine((v) => v.subjectType === "platform" || v.subjectId, { path: ["subjectId"], message: "Missing subject." });

// ---------------------------------------------------------------------------
// Waste logs and demand data
// ---------------------------------------------------------------------------
export const wasteLogSchema = z
  .object({
    loggedOn: isoDate,
    foodItem: requiredText(1, 120, "Food item"),
    category: z.enum(FOOD_CATEGORY_VALUES),
    quantityPrepared: optionalNumber(z.number().min(0, "Cannot be negative.").max(1_000_000)),
    quantityServed: optionalNumber(z.number().min(0, "Cannot be negative.").max(1_000_000)),
    quantityDiscarded: positiveQuantity,
    unit: z.enum(QUANTITY_UNIT_VALUES),
    reason: z.enum(WASTE_REASON_VALUES),
    disposalRoute: z.preprocess(blankToUndefined, z.enum(DISPOSAL_ROUTE_VALUES).default("not_recorded")),
    notes: optionalText(1000),
  })
  .superRefine((v, ctx) => {
    const problem = validateWasteQuantities({
      quantityPrepared: v.quantityPrepared ?? null,
      quantityServed: v.quantityServed ?? null,
      quantityDiscarded: v.quantityDiscarded,
    });
    if (problem) ctx.addIssue({ code: "custom", path: [problem.field], message: problem.message });
  });

export const demandObservationSchema = z
  .object({
    observedOn: isoDate,
    menuItem: requiredText(1, 120, "Menu item"),
    category: z.preprocess(blankToUndefined, z.enum(FOOD_CATEGORY_VALUES).optional()),
    quantityPrepared: nonNegativeQuantity,
    quantityServed: nonNegativeQuantity,
    quantityDiscarded: optionalNumber(z.number().min(0).max(1_000_000)),
    unit: z.enum(QUANTITY_UNIT_VALUES),
    expectedCustomers: optionalNumber(z.number().int().min(0).max(1_000_000)),
    actualCustomers: optionalNumber(z.number().int().min(0).max(1_000_000)),
    isHoliday: z.boolean().default(false),
    specialEvent: optionalText(120),
  })
  .refine((v) => v.quantityServed <= v.quantityPrepared, { path: ["quantityServed"], message: "Served cannot exceed prepared." })
  .refine((v) => v.quantityServed + (v.quantityDiscarded ?? 0) <= v.quantityPrepared, {
    path: ["quantityDiscarded"],
    message: "Served plus discarded cannot exceed prepared.",
  });

export const runForecastSchema = z.object({
  horizonDays: z.coerce.number().int().min(1, "At least 1 day.").max(7, "At most 7 days ahead."),
  serviceLevel: z.coerce.number().min(0.5, "Minimum 50%.").max(0.95, "Maximum 95%."),
});

// ---------------------------------------------------------------------------
// Assistant and administration
// ---------------------------------------------------------------------------
export const assistantQuestionSchema = z.object({ question: requiredText(3, 500, "Question") });

export const adminOrganizationStatusSchema = z.object({
  organizationId: uuid,
  status: z.enum(["verified", "rejected", "suspended", "pending"]),
  notes: optionalText(1000),
});
export const adminCancelListingSchema = z.object({ listingId: uuid, reason: requiredText(5, 500, "Reason") });
export const adminCancelDonationSchema = z.object({ donationId: uuid, reason: requiredText(5, 500, "Reason") });
export const adminIssueSchema = z.object({
  issueId: uuid,
  status: z.enum(["open", "investigating", "resolved", "dismissed"]),
  note: optionalText(2000),
});
export const matchWeightsSchema = z
  .object(Object.fromEntries(WEIGHT_KEYS.map((k) => [k, z.coerce.number().min(0).max(1)])) as Record<(typeof WEIGHT_KEYS)[number], z.ZodCoercedNumber>)
  .refine((w) => Math.abs(Object.values(w).reduce((a, b) => a + Number(b), 0) - 1) <= 0.001, {
    message: "Weights must sum to 1.",
    path: ["capacity"],
  });
export const offerExpirySchema = z.object({ hours: z.coerce.number().int().min(1).max(168) });

/** Flatten a ZodError into { field: [messages] } for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}
