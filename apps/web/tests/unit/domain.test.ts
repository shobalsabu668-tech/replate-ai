import { describe, expect, it } from "vitest";
import { suggestFromText } from "@/lib/domain/classify/rules";
import {
  availableDonationActions,
  canTransitionDonation,
  DONATION_TRANSITIONS,
} from "@/lib/domain/donation-lifecycle";
import { compareWastePeriods, donationSuccessRate, offerAcceptanceRate } from "@/lib/domain/impact";
import { sniffImageType, validateImage } from "@/lib/domain/images";
import {
  canTransitionListing,
  isListingEditable,
  isListingOpen,
  LISTING_STATUSES,
  LISTING_TRANSITIONS,
} from "@/lib/domain/listing-lifecycle";
import { earliestPickupWithinWindow, isoWeekday, parseTimeOfDay, zonedWallTimeToUtc } from "@/lib/domain/time";
import { convertQuantity, dimensionOf, formatQuantity, sumByDimension, toKg } from "@/lib/domain/units";
import { validateWasteQuantities, wasteRate } from "@/lib/domain/waste";

describe("units", () => {
  it("converts mass exactly and refuses mass ↔ portion conversion", () => {
    expect(toKg(2500, "g")).toBe(2.5);
    expect(toKg(3, "kg")).toBe(3);
    expect(toKg(10, "portions")).toBeNull();
    expect(convertQuantity(1.5, "kg", "g")).toBe(1500);
    expect(() => convertQuantity(10, "portions", "kg")).toThrow(/not interchangeable/);
    expect(dimensionOf("g")).toBe("mass");
  });
  it("totals mass and portions separately", () => {
    expect(
      sumByDimension([
        { quantity: 2, unit: "kg" },
        { quantity: 500, unit: "g" },
        { quantity: 40, unit: "portions" },
      ]),
    ).toEqual({ kg: 2.5, portions: 40 });
  });
  it("formats quantities", () => {
    expect(formatQuantity(1, "portions")).toBe("1 portion");
    expect(formatQuantity(12.345, "kg")).toBe("12.35 kg");
    expect(formatQuantity(null, "kg")).toBe("—");
  });
});

describe("listing lifecycle", () => {
  it("allows the main happy path and blocks shortcuts", () => {
    const path = ["draft", "available", "reserved", "accepted", "pickup_scheduled", "handover_pending", "completed"] as const;
    for (let i = 0; i < path.length - 1; i += 1) expect(canTransitionListing(path[i], path[i + 1])).toBe(true);
    expect(canTransitionListing("available", "completed")).toBe(false);
    expect(canTransitionListing("draft", "accepted")).toBe(false);
    expect(canTransitionListing("expired", "available")).toBe(false);
  });
  it("has terminal states with no exits", () => {
    for (const s of ["completed", "expired", "cancelled"] as const) expect(LISTING_TRANSITIONS[s]).toHaveLength(0);
    expect(Object.keys(LISTING_TRANSITIONS).sort()).toEqual([...LISTING_STATUSES].sort());
  });
  it("is only editable before engagement and only open before the deadline", () => {
    expect(isListingEditable("draft")).toBe(true);
    expect(isListingEditable("reserved")).toBe(false);
    const now = new Date("2026-11-25T10:00:00Z");
    expect(isListingOpen("available", new Date("2026-11-25T11:00:00Z"), now)).toBe(true);
    expect(isListingOpen("available", new Date("2026-11-25T09:00:00Z"), now)).toBe(false);
    expect(isListingOpen("accepted", new Date("2026-11-25T11:00:00Z"), now)).toBe(false);
  });
});

describe("donation lifecycle", () => {
  it("requires scheduling before handover and handover before completion", () => {
    expect(canTransitionDonation("accepted", "completed")).toBe(false);
    expect(canTransitionDonation("accepted", "handover_pending")).toBe(false);
    expect(canTransitionDonation("pickup_scheduled", "handover_pending")).toBe(true);
    expect(canTransitionDonation("handover_pending", "completed")).toBe(true);
    expect(DONATION_TRANSITIONS.completed).toHaveLength(0);
  });
  it("exposes the right actions to each party", () => {
    expect(availableDonationActions({ status: "accepted", party: "recipient", confirmedParties: [] })).toMatchObject({
      canSchedule: true,
      canConfirmHandover: false,
      canCancel: true,
    });
    expect(
      availableDonationActions({ status: "handover_pending", party: "business", confirmedParties: ["business"] }),
    ).toMatchObject({ canConfirmHandover: false, awaitingOtherParty: true, canCancel: false });
    expect(
      availableDonationActions({ status: "handover_pending", party: "recipient", confirmedParties: ["business"] }),
    ).toMatchObject({ canConfirmHandover: true });
  });
});

