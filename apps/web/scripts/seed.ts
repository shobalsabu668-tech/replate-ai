/**
 * REPLATE AI — demo seed (SYNTHETIC DATA ONLY).
 *
 *   npm run db:seed
 *
 * Creates clearly labelled demo organizations (is_demo = true, names prefixed
 * "Demo"), demo accounts without administrator privileges, synthetic listings,
 * donations, waste logs and demand history. Re-running replaces previous demo
 * data. Never touches non-demo organizations.
 *
 * Works with the local auth adapter (bcrypt into auth.users) and with Supabase
 * (Auth Admin API, requires SUPABASE_URL + SUPABASE_SECRET_KEY).
 */
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { createClient } from "@supabase/supabase-js";
import type { AppContext } from "@/lib/auth";
import type { OrgContext } from "@/lib/auth/guards";
import { getSql, withSystem, withUser, type Tx } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { addDays, localDateString, zonedWallTimeToUtc } from "@/lib/domain/time";
import { readSyntheticDataset } from "@/services/demand";
import { runForecast } from "@/services/forecasting";

const env = getEnv();
const TZ = "Europe/London";
const DEMO_PASSWORD = process.env.DEMO_ACCOUNT_PASSWORD;

// Deterministic pseudo-random numbers so the demo is reproducible.
let seed = 20261125;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(items: readonly T[]) => items[Math.floor(rand() * items.length)];
const hours = (h: number) => h * 3_600_000;

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------
async function ensureUser(email: string, password: string, fullName: string): Promise<string> {
  if (env.authProvider === "supabase") {
    if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) throw new Error("Seeding Supabase users requires SUPABASE_SECRET_KEY.");
    const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
    if (!created.error && created.data.user) return created.data.user.id;
    for (let page = 1; page <= 50; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      const found = data.users.find((u) => u.email?.toLowerCase() === email);
      if (found) {
        await admin.auth.admin.updateUserById(found.id, { password, user_metadata: { full_name: fullName } });
        return found.id;
      }
      if (data.users.length < 200) break;
    }
    throw new Error(`Could not create or find Supabase user ${email}: ${created.error?.message}`);
  }
  const hash = await bcrypt.hash(password, 11);
  return withSystem(async (tx) => {
    const [existing] = await tx<{ id: string }[]>`select id from auth.users where email = ${email}`;
    if (existing) {
      await tx`update auth.users set encrypted_password = ${hash}, raw_user_meta_data = ${tx.json({ full_name: fullName })} where id = ${existing.id}`;
      await tx`update public.profiles set full_name = ${fullName} where id = ${existing.id}`;
      return existing.id;
    }
    const [u] = await tx<{ id: string }[]>`
      insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data, aud, role)
      values (${email}, ${hash}, now(), ${tx.json({ full_name: fullName })}, 'authenticated', 'authenticated') returning id`;
    return u.id;
  });
}

// ---------------------------------------------------------------------------
// Cleanup of previous demo data (demo organizations only)
// ---------------------------------------------------------------------------
/**
 * Removes the previous demo organizations and everything that belongs only to
 * them. Records shared with a real organization (an offer, donation or impact
 * record between a demo and a non-demo organization) are real history, so
 * the seed refuses to run rather than delete them. The database has prevented
 * new demo ↔ real exchanges since migration 0900.
 */
