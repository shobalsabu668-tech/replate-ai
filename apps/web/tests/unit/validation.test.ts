import { describe, expect, it } from "vitest";
import type { AppContext } from "@/lib/auth";
import { homePathFor } from "@/lib/auth/guards";
import { safeRedirectPath } from "@/lib/safe-redirect";
import {
  confirmHandoverSchema,
  demandObservationSchema,
  fieldErrors,
  listingSchema,
  matchWeightsSchema,
  organizationOnboardingSchema,
  recipientCapabilitiesSchema,
  reportIssueSchema,
  runForecastSchema,
  signUpSchema,
  wasteLogSchema,
} from "@/lib/validation";

const errorsOf = (result: { success: boolean; error?: unknown }) =>
  result.success ? {} : fieldErrors(result.error as Parameters<typeof fieldErrors>[0]);

describe("safeRedirectPath (open-redirect protection)", () => {
  it.each(["/app", "/app/business/overview", "/app/donations/abc?tab=history", "/admin#top"])("allows same-site path %s", (p) => {
    expect(safeRedirectPath(p)).toBe(p);
  });

  it.each([
    "https://evil.example/",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "javascript:alert(1)",
    "app",
    "",
    "/" + "a".repeat(400),
  ])("rejects %j", (p) => {
    expect(safeRedirectPath(p)).toBeNull();
  });

  it("rejects non-strings", () => {
    expect(safeRedirectPath(undefined)).toBeNull();
    expect(safeRedirectPath(42)).toBeNull();
    expect(safeRedirectPath({ toString: () => "/app" })).toBeNull();
  });
});

describe("homePathFor", () => {
  const base: AppContext = {
    user: { id: "u1", email: "a@example.com" } as AppContext["user"],
    profile: { id: "u1", email: "a@example.com", fullName: "A", isPlatformAdmin: false },
    organization: null,
    memberRole: null,
  };
  const org = (kind: "business" | "recipient") => ({ id: "o1", kind, name: "Org", orgType: "x", status: "verified" }) as AppContext["organization"];

  it("routes by session state and organization kind", () => {
    expect(homePathFor(null)).toBe("/login");
    expect(homePathFor(base)).toBe("/onboarding");
    expect(homePathFor({ ...base, profile: { ...base.profile, isPlatformAdmin: true } })).toBe("/admin");
    expect(homePathFor({ ...base, organization: org("business") })).toBe("/app/business/overview");
    expect(homePathFor({ ...base, organization: org("recipient") })).toBe("/app/recipient/overview");
  });
});

describe("signUpSchema", () => {
  const valid = { fullName: "Ada Lovelace", email: "  Ada@Example.COM ", password: "correcthorse1", confirmPassword: "correcthorse1", acceptTerms: true };

  it("normalizes email and accepts a valid sign-up", () => {
    const r = signUpSchema.safeParse(valid);
    expect(r.success).toBe(true);
    expect(r.data?.email).toBe("ada@example.com");
  });

  it("enforces password strength, matching confirmation and terms", () => {
    expect(errorsOf(signUpSchema.safeParse({ ...valid, password: "short1", confirmPassword: "short1" })).password).toBeDefined();
    expect(errorsOf(signUpSchema.safeParse({ ...valid, password: "nonumbershere", confirmPassword: "nonumbershere" })).password).toBeDefined();
    expect(errorsOf(signUpSchema.safeParse({ ...valid, confirmPassword: "different123" })).confirmPassword).toBeDefined();
    expect(errorsOf(signUpSchema.safeParse({ ...valid, acceptTerms: false })).acceptTerms).toBeDefined();
  });

  it("does not accept a role field (roles come from organization onboarding)", () => {
    const r = signUpSchema.safeParse({ ...valid, role: "admin", isPlatformAdmin: true });
    expect(r.success).toBe(true);
    expect(r.data).not.toHaveProperty("role");
    expect(r.data).not.toHaveProperty("isPlatformAdmin");
  });
});

