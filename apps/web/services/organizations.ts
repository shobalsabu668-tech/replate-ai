import "server-only";
import type { z } from "zod";
import type { AppContext } from "@/lib/auth";
import type { OrgContext } from "@/lib/auth/guards";
import { withUser } from "@/lib/db";
import type {
  organizationOnboardingSchema,
  organizationProfileSchema,
  recipientCapabilitiesSchema,
} from "@/lib/validation";

type Onboarding = z.output<typeof organizationOnboardingSchema>;
type Capabilities = z.output<typeof recipientCapabilitiesSchema>;

function capabilitiesPayload(c: Capabilities) {
  return {
    capacity_kg_per_day: c.capacityKgPerDay,
    capacity_portions_per_day: c.capacityPortionsPerDay,
    accepted_categories: c.acceptedCategories,
    preferred_categories: c.preferredCategories,
    required_dietary_tags: c.requiredDietaryTags,
    excluded_allergens: c.excludedAllergens,
    has_refrigeration: c.hasRefrigeration,
    has_freezer: c.hasFreezer,
    has_hot_holding: c.hasHotHolding,
    has_refrigerated_transport: c.hasRefrigeratedTransport,
    max_pickup_radius_km: c.maxPickupRadiusKm,
    pickup_days: c.pickupDays,
    pickup_start: c.pickupStart,
    pickup_end: c.pickupEnd,
    handling_notes: c.handlingNotes ?? null,
  };
}

/** Create the caller's organisation (status "pending") via api.create_organization. */
export async function createOrganization(ctx: AppContext, input: Onboarding): Promise<string> {
  const payload = {
    kind: input.kind,
    name: input.name,
    org_type: input.orgType,
    description: input.description ?? null,
    contact_name: input.contactName,
    contact_email: input.contactEmail,
    contact_phone: input.contactPhone,
    address_line: input.addressLine,
    city: input.city,
    postal_code: input.postalCode,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    timezone: input.timezone,
    ...(input.kind === "recipient" ? { capabilities: capabilitiesPayload(input.capabilities) } : {}),
  };
  return withUser(ctx.user.id, async (tx) => {
    const [row] = await tx<{ id: string }[]>`select api.create_organization(${tx.json(payload as never)}) as id`;
    return row.id;
  });
}

/**
 * Update the caller's organisation. If it was verified and its name, type or
 * location changed, the database returns it to review (organizations_guard)
 * and `returnedToReview` is true.
 */
export async function updateOrganizationProfile(
  ctx: OrgContext,
  input: z.output<typeof organizationProfileSchema>,
): Promise<{ returnedToReview: boolean }> {
  const [row] = await withUser(ctx.user.id, (tx) => tx<{ status: string }[]>`
    update public.organizations set
      name = ${input.name}, org_type = ${input.orgType}, description = ${input.description ?? null},
      contact_name = ${input.contactName}, contact_email = ${input.contactEmail}, contact_phone = ${input.contactPhone},
      address_line = ${input.addressLine}, city = ${input.city}, postal_code = ${input.postalCode},
      latitude = ${input.latitude ?? null}, longitude = ${input.longitude ?? null}, timezone = ${input.timezone}
    where id = ${ctx.organization.id}
    returning status`);
  return { returnedToReview: ctx.organization.status === "verified" && row?.status === "pending" };
}

export async function updateRecipientCapabilities(ctx: OrgContext, input: Capabilities) {
  const p = capabilitiesPayload(input);
  await withUser(ctx.user.id, (tx) => tx`
    update public.recipient_capabilities set
      capacity_kg_per_day = ${p.capacity_kg_per_day}, capacity_portions_per_day = ${p.capacity_portions_per_day},
      accepted_categories = ${p.accepted_categories}, preferred_categories = ${p.preferred_categories},
      required_dietary_tags = ${p.required_dietary_tags}, excluded_allergens = ${p.excluded_allergens},
      has_refrigeration = ${p.has_refrigeration}, has_freezer = ${p.has_freezer}, has_hot_holding = ${p.has_hot_holding},
      has_refrigerated_transport = ${p.has_refrigerated_transport}, max_pickup_radius_km = ${p.max_pickup_radius_km},
      pickup_days = ${p.pickup_days}, pickup_start = ${p.pickup_start}, pickup_end = ${p.pickup_end},
      handling_notes = ${p.handling_notes}
    where organization_id = ${ctx.organization.id}`);
}

export interface OrganizationSettings {
  org: {
    id: string; kind: string; name: string; orgType: string; description: string | null; contactName: string;
    contactEmail: string; contactPhone: string; addressLine: string; city: string; postalCode: string;
    latitude: number | null; longitude: number | null; timezone: string; status: string; statusReason: string | null;
    verifiedAt: Date | null; isDemo: boolean; createdAt: Date;
  };
  capabilities: (Capabilities & { pickupStart: string; pickupEnd: string }) | null;
  verification: { action: string; toStatus: string; notes: string | null; createdAt: Date }[];
  members: { fullName: string | null; email: string; role: string }[];
  reports: { id: string; category: string; status: string; resolutionNote: string | null; createdAt: Date }[];
}

export async function getOrganizationSettings(ctx: OrgContext): Promise<OrganizationSettings> {
  return withUser(ctx.user.id, async (tx) => {
    const [[org], caps, verification, members, reports] = await Promise.all([
      tx<OrganizationSettings["org"][]>`
        select id, kind, name, org_type, description, contact_name, contact_email, contact_phone, address_line, city,
               postal_code, latitude, longitude, timezone, status, status_reason, verified_at, is_demo, created_at
        from public.organizations where id = ${ctx.organization.id}`,
      tx<NonNullable<OrganizationSettings["capabilities"]>[]>`
        select capacity_kg_per_day, capacity_portions_per_day, accepted_categories, preferred_categories, required_dietary_tags,
               excluded_allergens, has_refrigeration, has_freezer, has_hot_holding, has_refrigerated_transport,
               max_pickup_radius_km, pickup_days, to_char(pickup_start, 'HH24:MI') as pickup_start,
               to_char(pickup_end, 'HH24:MI') as pickup_end, handling_notes
        from public.recipient_capabilities where organization_id = ${ctx.organization.id}`,
      tx<OrganizationSettings["verification"]>`
        select action, to_status, notes, created_at from public.organization_verification
        where organization_id = ${ctx.organization.id} order by created_at desc limit 10`,
      tx<OrganizationSettings["members"]>`
        select p.full_name, p.email, m.role from public.organization_members m join public.profiles p on p.id = m.user_id
        where m.organization_id = ${ctx.organization.id}`,
      tx<OrganizationSettings["reports"]>`
        select id, category, status, resolution_note, created_at from public.reported_issues
        where reporter_organization_id = ${ctx.organization.id} order by created_at desc limit 10`,
    ]);
    return { org, capabilities: caps[0] ?? null, verification, members, reports };
  });
}

export async function updateProfileName(ctx: AppContext, fullName: string) {
  await withUser(ctx.user.id, (tx) => tx`update public.profiles set full_name = ${fullName} where id = ${ctx.user.id}`);
}