async function removeDemoData() {
  await withSystem(async (tx) => {
    const orgs = (await tx<{ id: string }[]>`select id from public.organizations where is_demo`).map((o) => o.id);
    if (orgs.length === 0) return;

    const [cross] = await tx<{ offers: number; donations: number; impact: number }[]>`
      with demo as (select unnest(${orgs}::uuid[]) as id)
      select
        (select count(*)::int from public.donation_offers x
          where (x.business_organization_id in (select id from demo)) <> (x.recipient_organization_id in (select id from demo))) as offers,
        (select count(*)::int from public.donations d
          where (d.business_organization_id in (select id from demo)) <> (d.recipient_organization_id in (select id from demo))) as donations,
        (select count(*)::int from public.impact_records i
          where (i.business_organization_id in (select id from demo)) <> (i.recipient_organization_id in (select id from demo))) as impact`;
    if (cross.offers + cross.donations + cross.impact > 0) {
      throw new Error(
        `Refusing to re-seed: ${cross.offers} offer(s), ${cross.donations} donation(s) and ${cross.impact} impact record(s) ` +
          "link demo organizations to real organizations. Deleting the demo organizations would delete that real history. " +
          "Resolve these records first (for example, cancel the donations as an administrator). Nothing was deleted.",
      );
    }

    // Everything below involves demo organizations on both sides (or only one demo organization).
    await tx`delete from public.impact_records where business_organization_id = any(${orgs}::uuid[])`;
    await tx`delete from public.handover_confirmations where donation_id in (select id from public.donations where business_organization_id = any(${orgs}::uuid[]))`;
    await tx`delete from public.donations where business_organization_id = any(${orgs}::uuid[])`;
    await tx`delete from public.donation_offers where business_organization_id = any(${orgs}::uuid[])`;
    await tx`delete from public.match_recommendations where business_organization_id = any(${orgs}::uuid[]) or recipient_organization_id = any(${orgs}::uuid[])`;
    // Reports filed by demo organizations go; reports filed by real users are kept
    // (their subject reference is cleared when the demo organization is deleted).
    await tx`delete from public.reported_issues where reporter_organization_id = any(${orgs}::uuid[])`;
    await tx`update public.food_listings set parent_listing_id = null where organization_id = any(${orgs}::uuid[])`;
    await tx`delete from public.food_listings where organization_id = any(${orgs}::uuid[])`;
    await tx`delete from public.notifications where organization_id = any(${orgs}::uuid[])`;
    // Audit entries that involve a real organization are kept.
    await tx`
      delete from public.audit_logs
      where organization_id = any(${orgs}::uuid[])
        and (counterparty_org_id is null or counterparty_org_id = any(${orgs}::uuid[]))`;
    await tx`delete from public.organizations where id = any(${orgs}::uuid[])`;
  });
}

// ---------------------------------------------------------------------------
// Organizations
// ---------------------------------------------------------------------------
interface OrgSpec {
  key: string;
  kind: "business" | "recipient";
  name: string;
  orgType: string;
  description: string;
  lat: number;
  lng: number;
  address: string;
  postal: string;
  status: "verified" | "pending";
  capabilities?: Record<string, unknown>;
}