describe("organizationOnboardingSchema", () => {
  const base = {
    name: "Demo Kitchen",
    contactName: "Sam Lee",
    contactEmail: "sam@example.org",
    contactPhone: "+1 555 0100",
    addressLine: "1 Main Street",
    city: "Springfield",
    postalCode: "12345",
    timezone: "America/New_York",
  };
  const capabilities = {
    capacityKgPerDay: 50,
    capacityPortionsPerDay: 0,
    acceptedCategories: ["prepared_meals", "bakery"],
    preferredCategories: ["bakery"],
    maxPickupRadiusKm: 10,
    pickupDays: [1, 2, 3],
    pickupStart: "09:00",
    pickupEnd: "17:00",
  };

  it("accepts a business and a recipient", () => {
    expect(organizationOnboardingSchema.safeParse({ kind: "business", orgType: "restaurant", ...base }).success).toBe(true);
    expect(organizationOnboardingSchema.safeParse({ kind: "recipient", orgType: "shelter", ...base, capabilities }).success).toBe(true);
  });

  it("rejects an administrator role or unknown organization kind", () => {
    expect(organizationOnboardingSchema.safeParse({ kind: "admin", orgType: "restaurant", ...base }).success).toBe(false);
    expect(organizationOnboardingSchema.safeParse({ kind: "business", orgType: "shelter", ...base }).success).toBe(false);
  });

  it("requires recipient capabilities and validates time zone and coordinates", () => {
    expect(organizationOnboardingSchema.safeParse({ kind: "recipient", orgType: "shelter", ...base }).success).toBe(false);
    expect(errorsOf(organizationOnboardingSchema.safeParse({ kind: "business", orgType: "restaurant", ...base, timezone: "Mars/Olympus" })).timezone).toBeDefined();
    expect(errorsOf(organizationOnboardingSchema.safeParse({ kind: "business", orgType: "restaurant", ...base, latitude: 40 })).longitude).toBeDefined();
    expect(organizationOnboardingSchema.safeParse({ kind: "business", orgType: "restaurant", ...base, latitude: 95, longitude: 0 }).success).toBe(false);
  });

  it("checks recipient capability consistency", () => {
    const e1 = errorsOf(recipientCapabilitiesSchema.safeParse({ ...capabilities, capacityKgPerDay: 0, capacityPortionsPerDay: 0 }));
    expect(e1.capacityKgPerDay).toBeDefined();
    const e2 = errorsOf(recipientCapabilitiesSchema.safeParse({ ...capabilities, pickupStart: "18:00", pickupEnd: "09:00" }));
    expect(e2.pickupEnd).toBeDefined();
    const e3 = errorsOf(recipientCapabilitiesSchema.safeParse({ ...capabilities, preferredCategories: ["dairy"] }));
    expect(e3.preferredCategories).toBeDefined();
  });
});

describe("listingSchema", () => {
  const valid = {
    title: "Vegetable curry",
    category: "prepared_meals",
    quantity: "12",
    unit: "kg",
    availableFrom: "2026-11-25T14:00",
    collectionDeadline: "2026-11-25T20:00",
    storageRequirement: "refrigerated",
    allergensConfirmed: true,
    pickupAddress: "1 Main Street",
    safetyAttestation: true,
    publish: true,
  };

  it("coerces numeric input and accepts a publishable listing", () => {
    const r = listingSchema.safeParse(valid);
    expect(r.success).toBe(true);
    expect(r.data?.quantity).toBe(12);
  });

  it("rejects non-positive or non-numeric quantities", () => {
    expect(errorsOf(listingSchema.safeParse({ ...valid, quantity: "0" })).quantity).toBeDefined();
    expect(errorsOf(listingSchema.safeParse({ ...valid, quantity: "-3" })).quantity).toBeDefined();
    expect(errorsOf(listingSchema.safeParse({ ...valid, quantity: "abc" })).quantity).toBeDefined();
  });

  it("requires the deadline after availability and preparation before the deadline", () => {
    expect(errorsOf(listingSchema.safeParse({ ...valid, collectionDeadline: "2026-11-25T13:00" })).collectionDeadline).toBeDefined();
    expect(errorsOf(listingSchema.safeParse({ ...valid, preparedAt: "2026-11-25T21:00" })).preparedAt).toBeDefined();
  });

  it("requires allergen confirmation and the handling attestation to publish, but not to save a draft", () => {
    expect(errorsOf(listingSchema.safeParse({ ...valid, allergensConfirmed: false })).allergensConfirmed).toBeDefined();
    expect(errorsOf(listingSchema.safeParse({ ...valid, safetyAttestation: false })).safetyAttestation).toBeDefined();
    expect(listingSchema.safeParse({ ...valid, publish: false, allergensConfirmed: false, safetyAttestation: false }).success).toBe(true);
  });

  it("rejects unknown categories, allergens and units", () => {
    expect(listingSchema.safeParse({ ...valid, category: "poison" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...valid, allergens: ["kryptonite"] }).success).toBe(false);
    expect(listingSchema.safeParse({ ...valid, unit: "tonnes" }).success).toBe(false);
  });

  it("rejects portions when the unit is already portions", () => {
    expect(errorsOf(listingSchema.safeParse({ ...valid, unit: "portions", portions: "10" })).portions).toBeDefined();
  });
});

