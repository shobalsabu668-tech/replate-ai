import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppContext } from "@/lib/auth";
import type { OrgContext } from "@/lib/auth/guards";
import { getSql, withUser } from "@/lib/db";
import { addDays, localDateString, utcToLocalInput } from "@/lib/domain/time";
import { listingSchema, wasteLogSchema } from "@/lib/validation";
import * as admin from "@/services/admin";
import { businessAnalytics, platformAnalytics, recipientAnalytics, resolveRange } from "@/services/analytics";
import { routeQuestion } from "@/services/assistant/deterministic";
import { TOOLS } from "@/services/assistant/tools";
import { businessOverview, recipientOverview } from "@/services/dashboard";
import { demandSummary, importDemandCsv, loadSyntheticDemo, observationsForModel } from "@/services/demand";
import * as donations from "@/services/donations";
import { getForecastDashboard, runForecast } from "@/services/forecasting";
import { createListing, getOwnListing, getRecipientListing, listOpenListings, listOwnListings } from "@/services/listings";
import { rankListingsForMe, rankRecipientsForListing } from "@/services/matching";
import { runMaintenance } from "@/services/maintenance";
import { listNotifications, markNotificationsRead, unreadCount } from "@/services/notifications";
import { getOrganizationSettings } from "@/services/organizations";
import { createWasteLog, listWasteLogs, updateWasteLog, wasteLogHistory, wasteReport } from "@/services/waste";
import { createOrg, createUser, makeAdmin, verifyOrg } from "./helpers";

async function contextFor(userId: string): Promise<OrgContext> {
  return withUser(userId, async (tx) => {
    const [profile] = await tx<AppContext["profile"][]>`select id, email, full_name, is_platform_admin from public.profiles where id = ${userId}`;
    const [org] = await tx<(OrgContext["organization"] & { memberRole: OrgContext["memberRole"] })[]>`
      select o.id, o.kind, o.name, o.org_type, o.status, o.status_reason, o.city, o.timezone, o.latitude, o.longitude,
             o.address_line, o.postal_code, o.is_demo, m.role as member_role
      from public.organization_members m join public.organizations o on o.id = m.organization_id where m.user_id = ${userId}`;
    const { memberRole, ...organization } = org;
    return { user: { id: userId, email: profile.email }, profile, organization, memberRole } as OrgContext;
  });
}

let business: OrgContext;
let recipient: OrgContext;
let adminCtx: AppContext;
let listingId: string;

beforeAll(async () => {
  const bu = await createUser("svc-business");
  const bo = await createOrg(bu, "business", { timezone: "Europe/London" });
  const ru = await createUser("svc-recipient");
  const ro = await createOrg(ru, "recipient", { latitude: 51.52, longitude: -0.12, timezone: "Europe/London" });
  await verifyOrg(bo);
  await verifyOrg(ro);
  business = await contextFor(bu);
  recipient = await contextFor(ru);
  const au = await createUser("svc-admin");
  await makeAdmin(au);
  adminCtx = { user: { id: au, email: "admin@test" }, profile: { id: au, email: "admin@test", fullName: "Admin", isPlatformAdmin: true }, organization: null, memberRole: null };
});

afterAll(async () => {
  await getSql().end({ timeout: 5 });
});

const tz = "Europe/London";

describe("listings and matching services", () => {
  it("creates and publishes a listing using organization-local times", async () => {
    const now = new Date();
    const input = listingSchema.parse({
      title: "Roasted vegetable trays",
      category: "prepared_meals",
      quantity: "12",
      unit: "kg",
      availableFrom: utcToLocalInput(new Date(now.getTime() - 30 * 60_000), tz),
      collectionDeadline: utcToLocalInput(new Date(now.getTime() + 8 * 3_600_000), tz),
      storageRequirement: "refrigerated",
      dietaryTags: ["vegetarian"],
      allergens: ["celery"],
      allergensConfirmed: true,
      pickupAddress: "1 Test Street, London",
      pickupLatitude: "51.5074",
      pickupLongitude: "-0.1278",
      safetyAttestation: true,
      publish: true,
    });
    const result = await createListing(business, input);
    expect(result.published).toBe(true);
    listingId = result.id;
    const detail = await getOwnListing(business, listingId);
    expect(detail?.listing.status).toBe("available");
    expect(Math.abs(detail!.listing.collectionDeadline.getTime() - (now.getTime() + 8 * 3_600_000))).toBeLessThan(61_000);
    const list = await listOwnListings(business, { status: "open" });
    expect(list.items.map((i) => i.id)).toContain(listingId);
  });

  it("ranks recipients for the listing and persists a snapshot", async () => {
    const { results } = await rankRecipientsForListing(business, listingId);
    const mine = results.find((r) => r.recipientId === recipient.organization.id);
    expect(mine?.eligible).toBe(true);
    expect(mine?.score).toBeGreaterThan(0);
    expect(mine?.distanceKm).not.toBeNull();
  });

  it("lets the recipient discover and rank open listings", async () => {
    const open = await listOpenListings(recipient);
    expect(open.map((l) => l.id)).toContain(listingId);
    const { results } = await rankListingsForMe(recipient, { compatibility: "eligible" });
    expect(results.some((r) => r.listing.id === listingId)).toBe(true);
    const detail = await getRecipientListing(recipient, listingId);
    expect(detail?.businessName).toBe(business.organization.name);
  });
});

