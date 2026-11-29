import "server-only";
import { afterResponse } from "@/lib/after-response";
import type { OrgContext } from "@/lib/auth/guards";
import { withSystem, withUser, type Tx } from "@/lib/db";
import { evaluateMatch, rankListingsForRecipient, rankRecipients } from "@/lib/domain/matching/engine";
import type { MatchListing, MatchRecipient, MatchResult, MatchWeights } from "@/lib/domain/matching/types";
import { parseWeights } from "@/lib/domain/matching/weights";
import { NotFoundError } from "@/lib/errors";
import type { Listing, RecipientListing } from "./listings";
import { listOpenListings } from "./listings";

interface RecipientDirectoryRow {
  id: string;
  name: string;
  orgType: string;
  city: string;
  timezone: string;
  isDemo: boolean;
  approxLatitude: number | null;
  approxLongitude: number | null;
  capacityKgPerDay: number;
  capacityPortionsPerDay: number;
  acceptedCategories: string[];
  preferredCategories: string[];
  requiredDietaryTags: string[];
  excludedAllergens: string[];
  hasRefrigeration: boolean;
  hasFreezer: boolean;
  hasHotHolding: boolean;
  hasRefrigeratedTransport: boolean;
  maxPickupRadiusKm: number;
  pickupDays: number[];
  pickupStart: string;
  pickupEnd: string;
  committedKgToday: number;
  committedPortionsToday: number;
}

export async function getMatchWeights(tx: Tx): Promise<MatchWeights> {
  const [row] = await tx<{ value: unknown }[]>`select value from public.platform_settings where key = 'match_weights'`;
  return parseWeights(row?.value);
}

export function toMatchRecipient(r: RecipientDirectoryRow): MatchRecipient & { orgType: string; city: string; isDemo: boolean } {
  return {
    id: r.id,
    name: r.name,
    orgType: r.orgType,
    city: r.city,
    isDemo: r.isDemo,
    timezone: r.timezone,
    verified: true, // the directory only exposes verified recipients
    approxLatitude: r.approxLatitude,
    approxLongitude: r.approxLongitude,
    capacityKgPerDay: r.capacityKgPerDay,
    capacityPortionsPerDay: r.capacityPortionsPerDay,
    committedKgToday: r.committedKgToday,
    committedPortionsToday: r.committedPortionsToday,
    acceptedCategories: r.acceptedCategories,
    preferredCategories: r.preferredCategories,
    requiredDietaryTags: r.requiredDietaryTags,
    excludedAllergens: r.excludedAllergens,
    hasRefrigeration: r.hasRefrigeration,
    hasFreezer: r.hasFreezer,
    hasHotHolding: r.hasHotHolding,
    hasRefrigeratedTransport: r.hasRefrigeratedTransport,
    maxPickupRadiusKm: r.maxPickupRadiusKm,
    pickupDays: r.pickupDays,
    pickupStart: r.pickupStart.slice(0, 5),
    pickupEnd: r.pickupEnd.slice(0, 5),
  };
}

export function toMatchListing(l: Listing): MatchListing {
  return {
    id: l.id,
    title: l.title,
    category: l.category,
    quantity: l.quantity,
    unit: l.unit,
    status: l.status,
    availableFrom: l.availableFrom,
    collectionDeadline: l.collectionDeadline,
    storageRequirement: l.storageRequirement,
    dietaryTags: l.dietaryTags,
    allergens: l.allergens,
    allergensConfirmed: l.allergensConfirmed,
    pickupLatitude: l.pickupLatitude,
    pickupLongitude: l.pickupLongitude,
  };
}

export type RankedRecipient = MatchResult & {
  rank: number | null;
  recipient: ReturnType<typeof toMatchRecipient>;
  pendingOfferId: string | null;
};

/**
 * Rank every verified recipient for one of the business's listings. A
 * snapshot of the scores is persisted to match_recommendations for audit and
 * matching-performance analytics.
 */
export async function rankRecipientsForListing(ctx: OrgContext, listingId: string) {
  const { listing, recipients, weights, pending } = await withUser(ctx.user.id, async (tx) => {
    const [l] = await tx<Listing[]>`
      select * from public.food_listings where id = ${listingId} and organization_id = ${ctx.organization.id}`;
    if (!l) throw NotFoundError("Listing");
    const [rows, w, p] = await Promise.all([
      tx<RecipientDirectoryRow[]>`select * from public.recipient_directory order by name`,
      getMatchWeights(tx),
      tx<{ id: string; recipientOrganizationId: string }[]>`
        select id, recipient_organization_id from public.donation_offers where listing_id = ${listingId} and status = 'pending'`,
    ]);
    return { listing: l, recipients: rows.map(toMatchRecipient), weights: w, pending: p };
  });

  const now = new Date();
  const ranked = rankRecipients(toMatchListing(listing), recipients, { now, weights }) as Array<
    MatchResult & { rank: number | null; recipient: ReturnType<typeof toMatchRecipient> }
  >;
  const results: RankedRecipient[] = ranked.map((r) => ({
    ...r,
    pendingOfferId: pending.find((p) => p.recipientOrganizationId === r.recipientId)?.id ?? null,
  }));

  if (listing.status === "available" || listing.status === "reserved") {
    // Written after the response is sent, so it neither slows the page nor is
    // cut off when a serverless function freezes.
    await afterResponse("persist match snapshot", () => persistSnapshot(ctx, listing.id, results, weights));
  }
  return { listing, results, weights, computedAt: now };
}

