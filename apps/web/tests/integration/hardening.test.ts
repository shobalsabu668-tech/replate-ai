import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { AppContext } from "@/lib/auth";
import type { OrgContext } from "@/lib/auth/guards";
import { getSql, withSystem, withUser } from "@/lib/db";
import { addDays, localDateString } from "@/lib/domain/time";
import { DomainError } from "@/lib/errors";
import { importDemandCsv, loadSyntheticDemo, observationsForModel } from "@/services/demand";
import * as donations from "@/services/donations";
import { runForecast } from "@/services/forecasting";
import { updateOrganizationProfile } from "@/services/organizations";
import { createListing, createOrg, createUser, listingStatus, makeAdmin, setupPair, verifyOrg } from "./helpers";

/** Regression tests for the fixes in migration 0900 (review of 28 Nov 2026). */

afterAll(async () => {
  await getSql().end({ timeout: 5 });
});

async function expectDomainError(promise: Promise<unknown>, code: string | RegExp) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    const d = error as DomainError;
    if (typeof code === "string") expect(d.code).toBe(code);
    else expect(`${d.code} ${d.message}`).toMatch(code);
    return d;
  }
  throw new Error(`Expected a DomainError (${String(code)}) but the operation succeeded`);
}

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

const markDemo = (orgId: string) => withSystem((tx) => tx`update public.organizations set is_demo = true where id = ${orgId}`);

/** Move a listing's collection window into the past (simulating time passing). */
const pastDeadline = (listingId: string, interval: string) =>
  withSystem((tx) => tx`
    update public.food_listings
    set available_from = now() - ${interval}::interval - interval '6 hours', collection_deadline = now() - ${interval}::interval
    where id = ${listingId}`);

async function acceptedDonation(qty = 20) {
  const pair = await setupPair();
  const listing = await createListing(pair.businessUser, pair.businessOrg, { quantity: qty });
  const requestId = await withUser(pair.recipientUser, async (tx) => (await tx<{ id: string }[]>`select api.create_request(${listing}, ${qty}, null, null) as id`)[0].id);
  const donationId = await withUser(pair.businessUser, async (tx) => (await tx<{ id: string }[]>`select api.respond_to_offer(${requestId}, true, null, null) as id`)[0].id);
  return { ...pair, listing, donationId };
}

const donationStatus = async (id: string) =>
  (await withSystem((tx) => tx<{ status: string }[]>`select status from public.donations where id = ${id}`))[0].status;

describe("demo isolation", () => {
  it("keeps demo and real organizations apart in discovery, ranking and workflows", async () => {
    const demoBizUser = await createUser("demo-biz");
    const demoBiz = await createOrg(demoBizUser, "business");
    await verifyOrg(demoBiz);
    await markDemo(demoBiz);
    const realRecipientUser = await createUser("real-recipient");
    const realRecipient = await createOrg(realRecipientUser, "recipient");
    await verifyOrg(realRecipient);

    // A listing created by a demo business through the normal path is flagged demo.
    const demoListing = await createListing(demoBizUser, demoBiz);
    const [row] = await withSystem((tx) => tx<{ isDemo: boolean }[]>`select is_demo from public.food_listings where id = ${demoListing}`);
    expect(row.isDemo).toBe(true);

    // The real recipient cannot discover it; the demo business cannot rank the real recipient.
    const visible = await withUser(realRecipientUser, (tx) => tx`select id from public.food_listings where id = ${demoListing}`);
    expect(visible).toHaveLength(0);
    const directory = await withUser(demoBizUser, (tx) => tx`select id from public.recipient_directory where id = ${realRecipient}`);
    expect(directory).toHaveLength(0);

    // And the database refuses cross-boundary offers and requests.
    await expectDomainError(
      withUser(demoBizUser, (tx) => tx`select api.create_offer(${demoListing}, ${realRecipient}, 5, null, null)`),
      /recipient_not_eligible.*Demo organizations/,
    );
    await expectDomainError(
      withUser(realRecipientUser, (tx) => tx`select api.create_request(${demoListing}, 5, null, null)`),
      /recipient_not_eligible|not_found/,
    );
  });
});