const ORGS: OrgSpec[] = [
  { key: "dining", kind: "business", name: "Demo Campus Dining Hall", orgType: "university_dining", description: "Synthetic demo organization: a university dining hall serving lunch and dinner.", lat: 51.5246, lng: -0.1340, address: "1 Demo Quad", postal: "WC1E 6BT", status: "verified" },
  { key: "bakery", kind: "business", name: "Demo Corner Bakery", orgType: "bakery", description: "Synthetic demo organization: a neighbourhood bakery.", lat: 51.5155, lng: -0.0922, address: "12 Demo Lane", postal: "EC2V 7HH", status: "verified" },
  { key: "canteen", kind: "business", name: "Demo Hostel Canteen", orgType: "hostel", description: "Synthetic demo organization awaiting verification.", lat: 51.5033, lng: -0.1195, address: "8 Demo Street", postal: "SE1 7PB", status: "pending" },
  {
    key: "kitchen", kind: "recipient", name: "Demo Community Kitchen", orgType: "community_kitchen", description: "Synthetic demo organization: serves hot meals six days a week.", lat: 51.5390, lng: -0.1426, address: "40 Demo Road", postal: "NW1 7JB", status: "verified",
    capabilities: { capacity_kg_per_day: 60, capacity_portions_per_day: 220, accepted_categories: ["prepared_meals", "bakery", "fruits", "vegetables", "dairy"], preferred_categories: ["prepared_meals", "vegetables"], required_dietary_tags: [], excluded_allergens: [], has_refrigeration: true, has_freezer: true, has_hot_holding: true, has_refrigerated_transport: true, max_pickup_radius_km: 10, pickup_days: [1, 2, 3, 4, 5, 6], pickup_start: "07:00", pickup_end: "22:00" },
  },
  {
    key: "shelter", kind: "recipient", name: "Demo Night Shelter", orgType: "shelter", description: "Synthetic demo organization: overnight shelter with a small kitchen.", lat: 51.4980, lng: -0.0890, address: "3 Demo Court", postal: "SE1 4YR", status: "verified",
    capabilities: { capacity_kg_per_day: 15, capacity_portions_per_day: 70, accepted_categories: ["prepared_meals", "bakery", "fruits", "packaged_food"], preferred_categories: ["prepared_meals"], required_dietary_tags: [], excluded_allergens: ["peanuts", "tree_nuts"], has_refrigeration: true, has_freezer: false, has_hot_holding: false, has_refrigerated_transport: false, max_pickup_radius_km: 6, pickup_days: [0, 1, 2, 3, 4, 5, 6], pickup_start: "08:00", pickup_end: "23:00" },
  },
  {
    key: "foodbank", kind: "recipient", name: "Demo Food Bank", orgType: "food_bank", description: "Synthetic demo organization: distributes groceries to households.", lat: 51.5430, lng: -0.0590, address: "77 Demo Yard", postal: "E8 3PB", status: "verified",
    capabilities: { capacity_kg_per_day: 300, capacity_portions_per_day: 0, accepted_categories: ["bakery", "fruits", "vegetables", "dairy", "packaged_food"], preferred_categories: ["packaged_food", "vegetables"], required_dietary_tags: [], excluded_allergens: [], has_refrigeration: true, has_freezer: true, has_hot_holding: false, has_refrigerated_transport: true, max_pickup_radius_km: 25, pickup_days: [1, 2, 3, 4, 5], pickup_start: "09:00", pickup_end: "18:00" },
  },
];

async function createOrganizations(users: Record<string, string>): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const spec of ORGS) {
    const payload = {
      kind: spec.kind,
      name: spec.name,
      org_type: spec.orgType,
      description: spec.description,
      contact_name: "Demo Contact",
      contact_email: `${spec.key}@replate.example`,
      contact_phone: "+44 20 0000 0000",
      address_line: spec.address,
      city: "London",
      postal_code: spec.postal,
      latitude: spec.lat,
      longitude: spec.lng,
      timezone: TZ,
      ...(spec.capabilities ? { capabilities: spec.capabilities } : {}),
    };
    ids[spec.key] = await withUser(users[spec.key], async (tx) => (await tx<{ id: string }[]>`select api.create_organization(${tx.json(payload as never)}) as id`)[0].id);
    await withSystem(async (tx) => {
      await tx`update public.organizations set is_demo = true where id = ${ids[spec.key]}`;
      if (spec.status === "verified") {
        await tx`update public.organizations set status = 'verified', verified_at = now() - interval '45 days' where id = ${ids[spec.key]}`;
        await tx`insert into public.organization_verification (organization_id, action, from_status, to_status, notes)
                 values (${ids[spec.key]}, 'verified', 'pending', 'verified', 'Demo organization verified by the seed script')`;
      }
    });
  }
  return ids;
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

// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------
interface Template {
  title: string;
  category: string;
  unit: "kg" | "g" | "portions";
  qty: readonly [number, number];
  storage: string;
  dietary: readonly string[];
  allergens: readonly string[];
  ingredients: string;
}