describe("time helpers", () => {
  it("parses times of day", () => {
    expect(parseTimeOfDay("08:30")).toBe(510);
    expect(parseTimeOfDay("23:59:00")).toBe(1439);
    expect(() => parseTimeOfDay("25:00")).toThrow();
  });
  it("converts local wall time to UTC across DST", () => {
    // London is UTC+1 in July (BST) and UTC+0 in December.
    expect(zonedWallTimeToUtc({ year: 2026, month: 7, day: 1, hour: 9, minute: 0 }, "Europe/London").toISOString()).toBe(
      "2026-07-01T08:00:00.000Z",
    );
    expect(zonedWallTimeToUtc({ year: 2026, month: 12, day: 1, hour: 9, minute: 0 }, "Europe/London").toISOString()).toBe(
      "2026-12-01T09:00:00.000Z",
    );
    expect(zonedWallTimeToUtc({ year: 2026, month: 12, day: 1, hour: 9, minute: 0 }, "Asia/Kolkata").toISOString()).toBe(
      "2026-12-01T03:30:00.000Z",
    );
  });
  it("finds the earliest pickup inside a recipient's window", () => {
    const window = { days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00", timeZone: "UTC" };
    // Wednesday 10:00 → inside the window.
    expect(earliestPickupWithinWindow(new Date("2026-11-25T10:00:00Z"), window)?.toISOString()).toBe("2026-11-25T10:00:00.000Z");
    // Wednesday 18:00 → next day 09:00.
    expect(earliestPickupWithinWindow(new Date("2026-11-25T18:00:00Z"), window)?.toISOString()).toBe("2026-11-26T09:00:00.000Z");
    // Friday 18:00 → Monday 09:00 (weekend excluded).
    expect(earliestPickupWithinWindow(new Date("2026-11-27T18:00:00Z"), window)?.toISOString()).toBe("2026-11-30T09:00:00.000Z");
    expect(earliestPickupWithinWindow(new Date("2026-11-25T10:00:00Z"), { ...window, days: [] })).toBeNull();
  });
  it("computes ISO weekdays", () => {
    expect(isoWeekday("2026-11-23")).toBe(1); // Monday
    expect(isoWeekday("2026-11-29")).toBe(7); // Sunday
  });
});

describe("impact metrics", () => {
  it("donation success rate excludes donations still in progress", () => {
    expect(donationSuccessRate({ completed: 3, cancelled: 1 })).toBe(0.75);
    expect(donationSuccessRate({ completed: 0, cancelled: 0 })).toBeNull();
    expect(offerAcceptanceRate({ accepted: 1, declined: 1, expired: 2 })).toBe(0.25);
  });
  it("only reports an observed waste change when both periods have enough logged days", () => {
    const logs = [];
    for (let d = 1; d <= 14; d += 1) {
      const day = `2026-10-${String(d).padStart(2, "0")}`;
      logs.push({ loggedOn: day, quantity: d <= 7 ? 10 : 8, unit: "kg" as const });
    }
    const ok = compareWastePeriods(logs, { start: "2026-10-01", end: "2026-10-07" }, { start: "2026-10-08", end: "2026-10-14" });
    expect(ok.eligible).toBe(true);
    expect(ok.changeKgPct).toBeCloseTo(-0.2, 10);
    const sparse = compareWastePeriods(logs.slice(0, 9), { start: "2026-10-01", end: "2026-10-07" }, { start: "2026-10-08", end: "2026-10-14" });
    expect(sparse.eligible).toBe(false);
    expect(sparse.changeKgPct).toBeNull();
  });
});

describe("waste quantities", () => {
  it("validates served + discarded ≤ prepared", () => {
    expect(validateWasteQuantities({ quantityPrepared: 10, quantityServed: 7, quantityDiscarded: 3 })).toBeNull();
    expect(validateWasteQuantities({ quantityPrepared: 10, quantityServed: 8, quantityDiscarded: 3 })?.field).toBe("quantityDiscarded");
    expect(validateWasteQuantities({ quantityPrepared: null, quantityServed: 5, quantityDiscarded: 1 })?.field).toBe("quantityPrepared");
    expect(validateWasteQuantities({ quantityPrepared: null, quantityServed: null, quantityDiscarded: 0 })?.field).toBe("quantityDiscarded");
    expect(wasteRate({ quantityPrepared: 20, quantityServed: 15, quantityDiscarded: 5 })).toBe(0.25);
  });
});

describe("rule-based classification", () => {
  it("suggests a category and allergens from supplied text, with evidence", () => {
    const s = suggestFromText({ title: "Chicken biryani trays", ingredients: "rice, chicken, cashew, ghee, yoghurt" });
    expect(s.category?.value).toBe("prepared_meals");
    const allergens = s.allergens.map((a) => a.value);
    expect(allergens).toEqual(expect.arrayContaining(["tree_nuts", "milk"]));
    expect(s.allergens.find((a) => a.value === "tree_nuts")?.keywords).toContain("cashew");
    expect(s.notes.join(" ")).toMatch(/absence cannot be inferred/);
  });
  it("does not tag food vegetarian when meat is mentioned", () => {
    const s = suggestFromText({ title: "Vegetarian-style chicken wrap" });
    expect(s.dietaryTags.map((d) => d.value)).not.toContain("vegetarian");
    expect(s.notes.join(" ")).toMatch(/check the dietary information/);
  });
  it("recognises bakery items", () => {
    expect(suggestFromText({ title: "Sourdough loaves and croissants" }).category?.value).toBe("bakery");
  });
});

describe("image validation", () => {
  it("detects types from magic bytes and rejects everything else", () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImageType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
    expect(sniffImageType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(validateImage(new Uint8Array(0))).toEqual({ ok: false, error: "The file is empty." });
    expect(validateImage(new Uint8Array(6 * 1024 * 1024)).ok).toBe(false);
  });
});