describe("receiving capacity and stale donations", () => {
  it("stops counting a donation against capacity once its collection window has closed", async () => {
    const { businessUser, recipientOrg, listing } = await acceptedDonation(100);
    const committed = async () =>
      (await withUser(businessUser, (tx) => tx<{ committedKgToday: number }[]>`
        select committed_kg_today from public.recipient_directory where id = ${recipientOrg}`))[0].committedKgToday;
    expect(await committed()).toBe(100);
    await pastDeadline(listing, "1 hour");
    expect(await committed()).toBe(0);
  });

  it("maintenance closes donations nobody completed", async () => {
    const live = await acceptedDonation();
    await pastDeadline(live.listing, "25 hours");

    const half = await acceptedDonation();
    await withUser(half.recipientUser, (tx) => tx`select api.schedule_pickup(${half.donationId}, ${new Date(Date.now() + 3_600_000)}, null)`);
    await withUser(half.businessUser, (tx) => tx`select api.confirm_handover(${half.donationId}, 20, null)`);
    await pastDeadline(half.listing, "8 days");

    const fresh = await acceptedDonation();
    await pastDeadline(fresh.listing, "2 hours"); // still inside the 24-hour grace period

    const result = await withSystem(async (tx) => (await tx<{ r: { closedDonations: number } }[]>`select private.run_maintenance() as r`)[0].r);
    expect(result.closedDonations).toBeGreaterThanOrEqual(2);
    expect(await donationStatus(live.donationId)).toBe("cancelled");
    expect(await listingStatus(live.listing)).toBe("expired");
    expect(await donationStatus(half.donationId)).toBe("cancelled");
    expect(await listingStatus(half.listing)).toBe("cancelled");
    expect(await donationStatus(fresh.donationId)).toBe("accepted");
    const impact = await withSystem((tx) => tx`select id from public.impact_records where donation_id = ${half.donationId}`);
    expect(impact).toHaveLength(0);
  });

  it("suspending an organization cancels its pending pickups", async () => {
    const { recipientOrg, donationId, listing } = await acceptedDonation();
    const adminUser = await createUser("admin");
    await makeAdmin(adminUser);
    await withUser(adminUser, (tx) => tx`select api.admin_set_organization_status(${recipientOrg}, 'suspended', 'Repeated no-shows')`);
    expect(await donationStatus(donationId)).toBe("cancelled");
    expect(await listingStatus(listing)).toBe("available");
  });

  it("refuses an acceptance that would exceed the recipient's remaining capacity", async () => {
    const { businessUser, businessOrg, recipientUser, recipientOrg } = await setupPair(); // 100 kg per day
    const first = await createListing(businessUser, businessOrg, { quantity: 60 });
    const second = await createListing(businessUser, businessOrg, { quantity: 60 });
    const offer = (listing: string) =>
      withUser(businessUser, async (tx) => (await tx<{ id: string }[]>`select api.create_offer(${listing}, ${recipientOrg}, 60, null, null) as id`)[0].id);
    const [o1, o2] = [await offer(first), await offer(second)];
    const recipient = await contextFor(recipientUser);
    await donations.respondToOffer(recipient, { offerId: o1, accept: true });
    await expectDomainError(donations.respondToOffer(recipient, { offerId: o2, accept: true }), "over_capacity");
    // A partial acceptance within the remaining 40 kg still works.
    const donationId = await donations.respondToOffer(recipient, { offerId: o2, accept: true, quantity: 40 });
    expect(donationId).toBeTruthy();
  });
});

describe("re-verification after identity changes", () => {
  it("returns a verified organization to review when its name or location changes", async () => {
    const { businessUser, businessOrg, recipientUser } = await setupPair();
    const listing = await createListing(businessUser, businessOrg);
    const requestId = await withUser(recipientUser, async (tx) => (await tx<{ id: string }[]>`select api.create_request(${listing}, 5, null, null) as id`)[0].id);
    const ctx = await contextFor(businessUser);
    const profile = {
      name: ctx.organization.name, orgType: "restaurant", description: undefined, contactName: "Test Contact",
      contactEmail: "contact@test.replate", contactPhone: "+44 20 0000 0000", addressLine: "1 Test Street", city: "London",
      postalCode: "E1 6AN", latitude: 51.5074, longitude: -0.1278, timezone: "UTC",
    };

    // Contact details and trivial edits (case, spacing) keep the verification.
    expect(await updateOrganizationProfile(ctx, { ...profile, contactPhone: "+44 20 1111 1111", name: ` ${profile.name.toUpperCase()} ` }))
      .toEqual({ returnedToReview: false });

    // A new name sends it back to review, withdraws pending offers and records why.
    expect(await updateOrganizationProfile(ctx, { ...profile, name: "Totally Different Kitchen" })).toEqual({ returnedToReview: true });
    const [org] = await withSystem((tx) => tx<{ status: string }[]>`select status from public.organizations where id = ${businessOrg}`);
    expect(org.status).toBe("pending");
    const [offer] = await withSystem((tx) => tx<{ status: string }[]>`select status from public.donation_offers where id = ${requestId}`);
    expect(offer.status).toBe("withdrawn");
    const history = await withSystem((tx) => tx<{ action: string }[]>`
      select action from public.organization_verification where organization_id = ${businessOrg} order by created_at desc limit 1`);
    expect(history[0].action).toBe("returned_to_review");
  });

  it("requires an organization type that matches the role", async () => {
    const user = await createUser("type");
    const org = await createOrg(user, "business");
    await expectDomainError(withUser(user, (tx) => tx`update public.organizations set org_type = 'food_bank' where id = ${org}`), "invalid_input");
  });
});