/** Upsert one snapshot row per recipient in a single statement. */
async function persistSnapshot(ctx: OrgContext, listingId: string, results: RankedRecipient[], weights: MatchWeights) {
  if (results.length === 0) return;
  const rows = results.map((r) => ({
    recipient_organization_id: r.recipientId,
    eligible: r.eligible,
    score: r.score,
    rank: r.rank,
    components: r.components ?? {},
    weights: r.appliedWeights ?? weights,
    reasons: r.eligible ? r.explanation : r.ineligibilityReasons,
    distance_km: r.distanceKm === null ? null : Math.round(r.distanceKm * 100) / 100,
  }));
  await withSystem(async (tx) => {
    await tx`
      insert into public.match_recommendations
        (listing_id, business_organization_id, recipient_organization_id, eligible, score, rank, components, weights, reasons, distance_km, computed_at)
      select ${listingId}, ${ctx.organization.id}, x.recipient_organization_id, x.eligible, x.score, x.rank,
             x.components, x.weights, array(select jsonb_array_elements_text(x.reasons)), x.distance_km, now()
      from jsonb_to_recordset(${tx.json(rows as never)}) as x(
        recipient_organization_id uuid, eligible boolean, score numeric, rank integer,
        components jsonb, weights jsonb, reasons jsonb, distance_km numeric)
      on conflict (listing_id, recipient_organization_id) do update set
        eligible = excluded.eligible, score = excluded.score, rank = excluded.rank, components = excluded.components,
        weights = excluded.weights, reasons = excluded.reasons, distance_km = excluded.distance_km, computed_at = excluded.computed_at`;
  }, ctx.user.id);
}

/** The signed-in recipient's own capabilities as a matching profile. */
export async function getOwnRecipientProfile(ctx: OrgContext) {
  return withUser(ctx.user.id, async (tx) => {
    const [row] = await tx<RecipientDirectoryRow[]>`select * from public.recipient_directory where id = ${ctx.organization.id}`;
    const weights = await getMatchWeights(tx);
    return { profile: row ? toMatchRecipient(row) : null, weights };
  });
}

export type RankedListing = MatchResult & { rank: number | null; listing: RecipientListing };

export interface ListingFilters {
  category?: string;
  maxDistanceKm?: number;
  deadlineWithinHours?: number;
  minQuantity?: number;
  compatibility?: "eligible" | "all";
}

/** Rank open listings for the signed-in recipient. */
export async function rankListingsForMe(ctx: OrgContext, filters: ListingFilters = {}) {
  const [{ profile, weights }, listings] = await Promise.all([getOwnRecipientProfile(ctx), listOpenListings(ctx)]);
  if (!profile) return { profile: null, results: [] as RankedListing[], weights, total: listings.length };
  const now = new Date();
  const matchable = listings.map((l) => ({ ...toMatchListing(l), source: l }));
  const ranked = rankListingsForRecipient(profile, matchable, { now, weights }).map((r) => ({
    ...r,
    listing: (r.listing as unknown as { source: RecipientListing }).source,
  })) as RankedListing[];

  const filtered = ranked.filter((r) => {
    if (filters.compatibility !== "all" && !r.eligible) return false;
    if (filters.category && r.listing.category !== filters.category) return false;
    if (filters.maxDistanceKm !== undefined && (r.distanceKm === null || r.distanceKm > filters.maxDistanceKm)) return false;
    if (filters.deadlineWithinHours !== undefined && r.listing.collectionDeadline.getTime() - now.getTime() > filters.deadlineWithinHours * 3_600_000) return false;
    if (filters.minQuantity !== undefined && r.listing.quantity < filters.minQuantity) return false;
    return true;
  });
  return { profile, results: filtered, weights, total: listings.length };
}

/** Evaluate one listing for the signed-in recipient (listing detail page). */
export async function evaluateListingForMe(ctx: OrgContext, listing: Listing) {
  const { profile, weights } = await getOwnRecipientProfile(ctx);
  if (!profile) return null;
  return evaluateMatch(toMatchListing(listing), profile, { weights });
}
