import { randomUUID } from "node:crypto";
import { withSystem, withUser } from "@/lib/db";

export const uid = () => randomUUID().slice(0, 8);

export async function createUser(label = "user"): Promise<string> {
  return withSystem(async (tx) => {
    const [u] = await tx<{ id: string }[]>`
      insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data)
      values (${`${label}-${uid()}@test.replate`}, 'x', now(), ${tx.json({ full_name: label })})
      returning id`;
    return u.id;
  });
}

const baseOrg = {
  description: "Integration test organization",
  contact_name: "Test Contact",
  contact_email: "contact@test.replate",
  contact_phone: "+44 20 0000 0000",
  address_line: "1 Test Street",
  city: "London",
  postal_code: "E1 6AN",
  timezone: "UTC",
};

export const defaultCapabilities = {
  capacity_kg_per_day: 100,
  capacity_portions_per_day: 300,
  accepted_categories: ["prepared_meals", "bakery", "fruits", "vegetables", "dairy", "packaged_food", "other"],
  preferred_categories: [],
  required_dietary_tags: [],
  excluded_allergens: [],
  has_refrigeration: true,
  has_freezer: true,
  has_hot_holding: true,
  has_refrigerated_transport: true,
  max_pickup_radius_km: 25,
  pickup_days: [0, 1, 2, 3, 4, 5, 6],
  pickup_start: "00:00",
  pickup_end: "23:59",
};

export async function createOrg(
  userId: string,
  kind: "business" | "recipient",
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const payload = {
    kind,
    name: `${kind === "business" ? "Test Bistro" : "Test Kitchen"} ${uid()}`,
    org_type: kind === "business" ? "restaurant" : "community_kitchen",
    latitude: 51.5074,
    longitude: -0.1278,
    ...baseOrg,
    ...(kind === "recipient" ? { capabilities: defaultCapabilities } : {}),
    ...overrides,
  };
  return withUser(userId, async (tx) => {
    const [row] = await tx<{ id: string }[]>`select api.create_organization(${tx.json(payload)}) as id`;
    return row.id;
  });
}

export async function verifyOrg(orgId: string) {
  await withSystem((tx) => tx`update public.organizations set status = 'verified', verified_at = now() where id = ${orgId}`);
}

export async function makeAdmin(userId: string) {
  await withSystem((tx) => tx`update public.profiles set is_platform_admin = true where id = ${userId}`);
}

export async function setupPair() {
  const businessUser = await createUser("business");
  const businessOrg = await createOrg(businessUser, "business");
  const recipientUser = await createUser("recipient");
  const recipientOrg = await createOrg(recipientUser, "recipient");
  await verifyOrg(businessOrg);
  await verifyOrg(recipientOrg);
  return { businessUser, businessOrg, recipientUser, recipientOrg };
}

const hoursFromNow = (h: number) => new Date(Date.now() + h * 3_600_000);

export async function createListing(
  userId: string,
  orgId: string,
  overrides: Record<string, unknown> = {},
  publish = true,
): Promise<string> {
  const row = {
    organization_id: orgId,
    title: "Vegetable curry trays",
    category: "prepared_meals",
    quantity: 20,
    unit: "kg",
    available_from: hoursFromNow(-0.5),
    collection_deadline: hoursFromNow(6),
    storage_requirement: "refrigerated",
    dietary_tags: ["vegetarian"],
    allergens: ["milk"],
    allergens_confirmed: true,
    pickup_address: "1 Test Street, London",
    pickup_latitude: 51.5074,
    pickup_longitude: -0.1278,
    safety_attestation: true,
    created_by: userId,
    ...overrides,
  };
  return withUser(userId, async (tx) => {
    const [l] = await tx<{ id: string }[]>`
      insert into public.food_listings ${tx(row as never)} returning id`;
    if (publish) await tx`select api.publish_listing(${l.id})`;
    return l.id;
  });
}

export async function listingStatus(id: string): Promise<string> {
  return withSystem(async (tx) => (await tx<{ status: string }[]>`select status from public.food_listings where id = ${id}`)[0].status);
}