describe("counterparty privacy", () => {
  it("shows names for offers, and full records only once a donation exists", async () => {
    const { businessUser, businessOrg, recipientOrg, recipientUser } = await setupPair();
    const listing = await createListing(businessUser, businessOrg);
    const offerId = await withUser(businessUser, async (tx) => (await tx<{ id: string }[]>`select api.create_offer(${listing}, ${recipientOrg}, 20, null, null) as id`)[0].id);

    const fullBefore = await withUser(businessUser, (tx) => tx`select contact_email from public.organizations where id = ${recipientOrg}`);
    expect(fullBefore).toHaveLength(0);
    const names = await withUser(businessUser, (tx) => tx<{ name: string }[]>`select name from public.organization_names where id = ${recipientOrg}`);
    expect(names).toHaveLength(1);

    await withUser(recipientUser, (tx) => tx`select api.respond_to_offer(${offerId}, true, null, null)`);
    const fullAfter = await withUser(businessUser, (tx) => tx`select contact_email from public.organizations where id = ${recipientOrg}`);
    expect(fullAfter).toHaveLength(1);

    // The anonymous role cannot read the names view.
    await expectDomainError(
      withSystem(async (tx) => {
        await tx`set local role anon`;
        await tx`select * from public.organization_names`;
      }),
      "not_authorized",
    );
  });
});

describe("demand data provenance", () => {
  it("never overwrites real observations with synthetic ones, and relabels real data that replaces synthetic rows", async () => {
    const user = await createUser("provenance");
    const org = await createOrg(user, "business");
    const ctx = await contextFor(user);
    const today = localDateString(new Date(), ctx.organization.timezone);
    const yesterday = addDays(today, -1);

    // A real observation for an item that also appears in the synthetic dataset.
    await importDemandCsv(ctx, ["date,menu_item,quantity_prepared,quantity_served,unit", `${yesterday},Chicken curry,50,49,portions`].join("\n"), "real.csv");
    const loaded = await loadSyntheticDemo(ctx);
    expect(loaded.skipped).toBe(1);
    const [real] = await withSystem((tx) => tx<{ quantityServed: number; isSynthetic: boolean }[]>`
      select quantity_served, is_synthetic from public.demand_observations
      where organization_id = ${org} and observed_on = ${yesterday} and lower(menu_item) = 'chicken curry'`);
    expect(real).toEqual({ quantityServed: 49, isSynthetic: false });

    // Real data replacing a synthetic row is no longer labelled synthetic.
    const summary = await importDemandCsv(ctx, ["date,menu_item,quantity_prepared,quantity_served,unit", `${yesterday},Lentil soup,20,18,kg`].join("\n"), "fix.csv");
    expect(summary.replaced).toBe(1);
    const [fixed] = await withSystem((tx) => tx<{ isSynthetic: boolean; source: string }[]>`
      select is_synthetic, source from public.demand_observations
      where organization_id = ${org} and observed_on = ${yesterday} and lower(menu_item) = 'lentil soup'`);
    expect(fixed).toEqual({ isSynthetic: false, source: "csv" });
  });

  it("treats menu items case-insensitively and forecasts from tomorrow when the data is current", async () => {
    const user = await createUser("forecast-origin");
    await createOrg(user, "business");
    const ctx = await contextFor(user);
    await loadSyntheticDemo(ctx); // ends yesterday
    const today = localDateString(new Date(), ctx.organization.timezone);
    await importDemandCsv(ctx, ["date,menu_item,quantity_prepared,quantity_served,unit", `${today},CHICKEN CURRY,100,90,portions`].join("\n"), "case.csv");
    const items = new Set((await observationsForModel(ctx)).map((o) => o.menuItem));
    expect([...items].filter((i) => i.toLowerCase() === "chicken curry")).toEqual(["CHICKEN CURRY"]);

    await runForecast(ctx, { horizonDays: 1, serviceLevel: 0.8 });
    const targets = await withUser(user, (tx) => tx<{ targetDate: string }[]>`select distinct target_date from public.forecasts`);
    expect(targets.map((t) => t.targetDate)).toEqual([addDays(today, 1)]);
  });
});

describe("listing photos", () => {
  it("allows at most four photos per listing, even under concurrent uploads", async () => {
    const { businessUser, businessOrg } = await setupPair();
    const listing = await createListing(businessUser, businessOrg, {}, false);
    const insert = () =>
      withUser(businessUser, (tx) => tx`
        insert into public.food_images (listing_id, organization_id, storage_path, content_type, size_bytes, uploaded_by)
        values (${listing}, ${businessOrg}, ${`${businessOrg}/${randomUUID()}.jpg`}, 'image/jpeg', 1000, ${businessUser})`);
    await insert();
    await insert();
    await insert();
    const results = await Promise.allSettled([insert(), insert(), insert()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [{ count }] = await withSystem((tx) => tx<{ count: number }[]>`select count(*)::int as count from public.food_images where listing_id = ${listing}`);
    expect(count).toBe(4);
  });
});