const TEMPLATES: Record<"dining" | "bakery", Template[]> = {
  dining: [
    { title: "Vegetable biryani trays", category: "prepared_meals", unit: "portions", qty: [18, 40], storage: "refrigerated", dietary: ["vegetarian"], allergens: ["milk"], ingredients: "Basmati rice, mixed vegetables, yoghurt, spices" },
    { title: "Chicken curry", category: "prepared_meals", unit: "portions", qty: [12, 30], storage: "refrigerated", dietary: ["halal"], allergens: ["milk", "mustard"], ingredients: "Chicken, tomato, cream, onion, spices" },
    { title: "Lentil soup", category: "prepared_meals", unit: "kg", qty: [4, 10], storage: "refrigerated", dietary: ["vegan", "vegetarian", "dairy_free"], allergens: ["celery"], ingredients: "Red lentils, carrot, celery, onion, vegetable stock" },
    { title: "Fruit salad cups", category: "fruits", unit: "portions", qty: [15, 35], storage: "refrigerated", dietary: ["vegan", "vegetarian", "gluten_free"], allergens: [], ingredients: "Melon, pineapple, grapes, apple" },
    { title: "Roasted vegetable trays", category: "vegetables", unit: "kg", qty: [3, 9], storage: "refrigerated", dietary: ["vegan", "vegetarian"], allergens: [], ingredients: "Courgette, peppers, aubergine, olive oil" },
  ],
  bakery: [
    { title: "Sourdough loaves", category: "bakery", unit: "kg", qty: [3, 8], storage: "ambient", dietary: ["vegan", "vegetarian"], allergens: ["gluten"], ingredients: "Wheat flour, water, salt" },
    { title: "Assorted pastries", category: "bakery", unit: "portions", qty: [10, 30], storage: "ambient", dietary: ["vegetarian"], allergens: ["gluten", "milk", "eggs"], ingredients: "Wheat flour, butter, eggs, sugar" },
    { title: "Seeded bread rolls", category: "bakery", unit: "kg", qty: [2, 5], storage: "ambient", dietary: ["vegan", "vegetarian"], allergens: ["gluten", "sesame"], ingredients: "Wheat flour, sesame, sunflower seeds" },
  ],
};

function listingRow(orgId: string, userId: string, t: Template, quantity: number, availableFrom: Date, deadline: Date, spec: OrgSpec) {
  return {
    organizationId: orgId,
    title: t.title,
    description: `Synthetic demo listing — ${t.title.toLowerCase()} prepared today.`,
    category: t.category,
    quantity,
    unit: t.unit,
    availableFrom,
    collectionDeadline: deadline,
    preparedAt: new Date(availableFrom.getTime() - hours(2)),
    storageRequirement: t.storage,
    dietaryTags: [...t.dietary],
    allergens: [...t.allergens],
    allergensConfirmed: true,
    ingredients: t.ingredients,
    pickupAddress: `${spec.address}, London ${spec.postal}`,
    pickupLatitude: spec.lat,
    pickupLongitude: spec.lng,
    safetyAttestation: true,
    createdBy: userId,
  };
}

