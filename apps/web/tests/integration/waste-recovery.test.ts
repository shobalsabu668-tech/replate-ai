import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppContext } from "@/lib/auth";
import type { OrgContext } from "@/lib/auth/guards";
import { getSql, withSystem, withUser } from "@/lib/db";
import { DISPOSAL_ROUTE_VALUES } from "@/lib/domain/constants";
import { addDays, localDateString } from "@/lib/domain/time";
import { wasteLogSchema } from "@/lib/validation";
import { businessAnalytics, resolveRange } from "@/services/analytics";
import { routeQuestion } from "@/services/assistant/deterministic";
import { TOOL_LABELS } from "@/services/assistant/labels";
import { TOOLS } from "@/services/assistant/tools";
import { createWasteLog, listWasteLogs, updateWasteLog, wasteLogHistory, wasteReport } from "@/services/waste";
import { createOrg, createUser, verifyOrg } from "./helpers";

/** Where discarded food went (migration 1000): schema, permissions, reports, analytics and the analyst. */

const tz = "Europe/London";
let business: OrgContext;
let other: OrgContext;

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

const log = (loggedOn: string, quantityDiscarded: number, disposalRoute: string | undefined, unit = "kg") =>
  wasteLogSchema.parse({ loggedOn, foodItem: "Rice", category: "prepared_meals", quantityDiscarded, unit, reason: "overproduction", disposalRoute });

beforeAll(async () => {
  const bu = await createUser("waste-business");
  const bo = await createOrg(bu, "business", { timezone: tz });
  await verifyOrg(bo);
  business = await contextFor(bu);
  const ou = await createUser("waste-other");
  const oo = await createOrg(ou, "business", { timezone: tz });
  await verifyOrg(oo);
  other = await contextFor(ou);
});

afterAll(async () => {
  await getSql().end({ timeout: 5 });
});

describe("waste destinations", () => {
  it("accepts exactly the application's destinations (schema parity) and defaults to not recorded", async () => {
    const [constraint] = await withSystem((tx) => tx<{ def: string }[]>`
      select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'waste_logs_disposal_route'`);
    const dbValues = [...constraint.def.matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1]).sort();
    expect(dbValues).toEqual([...DISPOSAL_ROUTE_VALUES].sort());

    const today = localDateString(new Date(), tz);
    const id = await withUser(business.user.id, async (tx) => (await tx<{ id: string }[]>`
      insert into public.waste_logs (organization_id, logged_on, food_item, category, quantity_discarded, unit, reason, created_by, updated_by)
      values (${business.organization.id}, ${today}, 'Soup', 'prepared_meals', 1, 'kg', 'spoilage', ${business.user.id}, ${business.user.id})
      returning id`)[0].id);
    const [row] = await withSystem((tx) => tx<{ disposalRoute: string }[]>`select disposal_route from public.waste_logs where id = ${id}`);
    expect(row.disposalRoute).toBe("not_recorded");

    await expect(withUser(business.user.id, (tx) => tx`update public.waste_logs set disposal_route = 'river' where id = ${id}`)).rejects.toThrow(/outside the allowed range/);
  });

  it("lets members set and change the destination of their own logs only, with the change audited", async () => {
    const today = localDateString(new Date(), tz);
    const id = await createWasteLog(business, log(today, 2, "landfill"));
    await updateWasteLog(business, id, log(today, 2, "compost"));
    const history = await wasteLogHistory(business, id);
    expect(history[1].oldData).toMatchObject({ disposalRoute: "landfill" });
    expect(history[1].newData).toMatchObject({ disposalRoute: "compost" });
    expect((await listWasteLogs(business)).items.find((w) => w.id === id)?.disposalRoute).toBe("compost");

    // Another business can neither see nor change it (RLS).
    const changed = await withUser(other.user.id, (tx) => tx`update public.waste_logs set disposal_route = 'sewer' where id = ${id} returning id`);
    expect(changed).toHaveLength(0);
    await expect(updateWasteLog(other, id, log(today, 2, "sewer"))).rejects.toThrow(/not found/i);
  });

  it("reports destinations in hierarchy order and a diversion rate that ignores unknown destinations", async () => {
    const day = addDays(localDateString(new Date(), tz), -3);
    for (const [qty, route] of [[4, "compost"], [2, "anaerobic_digestion"], [3, "landfill"], [1, "incineration"], [10, undefined]] as const) {
      await createWasteLog(business, log(day, qty, route));
    }
    await createWasteLog(business, log(day, 40, "compost", "portions"));
    const report = await wasteReport(business, "day", day, day);
    expect(report.byRoute.map((r) => r.route)).toEqual([...DISPOSAL_ROUTE_VALUES]);
    expect(report.byRoute.find((r) => r.route === "compost")).toMatchObject({ kg: 4, portions: 40, logs: 2 });
    expect(report.diversion.diverted.kg).toBe(6);
    expect(report.diversion.disposed.kg).toBe(4);
    expect(report.diversion.unknown.kg).toBe(10);
    expect(report.diversion.rateKg).toBeCloseTo(0.6);
    expect(report.diversion.ratePortions).toBe(1);

    // Business analytics carry the same split for the food recovery hierarchy.
    const analytics = await businessAnalytics(business, resolveRange("custom", tz, { from: day, to: day }));
    expect(analytics.diversion.rateKg).toBeCloseTo(0.6);
    expect(analytics.diversion.unknown.logs).toBe(1);
  });

  it("lets the analyst answer where waste went, from the organization's own logs", async () => {
    const today = localDateString(new Date(), tz);
    const intent = routeQuestion("How much of our waste was kept out of landfill?", "business", today);
    expect(intent?.tool).toBe("waste_destinations");
    expect(routeQuestion("Where did our food waste go last month?", "business", today)?.tool).toBe("waste_destinations");
    const range = { from: addDays(today, -7), to: today };
    const destinations = await TOOLS.find((t) => t.name === "waste_destinations")!.run(business, range);
    // This file's logs so far: compost 2 kg (edited from landfill) + 4 kg + 40 portions, digestion 2 kg,
    // landfill 3 kg, incineration 1 kg, and 1 kg + 10 kg with no destination: 8 logs in all.
    expect(destinations.summary).toBe(
      `Between ${range.from} and ${range.to}, 67% of recorded waste with a known destination was kept out of disposal by weight (100% of portions). ` +
        "Diverted: compost 6 kg · 40 portions, anaerobic digestion 2 kg. Disposed of: incineration 1 kg, landfill / general waste 3 kg. " +
        "2 of 8 logs have no recorded destination and are left out.",
    );
    expect(destinations.recordCount).toBe(8);
    const byCategory = await TOOLS.find((t) => t.name === "waste_by_category")!.run(business, range);
    expect(byCategory.summary).toMatch(/Diverted from disposal \(animal feed, compost, anaerobic digestion\): 67% of kg, 100% of portions\./);
    // Every tool has a readable name for the sources line.
    expect(TOOLS.filter((t) => !TOOL_LABELS[t.name]).map((t) => t.name)).toEqual([]);
    for (const name of ["waste_destinations", "waste_by_category"]) {
      const empty = await TOOLS.find((t) => t.name === name)!.run(other, range);
      expect(empty.summary).toBe(`No waste was recorded between ${range.from} and ${range.to}.`);
    }
  });
});
