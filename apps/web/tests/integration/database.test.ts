import { afterAll, describe, expect, it } from "vitest";
import { getSql, withSystem, withUser } from "@/lib/db";
import { DONATION_TRANSITIONS } from "@/lib/domain/donation-lifecycle";
import { LISTING_TRANSITIONS } from "@/lib/domain/listing-lifecycle";
import { DomainError } from "@/lib/errors";
import {
  createListing,
  createOrg,
  createUser,
  defaultCapabilities,
  listingStatus,
  makeAdmin,
  setupPair,
  verifyOrg,
} from "./helpers";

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

describe("schema ↔ application parity", () => {
  it("listing lifecycle in TypeScript matches the database transition table", async () => {
    const rows = await withSystem((tx) => tx<{ fromStatus: string; toStatus: string }[]>`
      select from_status, to_status from private.listing_status_transitions`);
    const db = rows.map((r) => `${r.fromStatus}->${r.toStatus}`).sort();
    const ts = Object.entries(LISTING_TRANSITIONS).flatMap(([from, tos]) => tos.map((to) => `${from}->${to}`)).sort();
    expect(ts).toEqual(db);
  });

  it("donation lifecycle in TypeScript matches the database transition table", async () => {
    const rows = await withSystem((tx) => tx<{ fromStatus: string; toStatus: string }[]>`
      select from_status, to_status from private.donation_status_transitions`);
    const db = rows.map((r) => `${r.fromStatus}->${r.toStatus}`).sort();
    const ts = Object.entries(DONATION_TRANSITIONS).flatMap(([from, tos]) => tos.map((to) => `${from}->${to}`)).sort();
    expect(ts).toEqual(db);
  });

  it("every public table has row level security enabled", async () => {
    const rows = await withSystem((tx) => tx<{ relname: string }[]>`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
    expect(rows.map((r) => r.relname)).toEqual([]);
  });
});

describe("organizations and authorization", () => {
  it("creates a profile for new auth users and an organization with the creator as owner", async () => {
    const user = await createUser("owner");
    const org = await createOrg(user, "recipient");
    const ctx = await withUser(user, async (tx) => {
      const [p] = await tx`select id from public.profiles where id = ${user}`;
      const [m] = await tx<{ role: string; status: string; kind: string }[]>`
        select m.role, o.status, o.kind from public.organization_members m
        join public.organizations o on o.id = m.organization_id where m.user_id = ${user}`;
      const [caps] = await tx`select * from public.recipient_capabilities where organization_id = ${org}`;
      return { p, m, caps };
    });
    expect(ctx.p).toBeDefined();
    expect(ctx.m).toMatchObject({ role: "owner", status: "pending", kind: "recipient" });
    expect(ctx.caps).toBeDefined();
  });

  it("prevents a user from joining a second organization", async () => {
    const user = await createUser("double");
    await createOrg(user, "business");
    await expectDomainError(createOrg(user, "recipient"), "already_member");
  });

  it("prevents users from escalating to administrator", async () => {
    const user = await createUser("escalate");
    await expectDomainError(
      withUser(user, (tx) => tx`update public.profiles set is_platform_admin = true where id = ${user}`),
      "not_authorized",
    );
  });

  it("prevents members from changing their organization's verification status or role", async () => {
    const user = await createUser("selfverify");
    const org = await createOrg(user, "business");
    await expectDomainError(
      withUser(user, (tx) => tx`update public.organizations set status = 'verified' where id = ${org}`),
      "not_authorized",
    );
    await expectDomainError(
      withUser(user, (tx) => tx`update public.organizations set kind = 'recipient' where id = ${org}`),
      "not_authorized",
    );
    // Permitted columns can still be edited.
    await withUser(user, (tx) => tx`update public.organizations set description = 'Updated' where id = ${org}`);
  });

  it("isolates private operational records between businesses", async () => {
    const a = await createUser("biz-a");
    const orgA = await createOrg(a, "business");
    const b = await createUser("biz-b");
    await createOrg(b, "business");
    await withUser(a, (tx) => tx`
      insert into public.waste_logs (organization_id, logged_on, food_item, category, quantity_discarded, unit, reason, created_by, updated_by)
      values (${orgA}, current_date, 'Rice', 'prepared_meals', 3, 'kg', 'overproduction', ${a}, ${a})`);
    const seenByA = await withUser(a, (tx) => tx`select id from public.waste_logs`);
    const seenByB = await withUser(b, (tx) => tx`select id from public.waste_logs`);
    expect(seenByA).toHaveLength(1);
    expect(seenByB).toHaveLength(0);
    // B cannot write into A's organization either.
    await expectDomainError(
      withUser(b, (tx) => tx`
        insert into public.waste_logs (organization_id, logged_on, food_item, category, quantity_discarded, unit, reason, created_by, updated_by)
        values (${orgA}, current_date, 'Rice', 'prepared_meals', 3, 'kg', 'overproduction', ${b}, ${b})`),
      "not_authorized",
    );
  });

  it("prevents one organization from modifying another's listing (IDOR)", async () => {
    const { businessUser, businessOrg } = await setupPair();
    const listing = await createListing(businessUser, businessOrg);
    const other = await createUser("intruder");
    await createOrg(other, "business");
    const result = await withUser(other, (tx) => tx`update public.food_listings set title = 'Hijacked' where id = ${listing} returning id`);
    expect(result).toHaveLength(0);
    const recipientUser = await createUser("rcp");
    const rOrg = await createOrg(recipientUser, "recipient");
    await verifyOrg(rOrg);
    const asRecipient = await withUser(recipientUser, (tx) => tx`update public.food_listings set quantity = 1 where id = ${listing} returning id`);
    expect(asRecipient).toHaveLength(0);
  });

  it("denies the anonymous role access to operational tables", async () => {
    await expect(
      getSql().begin(async (tx) => {
        await tx`select set_config('role', 'anon', true)`;
        await tx`select * from public.food_listings`;
      }),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("restricts administration functions to platform administrators", async () => {
    const user = await createUser("notadmin");
    const org = await createOrg(user, "business");
    await expectDomainError(
      withUser(user, (tx) => tx`select api.admin_set_organization_status(${org}, 'verified', null)`),
      "not_authorized",
    );
    const admin = await createUser("admin");
    await makeAdmin(admin);
    await withUser(admin, (tx) => tx`select api.admin_set_organization_status(${org}, 'verified', 'Checked registration')`);
    const [row] = await withSystem((tx) => tx<{ status: string }[]>`select status from public.organizations where id = ${org}`);
    expect(row.status).toBe("verified");
    const history = await withSystem((tx) => tx`select action from public.organization_verification where organization_id = ${org} order by created_at`);
    expect(history.map((h) => h.action)).toEqual(["submitted", "verified"]);
  });
});

describe("listing lifecycle", () => {
  it("only lets verified businesses publish, and only verified recipients discover listings", async () => {
    const user = await createUser("pending-biz");
    const org = await createOrg(user, "business");
    const draft = await createListing(user, org, {}, false);
    await expectDomainError(withUser(user, (tx) => tx`select api.publish_listing(${draft})`), "organization_not_verified");
    await verifyOrg(org);
    await withUser(user, (tx) => tx`select api.publish_listing(${draft})`);
    expect(await listingStatus(draft)).toBe("available");

    const pendingRecipient = await createUser("pending-rcp");
    await createOrg(pendingRecipient, "recipient");
    const hidden = await withUser(pendingRecipient, (tx) => tx`select id from public.food_listings where id = ${draft}`);
    expect(hidden).toHaveLength(0);

    const verifiedRecipient = await createUser("verified-rcp");
    const vOrg = await createOrg(verifiedRecipient, "recipient");
    await verifyOrg(vOrg);
    const visible = await withUser(verifiedRecipient, (tx) => tx`select id from public.food_listings where id = ${draft}`);
    expect(visible).toHaveLength(1);
  });

  it("requires allergen confirmation and the handling attestation before publishing", async () => {
    const { businessUser, businessOrg } = await setupPair();
    const listing = await createListing(businessUser, businessOrg, { allergens_confirmed: false }, false);
    await expectDomainError(withUser(businessUser, (tx) => tx`select api.publish_listing(${listing})`), "allergens_unconfirmed");
  });

  it("records an auditable status history", async () => {
    const { businessUser, businessOrg } = await setupPair();
    const listing = await createListing(businessUser, businessOrg);
    await withUser(businessUser, (tx) => tx`select api.cancel_listing(${listing}, 'Used internally')`);
    const history = await withUser(businessUser, (tx) => tx<{ fromStatus: string | null; toStatus: string }[]>`
      select from_status, to_status from public.listing_status_history where listing_id = ${listing} order by id`);
    expect(history.map((h) => `${h.fromStatus ?? "∅"}→${h.toStatus}`)).toEqual(["∅→draft", "draft→available", "available→cancelled"]);
    const audit = await withUser(businessUser, (tx) => tx`select id from public.audit_logs where entity_id = ${listing}`);
    expect(audit.length).toBeGreaterThan(0);
  });

  it("blocks content edits once recipients are engaged", async () => {
    const { businessUser, businessOrg, recipientUser } = await setupPair();
    const listing = await createListing(businessUser, businessOrg);
    await withUser(recipientUser, (tx) => tx`select api.create_request(${listing}, 5, null, null)`);
    expect(await listingStatus(listing)).toBe("reserved");
    await expectDomainError(
      withUser(businessUser, (tx) => tx`update public.food_listings set quantity = 99 where id = ${listing}`),
      "listing_locked",
    );
  });
});

describe("offers, acceptance and concurrency", () => {
  it("runs the offer → accept → schedule → dual confirmation → impact flow", async () => {
    const { businessUser, businessOrg, recipientUser, recipientOrg } = await setupPair();
    const listing = await createListing(businessUser, businessOrg);

    const offerId = await withUser(businessUser, async (tx) => {
      const [r] = await tx<{ id: string }[]>`select api.create_offer(${listing}, ${recipientOrg}, 20, 'Fresh today', 0.91) as id`;
      return r.id;
    });
    expect(await listingStatus(listing)).toBe("reserved");

    // The business cannot accept its own offer.
    await expectDomainError(withUser(businessUser, (tx) => tx`select api.respond_to_offer(${offerId}, true, null, null)`), "not_authorized");

    const donationId = await withUser(recipientUser, async (tx) => {
      const [r] = await tx<{ id: string }[]>`select api.respond_to_offer(${offerId}, true, null, 'Thank you') as id`;
      return r.id;
    });
    expect(await listingStatus(listing)).toBe("accepted");

    // Handover cannot be confirmed before the pickup is scheduled.
    await expectDomainError(withUser(recipientUser, (tx) => tx`select api.confirm_handover(${donationId}, 20, null)`), "invalid_transition");

    const pickupAt = new Date(Date.now() + 2 * 3_600_000);
    await withUser(recipientUser, (tx) => tx`select api.schedule_pickup(${donationId}, ${pickupAt}, 'Van arriving')`);
    expect(await listingStatus(listing)).toBe("pickup_scheduled");

    const first = await withUser(recipientUser, async (tx) => (await tx<{ s: string }[]>`select api.confirm_handover(${donationId}, 18, 'Two trays short') as s`)[0].s);
    expect(first).toBe("handover_pending");
    expect(await listingStatus(listing)).toBe("handover_pending");

    // Nothing is counted as redistributed until both parties confirm.
    const before = await withSystem((tx) => tx`select id from public.impact_records where donation_id = ${donationId}`);
    expect(before).toHaveLength(0);

    await expectDomainError(withUser(recipientUser, (tx) => tx`select api.confirm_handover(${donationId}, 18, null)`), "already_confirmed");

    const second = await withUser(businessUser, async (tx) => (await tx<{ s: string }[]>`select api.confirm_handover(${donationId}, 20, null) as s`)[0].s);
    expect(second).toBe("completed");
    expect(await listingStatus(listing)).toBe("completed");

    const impact = await withUser(businessUser, (tx) => tx<{ quantityRedistributed: number; quantityKg: number; discrepancy: number }[]>`
      select quantity_redistributed, quantity_kg, discrepancy from public.impact_records where donation_id = ${donationId}`);
    expect(impact).toEqual([{ quantityRedistributed: 18, quantityKg: 18, discrepancy: 2 }]);

    // Recipient sees the same impact record; notifications were created for both sides.
    const recipientView = await withUser(recipientUser, (tx) => tx`select id from public.impact_records where donation_id = ${donationId}`);
    expect(recipientView).toHaveLength(1);
    const notes = await withUser(businessUser, (tx) => tx<{ type: string }[]>`select type from public.notifications`);
    expect(notes.map((n) => n.type)).toEqual(expect.arrayContaining(["offer_accepted", "pickup_scheduled", "handover_confirmed", "donation_completed"]));
  });

  it("allows only one of two simultaneous acceptances of the same food", async () => {
    const { businessUser, businessOrg } = await setupPair();
    const listing = await createListing(businessUser, businessOrg, { quantity: 10 });
    const recipients = await Promise.all(
      [1, 2].map(async () => {
        const u = await createUser("racer");
        const o = await createOrg(u, "recipient");
        await verifyOrg(o);
        return { u, o };
      }),
    );
    const requestIds = await Promise.all(
      recipients.map(({ u }) =>
        withUser(u, async (tx) => (await tx<{ id: string }[]>`select api.create_request(${listing}, 10, null, null) as id`)[0].id),
      ),
    );
    const outcomes = await Promise.allSettled(
      requestIds.map((id) => withUser(businessUser, (tx) => tx`select api.respond_to_offer(${id}, true, null, null)`)),
    );
    expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    const failure = outcomes.find((o) => o.status === "rejected") as PromiseRejectedResult;
    expect((failure.reason as DomainError).code).toMatch(/listing_not_available|offer_not_pending/);
    const donations = await withSystem((tx) => tx`select id from public.donations where listing_id = ${listing}`);
    expect(donations).toHaveLength(1);
  });

  it("splits the remainder of a partial acceptance into a new available listing", async () => {
    const { businessUser, businessOrg, recipientUser } = await setupPair();
    const listing = await createListing(businessUser, businessOrg, { quantity: 30 });
    const requestId = await withUser(recipientUser, async (tx) => (await tx<{ id: string }[]>`select api.create_request(${listing}, 30, null, null) as id`)[0].id);
    await withUser(businessUser, (tx) => tx`select api.respond_to_offer(${requestId}, true, 12, null)`);
    const rows = await withSystem((tx) => tx<{ id: string; quantity: number; status: string; parentListingId: string | null }[]>`
      select id, quantity, status, parent_listing_id from public.food_listings where id = ${listing} or parent_listing_id = ${listing} order by created_at`);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: listing, quantity: 12, status: "accepted" });
    expect(rows[1]).toMatchObject({ quantity: 18, status: "available", parentListingId: listing });
  });

  it("rejects ineligible recipients at the database level", async () => {
    const { businessUser, businessOrg } = await setupPair();
    const listing = await createListing(businessUser, businessOrg, { allergens: ["peanuts"] });
    const u = await createUser("allergic");
    const o = await createOrg(u, "recipient", { capabilities: { ...defaultCapabilities, excluded_allergens: ["peanuts"] } });
    await verifyOrg(o);
    await expectDomainError(withUser(businessUser, (tx) => tx`select api.create_offer(${listing}, ${o}, 5, null, null)`), /recipient_not_eligible.*peanuts/);
    await expectDomainError(withUser(u, (tx) => tx`select api.create_request(${listing}, 5, null, null)`), "recipient_not_eligible");
  });

  it("returns a reserved listing to available when the only request is declined", async () => {
    const { businessUser, businessOrg, recipientUser } = await setupPair();
    const listing = await createListing(businessUser, businessOrg);
    const requestId = await withUser(recipientUser, async (tx) => (await tx<{ id: string }[]>`select api.create_request(${listing}, 5, null, null) as id`)[0].id);
    await withUser(businessUser, (tx) => tx`select api.respond_to_offer(${requestId}, false, null, 'Already promised')`);
    expect(await listingStatus(listing)).toBe("available");
  });

  it("cancelling a donation before pickup returns the food to available", async () => {
    const { businessUser, businessOrg, recipientUser } = await setupPair();
    const listing = await createListing(businessUser, businessOrg);
    const requestId = await withUser(recipientUser, async (tx) => (await tx<{ id: string }[]>`select api.create_request(${listing}, 20, null, null) as id`)[0].id);
    const donationId = await withUser(businessUser, async (tx) => (await tx<{ id: string }[]>`select api.respond_to_offer(${requestId}, true, null, null) as id`)[0].id);
    await withUser(recipientUser, (tx) => tx`select api.cancel_donation(${donationId}, 'Van broke down')`);
    expect(await listingStatus(listing)).toBe("available");
  });
});

describe("expiry", () => {
  it("refuses acceptance after the deadline and expires stale listings and offers", async () => {
    const { businessUser, businessOrg, recipientUser } = await setupPair();
    const listing = await createListing(businessUser, businessOrg);
    const requestId = await withUser(recipientUser, async (tx) => (await tx<{ id: string }[]>`select api.create_request(${listing}, 5, null, null) as id`)[0].id);
    // Move the deadline into the past (simulating time passing).
    await withSystem((tx) => tx`
      update public.food_listings set available_from = now() - interval '3 hours', collection_deadline = now() - interval '1 minute' where id = ${listing}`);
    await expectDomainError(withUser(businessUser, (tx) => tx`select api.respond_to_offer(${requestId}, true, null, null)`), /deadline_passed|offer_expired/);
    const result = await withSystem(async (tx) => (await tx<{ r: { expiredListings: number } }[]>`select private.run_maintenance() as r`)[0].r);
    expect(result.expiredListings).toBeGreaterThanOrEqual(1);
    expect(await listingStatus(listing)).toBe("expired");
    const [offer] = await withSystem((tx) => tx<{ status: string }[]>`select status from public.donation_offers where id = ${requestId}`);
    expect(offer.status).toBe("expired");
  });

  it("enforces donation transitions even for privileged connections", async () => {
    const { businessUser, businessOrg, recipientUser } = await setupPair();
    const listing = await createListing(businessUser, businessOrg);
    const requestId = await withUser(recipientUser, async (tx) => (await tx<{ id: string }[]>`select api.create_request(${listing}, 20, null, null) as id`)[0].id);
    const donationId = await withUser(businessUser, async (tx) => (await tx<{ id: string }[]>`select api.respond_to_offer(${requestId}, true, null, null) as id`)[0].id);
    await expectDomainError(
      withSystem((tx) => tx`update public.donations set status = 'completed', completed_at = now() where id = ${donationId}`),
      "invalid_transition",
    );
    // End users have no write access to donations at all.
    await expectDomainError(
      withUser(recipientUser, (tx) => tx`update public.donations set status = 'cancelled' where id = ${donationId}`),
      "not_authorized",
    );
  });
});