/** Historical, completed/cancelled/expired activity over the last 60 days (direct inserts, backdated). */
async function seedHistory(tx: Tx, ids: Record<string, string>, users: Record<string, string>) {
  const recipients = ["kitchen", "shelter", "foodbank"] as const;
  const today = localDateString(new Date(), TZ);
  for (let daysAgo = 60; daysAgo >= 2; daysAgo -= 1) {
    for (const businessKey of ["dining", "bakery"] as const) {
      if (rand() > (businessKey === "dining" ? 0.55 : 0.35)) continue;
      const spec = ORGS.find((o) => o.key === businessKey)!;
      const t = pick(TEMPLATES[businessKey]) as Template;
      const qty = t.unit === "portions" ? Math.round(t.qty[0] + rand() * (t.qty[1] - t.qty[0])) : Math.round((t.qty[0] + rand() * (t.qty[1] - t.qty[0])) * 10) / 10;
      const day = addDays(today, -daysAgo);
      const [y, m, d] = day.split("-").map(Number);
      const start = zonedWallTimeToUtc({ year: y, month: m, day: d, hour: businessKey === "bakery" ? 16 : 14, minute: 30 }, TZ);
      const deadline = new Date(start.getTime() + hours(6));
      const eligible = recipients.filter((r) => {
        const caps = ORGS.find((o) => o.key === r)!.capabilities!;
        const cats = caps.accepted_categories as string[];
        const unitOk = t.unit === "portions" ? Number(caps.capacity_portions_per_day) > 0 : Number(caps.capacity_kg_per_day) > 0;
        const excluded = caps.excluded_allergens as string[];
        return cats.includes(t.category) && unitOk && !excluded.some((a) => (t.allergens as readonly string[]).includes(a));
      });
      const outcome = rand();
      const status = eligible.length === 0 || outcome < 0.1 ? "expired" : outcome < 0.17 ? "cancelled_donation" : "completed";
      const row = { ...listingRow(ids[businessKey], users[businessKey], t, qty, start, deadline, spec), isDemo: true, publishedAt: start, createdAt: new Date(start.getTime() - hours(0.5)), statusChangedAt: deadline };
      const [listing] = await tx<{ id: string }[]>`insert into public.food_listings ${tx({ ...row, status: status === "completed" ? "completed" : "expired" } as never)} returning id`;
      await tx`delete from public.listing_status_history where listing_id = ${listing.id}`;
      const history: [string | null, string, string, Date][] = [[null, "draft", "Listing created", row.createdAt], ["draft", "available", "Published to eligible recipients", start]];
      if (status !== "expired") {
        const rKey = pick(eligible);
        const acceptedAt = new Date(start.getTime() + hours(0.5 + rand() * 1.5));
        const scheduled = new Date(acceptedAt.getTime() + hours(1));
        const [offer] = await tx<{ id: string }[]>`
          insert into public.donation_offers (listing_id, business_organization_id, recipient_organization_id, direction, quantity, unit, status, match_score, expires_at, created_by, responded_by, responded_at, is_demo, created_at)
          values (${listing.id}, ${ids[businessKey]}, ${ids[rKey]}, ${rand() < 0.6 ? "offer" : "request"}, ${qty}, ${t.unit}, 'accepted', ${0.62 + rand() * 0.33}, ${deadline}, ${users[businessKey]}, ${users[rKey]}, ${acceptedAt}, true, ${new Date(start.getTime() + hours(0.25))})
          returning id`;
        if (status === "cancelled_donation") {
          await tx`
            insert into public.donations (listing_id, offer_id, business_organization_id, recipient_organization_id, quantity, unit, status, accepted_at, cancelled_at, cancellation_reason, is_demo)
            values (${listing.id}, ${offer.id}, ${ids[businessKey]}, ${ids[rKey]}, ${qty}, ${t.unit}, 'cancelled', ${acceptedAt}, ${scheduled}, 'Vehicle unavailable (synthetic demo)', true)`;
          history.push(["available", "reserved", "Offer sent", new Date(start.getTime() + hours(0.25))], ["reserved", "accepted", "Accepted", acceptedAt], ["accepted", "expired", "Donation cancelled after the collection deadline", deadline]);
        } else {
          const recipientQty = rand() < 0.15 ? Math.max(t.unit === "portions" ? qty - 2 : qty - 0.5, qty * 0.8) : qty;
          const collected = new Date(scheduled.getTime() + hours(0.2));
          const completed = new Date(collected.getTime() + hours(0.3));
          const [donation] = await tx<{ id: string }[]>`
            insert into public.donations (listing_id, offer_id, business_organization_id, recipient_organization_id, quantity, unit, status, accepted_at, scheduled_pickup_at, collected_at, completed_at, is_demo)
            values (${listing.id}, ${offer.id}, ${ids[businessKey]}, ${ids[rKey]}, ${qty}, ${t.unit}, 'completed', ${acceptedAt}, ${scheduled}, ${collected}, ${completed}, true)
            returning id`;
          await tx`
            insert into public.handover_confirmations (donation_id, party, organization_id, confirmed_by, confirmed_quantity, confirmed_at) values
              (${donation.id}, 'recipient', ${ids[rKey]}, ${users[rKey]}, ${recipientQty}, ${collected}),
              (${donation.id}, 'business', ${ids[businessKey]}, ${users[businessKey]}, ${qty}, ${completed})`;
          await tx`
            insert into public.pickup_events (donation_id, event_type, scheduled_for, actor_user_id, actor_organization_id, created_at) values
              (${donation.id}, 'scheduled', ${scheduled}, ${users[rKey]}, ${ids[rKey]}, ${new Date(acceptedAt.getTime() + hours(0.1))}),
              (${donation.id}, 'collected', null, ${users[rKey]}, ${ids[rKey]}, ${collected}),
              (${donation.id}, 'handed_over', null, ${users[businessKey]}, ${ids[businessKey]}, ${completed})`;
          const verified = Math.min(qty, recipientQty);
          await tx`
            insert into public.impact_records (donation_id, listing_id, business_organization_id, recipient_organization_id, category, unit, quantity_redistributed,
                                               quantity_kg, quantity_portions, business_confirmed_quantity, recipient_confirmed_quantity, discrepancy, verified_at, is_demo)
            values (${donation.id}, ${listing.id}, ${ids[businessKey]}, ${ids[rKey]}, ${t.category}, ${t.unit}, ${verified},
                    ${t.unit === "portions" ? null : t.unit === "g" ? verified / 1000 : verified}, ${t.unit === "portions" ? verified : null},
                    ${qty}, ${recipientQty}, ${Math.abs(qty - recipientQty)}, ${completed}, true)`;
          history.push(["available", "reserved", "Offer sent", new Date(start.getTime() + hours(0.25))], ["reserved", "accepted", "Accepted", acceptedAt], ["accepted", "pickup_scheduled", "Pickup scheduled", scheduled], ["pickup_scheduled", "handover_pending", "Recipient confirmed the handover", collected], ["handover_pending", "completed", "Handover confirmed by both organizations", completed]);
        }
      } else {
        history.push(["available", "expired", "Collection deadline passed", deadline]);
      }
      for (const [from, to, reason, at] of history) {
        await tx`insert into public.listing_status_history (listing_id, from_status, to_status, reason, created_at) values (${listing.id}, ${from}, ${to}, ${reason}, ${at})`;
      }
    }
  }
}