describe("operational schemas", () => {
  it("validates waste quantities consistently", () => {
    const base = { loggedOn: "2026-11-24", foodItem: "Rice", category: "prepared_meals", quantityDiscarded: "4", unit: "kg", reason: "overproduction" };
    expect(wasteLogSchema.safeParse(base).success).toBe(true);
    expect(wasteLogSchema.safeParse({ ...base, quantityPrepared: "10", quantityServed: "8" }).success).toBe(false);
    expect(wasteLogSchema.safeParse({ ...base, quantityDiscarded: "0" }).success).toBe(false);
  });

  it("defaults a waste log's destination to not recorded and rejects unknown destinations", () => {
    const base = { loggedOn: "2026-11-24", foodItem: "Rice", category: "prepared_meals", quantityDiscarded: "4", unit: "kg", reason: "overproduction" };
    expect(wasteLogSchema.parse(base).disposalRoute).toBe("not_recorded");
    expect(wasteLogSchema.parse({ ...base, disposalRoute: "" }).disposalRoute).toBe("not_recorded");
    expect(wasteLogSchema.parse({ ...base, disposalRoute: "compost" }).disposalRoute).toBe("compost");
    expect(wasteLogSchema.safeParse({ ...base, disposalRoute: "river" }).success).toBe(false);
  });

  it("validates demand observations", () => {
    const base = { observedOn: "2026-11-24", menuItem: "Rice", quantityPrepared: 100, quantityServed: 90, unit: "portions" };
    expect(demandObservationSchema.safeParse(base).success).toBe(true);
    expect(demandObservationSchema.safeParse({ ...base, quantityServed: 110 }).success).toBe(false);
    expect(demandObservationSchema.safeParse({ ...base, quantityDiscarded: 20 }).success).toBe(false);
  });

  it("bounds forecast parameters", () => {
    expect(runForecastSchema.safeParse({ horizonDays: 7, serviceLevel: 0.8 }).success).toBe(true);
    expect(runForecastSchema.safeParse({ horizonDays: 30, serviceLevel: 0.8 }).success).toBe(false);
    expect(runForecastSchema.safeParse({ horizonDays: 7, serviceLevel: 0.99 }).success).toBe(false);
  });

  it("requires identifiers to be UUIDs (no IDOR via crafted ids)", () => {
    expect(confirmHandoverSchema.safeParse({ donationId: "1 or 1=1", quantity: 5 }).success).toBe(false);
    expect(confirmHandoverSchema.safeParse({ donationId: "3f2c1e9a-4b5d-4c6e-8f70-1a2b3c4d5e6f", quantity: 5 }).success).toBe(true);
  });

  it("requires a subject for non-platform reports", () => {
    expect(reportIssueSchema.safeParse({ subjectType: "listing", subjectId: "", category: "food_safety", description: "Something looked wrong here." }).success).toBe(false);
  });

  it("requires match weights to sum to one", () => {
    const ok = { capacity: 0.3, urgency: 0.25, distance: 0.2, category: 0.15, handling: 0.1 };
    expect(matchWeightsSchema.safeParse(ok).success).toBe(true);
    expect(matchWeightsSchema.safeParse({ ...ok, capacity: 0.5 }).success).toBe(false);
  });
});