describe("donation workflow through services", () => {
  let donationId: string;
  it("offer → accept → schedule → confirm by both", async () => {
    await donations.createOffer(business, { listingId, recipientId: recipient.organization.id, quantity: 12, message: "Ready at 5pm" });
    const offers = await donations.listOffers(recipient, { status: "pending" });
    expect(offers).toHaveLength(1);
    expect(offers[0].counterpartyName).toBe(business.organization.name);
    donationId = (await donations.respondToOffer(recipient, { offerId: offers[0].id, accept: true }))!;
    const pickup = utcToLocalInput(new Date(Date.now() + 2 * 3_600_000), recipient.organization.timezone);
    await donations.schedulePickup(recipient, { donationId, pickupAt: pickup });
    expect(await donations.confirmHandover(recipient, { donationId, quantity: 11.5 })).toBe("handover_pending");
    const detail = await donations.getDonationDetail(business, donationId);
    expect(detail?.actions.canConfirmHandover).toBe(true);
    expect(detail?.business.name).toBe(business.organization.name);
    expect(await donations.confirmHandover(business, { donationId, quantity: 12 })).toBe("completed");
    const list = await donations.listDonations(recipient, { status: "completed" });
    expect(list[0]).toMatchObject({ id: donationId, verifiedQuantity: 11.5 });
  });

  it("feeds verified impact into analytics and overviews", async () => {
    const range = resolveRange("30d", tz);
    const a = await businessAnalytics(business, range);
    expect(a.kpis.redistributed.kg).toBe(11.5);
    expect(a.kpis.listed.kg).toBe(12);
    expect(a.kpis.accepted.kg).toBe(12);
    expect(a.donations.completed).toBe(1);
    expect(a.daily.length).toBe(30);
    expect(a.matching.offers.sent).toBe(1);
    const r = await recipientAnalytics(recipient, range);
    expect(r.received.kg).toBe(11.5);
    const p = await platformAnalytics(adminCtx, range);
    expect(p.impact.kg).toBeGreaterThanOrEqual(11.5);
    const bo = await businessOverview(business);
    expect(bo.redistributedMonth.kg).toBeGreaterThanOrEqual(11.5);
    const ro = await recipientOverview(recipient);
    expect(ro.completed).toBe(1);
  });

  it("creates and reads notifications", async () => {
    const items = await listNotifications(business.user.id);
    expect(items.length).toBeGreaterThan(0);
    const before = await unreadCount(business.user.id);
    await markNotificationsRead(business.user.id, "all");
    expect(await unreadCount(business.user.id)).toBe(0);
    expect(before).toBeGreaterThan(0);
  });
});

describe("waste logs", () => {
  it("records, edits with audit history and reports by period", async () => {
    const today = localDateString(new Date(), tz);
    const id = await createWasteLog(business, wasteLogSchema.parse({
      loggedOn: today, foodItem: "Rice", category: "prepared_meals", quantityPrepared: 10, quantityServed: 6, quantityDiscarded: 3, unit: "kg", reason: "overproduction",
    }));
    await updateWasteLog(business, id, wasteLogSchema.parse({
      loggedOn: today, foodItem: "Rice", category: "prepared_meals", quantityPrepared: 10, quantityServed: 6, quantityDiscarded: 4, unit: "kg", reason: "overproduction",
    }));
    const history = await wasteLogHistory(business, id);
    expect(history.map((h) => h.action)).toEqual(["waste_logs.insert", "waste_logs.update"]);
    expect(history[1].oldData).toMatchObject({ quantityDiscarded: 3 });
    const list = await listWasteLogs(business);
    expect(list.items[0]).toMatchObject({ id, edited: true });
    for (const g of ["day", "week", "month"] as const) {
      const report = await wasteReport(business, g, addDays(today, -30), today);
      expect(report.buckets.reduce((a, b) => a + b.kg, 0)).toBe(4);
    }
  });
});