async function seedWasteLogs(tx: Tx, ids: Record<string, string>, users: Record<string, string>) {
  const rows = await readSyntheticDataset(TZ);
  const cutoff = addDays(localDateString(new Date(), TZ), -45);
  const reasons = ["overproduction", "overproduction", "overproduction", "unsold", "spoilage", "preparation_waste", "quality_rejection"] as const;
  // Synthetic destinations: the kitchen starts separating food waste for
  // collection three weeks before "today". Catering waste can't go to farm
  // animals in the UK/EU, so the dining hall never uses animal feed.
  const sortingFrom = addDays(localDateString(new Date(), TZ), -21);
  const destination = (day: string) => {
    const p = rand();
    if (p < 0.06) return "not_recorded";
    if (day >= sortingFrom) return p < 0.5 ? "compost" : p < 0.78 ? "anaerobic_digestion" : p < 0.95 ? "landfill" : "incineration";
    return p < 0.2 ? "compost" : p < 0.3 ? "anaerobic_digestion" : p < 0.9 ? "landfill" : "incineration";
  };
  const values = rows
    .filter((r) => r.observedOn >= cutoff && (r.quantityDiscarded ?? 0) > 0 && rand() < 0.7)
    .map((r) => ({
      organizationId: ids.dining,
      loggedOn: r.observedOn,
      foodItem: r.menuItem,
      category: r.category ?? "prepared_meals",
      quantityPrepared: r.quantityPrepared,
      quantityServed: r.quantityServed,
      quantityDiscarded: r.quantityDiscarded,
      unit: r.unit,
      reason: pick(reasons),
      disposalRoute: destination(r.observedOn),
      notes: "Synthetic demo waste log",
      isDemo: true,
      createdBy: users.dining,
      updatedBy: users.dining,
    }));
  for (let i = 0; i < values.length; i += 200) await tx`insert into public.waste_logs ${tx(values.slice(i, i + 200) as never)}`;
  return values.length;
}

/** Live demo states created through the real workflow functions (generates notifications & audit entries). */
async function seedLiveActivity(ids: Record<string, string>, users: Record<string, string>) {
  const now = Date.now();
  const make = async (key: "dining" | "bakery", t: Template, qty: number, availableInH: number, deadlineInH: number, publish = true) => {
    const spec = ORGS.find((o) => o.key === key)!;
    return withUser(users[key], async (tx) => {
      const [l] = await tx<{ id: string }[]>`
        insert into public.food_listings ${tx(listingRow(ids[key], users[key], t, qty, new Date(now + hours(availableInH)), new Date(now + hours(deadlineInH)), spec) as never)} returning id`;
      if (publish) await tx`select api.publish_listing(${l.id})`;
      return l.id;
    });
  };
  const T = TEMPLATES;
  // Open listings available to recipients.
  await make("dining", T.dining[0] as Template, 32, -0.5, 6);
  await make("dining", T.dining[4] as Template, 6.5, -0.2, 8);
  await make("bakery", T.bakery[0] as Template, 5.5, -0.3, 5);
  await make("bakery", T.bakery[1] as Template, 24, 0.5, 9);
  // Draft listing.
  await make("dining", T.dining[3] as Template, 20, 2, 10, false);

  // Reserved: business offered the lentil soup to the community kitchen (pending).
  const soup = await make("dining", T.dining[2] as Template, 8, -0.5, 7);
  await withUser(users.dining, (tx) => tx`select api.create_offer(${soup}, ${ids.kitchen}, 8, 'Still warm — please bring insulated boxes.', 0.93)`);

  // Request from the shelter on the bakery's rolls, awaiting the bakery's response.
  const rolls = await make("bakery", T.bakery[0] as Template, 4, -0.5, 6);
  await withUser(users.shelter, (tx) => tx`select api.create_request(${rolls}, 4, 'We can collect after 6pm.', 0.78)`);

  // Accepted + pickup scheduled: chicken curry to the community kitchen (offer accepted by recipient).
  const curry = await make("dining", T.dining[1] as Template, 20, -1, 5);
  const curryOffer = await withUser(users.dining, async (tx) => (await tx<{ id: string }[]>`select api.create_offer(${curry}, ${ids.kitchen}, 20, null, 0.88) as id`)[0].id);
  const curryDonation = await withUser(users.kitchen, async (tx) => (await tx<{ id: string }[]>`select api.respond_to_offer(${curryOffer}, true, null, 'Thank you!') as id`)[0].id);
  await withUser(users.kitchen, (tx) => tx`select api.schedule_pickup(${curryDonation}, ${new Date(now + hours(2))}, 'Our van will arrive at the loading bay.')`);

  // Handover pending: pastries collected by the shelter, bakery still to confirm.
  const pastries = await make("bakery", T.bakery[1] as Template, 18, -2, 3);
  const pastryRequest = await withUser(users.shelter, async (tx) => (await tx<{ id: string }[]>`select api.create_request(${pastries}, 18, null, 0.81) as id`)[0].id);
  const pastryDonation = await withUser(users.bakery, async (tx) => (await tx<{ id: string }[]>`select api.respond_to_offer(${pastryRequest}, true, null, null) as id`)[0].id);
  await withUser(users.shelter, (tx) => tx`select api.schedule_pickup(${pastryDonation}, ${new Date(now + hours(0.5))}, null)`);
  await withUser(users.shelter, (tx) => tx`select api.confirm_handover(${pastryDonation}, 18, 'All trays received.')`);

  // An open report so the administration queue has something to review.
  await withUser(users.foodbank, (tx) => tx`select api.report_issue('platform', null, 'technical_problem', 'Synthetic demo report: the pickup reminder arrived after the scheduled time.')`);
}