describe("demand data, forecasting and the analyst", () => {
  it("imports a CSV and reports invalid rows", async () => {
    const today = localDateString(new Date(), tz);
    const csv = ["date,menu_item,quantity_prepared,quantity_served,unit", `${addDays(today, -1)},Soup,10,8,kg`, `${addDays(today, -2)},Soup,10,12,kg`].join("\n");
    const summary = await importDemandCsv(business, csv, "demand.csv");
    expect(summary.imported).toBe(1);
    expect(summary.rejected).toBe(1);
    expect(summary.errors[0]).toMatchObject({ row: 2, column: "quantity_served" });
  });

  it("loads the synthetic dataset, labelled as synthetic", async () => {
    const loaded = await loadSyntheticDemo(business);
    expect(loaded).toEqual({ rows: 630, skipped: 0 });
    const summary = await demandSummary(business);
    expect(summary.syntheticRows).toBe(630);
    const obs = await observationsForModel(business);
    expect(obs.filter((o) => o.isSynthetic)).toHaveLength(630);
  });

  it("falls back to a transparent baseline when the ML service is unavailable", async () => {
    const result = await runForecast(business, { horizonDays: 3, serviceLevel: 0.8 });
    expect(result.engine).toBe("fallback_baseline");
    const dash = await getForecastDashboard(business);
    expect(dash.latest?.engine).toBe("fallback_baseline");
    expect(dash.latest?.isSyntheticData).toBe(true);
    expect(dash.forecasts.length).toBeGreaterThan(0);
    expect(dash.evaluations[0]?.algorithm).toBe("historical_average");
  });

  it("answers every allowlisted analyst tool from organization data", async () => {
    for (const tool of TOOLS) {
      const ctx = tool.roles.includes("business") ? business : recipient;
      const today = localDateString(new Date(), tz);
      const result = await tool.run(ctx, { from: addDays(today, -30), to: today, hours: 48, date: addDays(today, 1) });
      expect(typeof result.summary).toBe("string");
      expect(result.summary.length).toBeGreaterThan(10);
    }
  });

  it("routes the example questions to tools", () => {
    const today = "2026-11-25";
    expect(routeQuestion("Which food categories have the highest recorded waste?", "business", today)?.tool).toBe("waste_by_category");
    expect(routeQuestion("What was our total confirmed redistribution this month?", "business", today)).toMatchObject({ tool: "redistribution_summary", input: { from: "2026-11-01", to: today } });
    expect(routeQuestion("Which weekdays have the greatest surplus?", "business", today)?.tool).toBe("surplus_by_weekday");
    expect(routeQuestion("Which donations are approaching their collection deadline?", "business", today)?.tool).toBe("upcoming_deadlines");
    expect(routeQuestion("What is our forecast for tomorrow?", "business", today)).toMatchObject({ tool: "forecast_for_date", input: { date: "2026-11-26" } });
    expect(routeQuestion("Which listings are not yet matched?", "business", today)?.tool).toBe("unmatched_listings");
    expect(routeQuestion("What operational changes could reduce recurring overproduction?", "business", today)?.tool).toBe("overproduction_insights");
    expect(routeQuestion("Tell me a joke", "business", today)).toBeNull();
  });
});

describe("administration and settings", () => {
  it("runs admin queries and maintenance", async () => {
    const orgs = await admin.listOrganizations(adminCtx, { status: "all" });
    expect(orgs.total).toBeGreaterThan(1);
    expect((await admin.listAllListings(adminCtx, {})).total).toBeGreaterThan(0);
    expect((await admin.listAllDonations(adminCtx, {})).total).toBeGreaterThan(0);
    expect((await admin.listAuditLogs(adminCtx, {})).total).toBeGreaterThan(0);
    await admin.suspiciousActivity(adminCtx);
    await admin.listReports(adminCtx, {});
    const settings = await admin.getPlatformSettings(adminCtx);
    expect(settings.weights.capacity).toBe(0.3);
    await admin.updateSetting(adminCtx, "match_weights", { capacity: 0.4, urgency: 0.2, distance: 0.2, category: 0.1, handling: 0.1 });
    expect((await admin.getPlatformSettings(adminCtx)).weights.capacity).toBe(0.4);
    await expect(admin.updateSetting(adminCtx, "match_weights", { capacity: 0.9, urgency: 0.2, distance: 0.2, category: 0.1, handling: 0.1 })).rejects.toMatchObject({ code: "invalid_input" });
    await admin.updateSetting(adminCtx, "match_weights", { capacity: 0.3, urgency: 0.25, distance: 0.2, category: 0.15, handling: 0.1 });
    const detail = await admin.getOrganizationForAdmin(adminCtx, business.organization.id);
    expect(detail?.history.length).toBeGreaterThan(0);
    await runMaintenance();
  });

  it("loads organization settings for both roles", async () => {
    const b = await getOrganizationSettings(business);
    expect(b.org.kind).toBe("business");
    const r = await getOrganizationSettings(recipient);
    expect(r.capabilities?.pickupStart).toBe("00:00");
  });
});