async function main() {
  if (!DEMO_PASSWORD || DEMO_PASSWORD.length < 10) {
    throw new Error("Set DEMO_ACCOUNT_PASSWORD (at least 10 characters) before seeding.");
  }
  console.log("Removing previous demo data…");
  await removeDemoData();

  console.log("Creating demo accounts…");
  const internalPassword = randomBytes(18).toString("base64url");
  const users: Record<string, string> = {
    dining: await ensureUser("business.demo@replate.example", DEMO_PASSWORD, "Demo Business User"),
    kitchen: await ensureUser("recipient.demo@replate.example", DEMO_PASSWORD, "Demo Recipient User"),
    // Supporting demo organizations: sign-in is not offered (random password).
    bakery: await ensureUser("bakery.demo@replate.example", internalPassword, "Demo Bakery User"),
    canteen: await ensureUser("canteen.demo@replate.example", internalPassword, "Demo Canteen User"),
    shelter: await ensureUser("shelter.demo@replate.example", internalPassword, "Demo Shelter User"),
    foodbank: await ensureUser("foodbank.demo@replate.example", internalPassword, "Demo Food Bank User"),
  };
  await withSystem((tx) => tx`delete from public.organization_members where user_id = any(${Object.values(users)}::uuid[])`);

  console.log("Creating demo organizations…");
  const ids = await createOrganizations(users);

  console.log("Seeding 60 days of synthetic redistribution history…");
  await withSystem((tx) => seedHistory(tx, ids, users));

  console.log("Seeding synthetic waste logs and demand history…");
  const wasteCount = await withSystem((tx) => seedWasteLogs(tx, ids, users));
  const diningCtx = await contextFor(users.dining);
  const { loadSyntheticDemo } = await import("@/services/demand");
  const { rows: demandRows } = await loadSyntheticDemo(diningCtx);

  console.log("Creating live demo activity through the workflow functions…");
  await seedLiveActivity(ids, users);

  console.log("Running a forecast on the synthetic demand history…");
  try {
    const result = await runForecast(diningCtx, { horizonDays: 7, serviceLevel: 0.8 });
    console.log(`  forecast engine: ${result.engine} (${result.status})${result.notice ? ` — ${result.notice}` : ""}`);
  } catch (error) {
    console.warn("  forecast skipped:", (error as Error).message);
  }

  if (process.env.SEED_ADMIN_EMAIL && process.env.SEED_ADMIN_PASSWORD) {
    const adminId = await ensureUser(process.env.SEED_ADMIN_EMAIL.toLowerCase(), process.env.SEED_ADMIN_PASSWORD, "Platform Administrator");
    await withSystem((tx) => tx`update public.profiles set is_platform_admin = true where id = ${adminId}`);
    console.log(`Administrator ready: ${process.env.SEED_ADMIN_EMAIL} (password from SEED_ADMIN_PASSWORD)`);
  }

  const [counts] = await withSystem((tx) => tx<{ listings: number; donations: number; impact: number }[]>`
    select (select count(*)::int from public.food_listings where is_demo) as listings,
           (select count(*)::int from public.donations where is_demo) as donations,
           (select count(*)::int from public.impact_records where is_demo) as impact`);
  console.log(`\nDemo data ready (all synthetic): ${counts.listings} listings, ${counts.donations} donations, ${counts.impact} impact records, ${wasteCount} waste logs, ${demandRows} demand observations.`);
  console.log("Demo sign-in: business.demo@replate.example / recipient.demo@replate.example (password: DEMO_ACCOUNT_PASSWORD)");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(() => getSql().end({ timeout: 5 }));
