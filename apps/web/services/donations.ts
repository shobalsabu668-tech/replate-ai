import "server-only";
import type { z } from "zod";
import type { OrgContext } from "@/lib/auth/guards";
import { withUser } from "@/lib/db";
import type { QuantityUnit } from "@/lib/domain/constants";
import {
  availableDonationActions,
  type DonationParty,
  type DonationStatus,
  type OfferStatus,
} from "@/lib/domain/donation-lifecycle";
import { evaluateMatch } from "@/lib/domain/matching/engine";
import { localInputToUtc } from "@/lib/domain/time";
import { formatQuantity } from "@/lib/domain/units";
import { DomainError, NotFoundError } from "@/lib/errors";
import type {
  cancelDonationSchema,
  confirmHandoverSchema,
  createOfferSchema,
  createRequestSchema,
  reportIssueSchema,
  respondOfferSchema,
  schedulePickupSchema,
  withdrawOfferSchema,
} from "@/lib/validation";
import { getMatchWeights, getOwnRecipientProfile, toMatchListing, toMatchRecipient } from "./matching";
import type { Listing } from "./listings";

// ---------------------------------------------------------------------------
// Offers & requests
// ---------------------------------------------------------------------------
export async function createOffer(ctx: OrgContext, input: z.output<typeof createOfferSchema>): Promise<string> {
  // Application-level eligibility check (the database re-checks hard rules).
  const match = await withUser(ctx.user.id, async (tx) => {
    const [listing] = await tx<Listing[]>`
      select * from public.food_listings where id = ${input.listingId} and organization_id = ${ctx.organization.id}`;
    if (!listing) throw NotFoundError("Listing");
    const [recipient] = await tx`select * from public.recipient_directory where id = ${input.recipientId}`;
    if (!recipient) throw new DomainError("recipient_not_eligible", "This recipient is not verified or not available.");
    const weights = await getMatchWeights(tx);
    return evaluateMatch(toMatchListing(listing), toMatchRecipient(recipient as never), { weights });
  });
  if (!match.eligible) {
    throw new DomainError("recipient_not_eligible", `This recipient is not eligible: ${match.ineligibilityReasons.join("; ")}.`);
  }
  return withUser(ctx.user.id, async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      select api.create_offer(${input.listingId}, ${input.recipientId}, ${input.quantity}, ${input.message ?? null}, ${match.score}) as id`;
    return row.id;
  });
}

export async function createRequest(ctx: OrgContext, input: z.output<typeof createRequestSchema>): Promise<string> {
  const { profile, weights } = await getOwnRecipientProfile(ctx);
  if (!profile) throw new DomainError("organization_not_verified", "Your organization must be verified before requesting food.");
  const listing = await withUser(ctx.user.id, async (tx) => {
    const [l] = await tx<Listing[]>`select * from public.food_listings where id = ${input.listingId}`;
    return l;
  });
  if (!listing) throw NotFoundError("Listing");
  const match = evaluateMatch(toMatchListing(listing), profile, { weights });
  if (!match.eligible) {
    throw new DomainError("recipient_not_eligible", `Your organization is not eligible for this food: ${match.ineligibilityReasons.join("; ")}.`);
  }
  return withUser(ctx.user.id, async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      select api.create_request(${input.listingId}, ${input.quantity}, ${input.message ?? null}, ${match.score}) as id`;
    return row.id;
  });
}

/**
 * Application-level checks at acceptance time. The database re-checks the hard
 * food-safety rules; this adds the rules only the application evaluates:
 * today's remaining receiving capacity, pickup hours before the deadline and
 * the pickup radius. Without it, a recipient could accept several offers that
 * together exceed its capacity, or an offer made before it changed its settings.
 */
async function assertAcceptable(ctx: OrgContext, offerId: string, quantity: number | undefined): Promise<void> {
  const data = await withUser(ctx.user.id, async (tx) => {
    const [offer] = await tx<{ listingId: string; recipientOrganizationId: string; quantity: number; unit: QuantityUnit }[]>`
      select listing_id, recipient_organization_id, quantity, unit from public.donation_offers where id = ${offerId}`;
    if (!offer) return null;
    const [[listing], [recipient], weights] = await Promise.all([
      tx<Listing[]>`select * from public.food_listings where id = ${offer.listingId}`,
      tx`select * from public.recipient_directory where id = ${offer.recipientOrganizationId}`,
      getMatchWeights(tx),
    ]);
    return { offer, listing, recipient, weights };
  });
  // Not visible to the caller: let the database report not-found / not-authorised.
  if (!data?.listing) return;
  if (!data.recipient) {
    throw new DomainError("recipient_not_eligible", "The recipient organization is no longer verified or available.");
  }
  const match = evaluateMatch(toMatchListing(data.listing), toMatchRecipient(data.recipient as never), { weights: data.weights });
  if (!match.eligible) {
    throw new DomainError("recipient_not_eligible", `This can no longer be accepted: ${match.ineligibilityReasons.join("; ")}.`);
  }
  const accepted = quantity ?? data.offer.quantity;
  if (accepted > match.acceptableQuantity + 1e-9) {
    throw new DomainError(
      "over_capacity",
      `Accepting ${formatQuantity(accepted, data.offer.unit)} would exceed the recipient's remaining receiving capacity for today. ` +
        `Accept up to ${formatQuantity(match.acceptableQuantity, data.offer.unit)} (partial acceptance relists the rest).`,
    );
  }
}

export async function respondToOffer(ctx: OrgContext, input: z.output<typeof respondOfferSchema>): Promise<string | null> {
  if (input.accept) await assertAcceptable(ctx, input.offerId, input.quantity);
  return withUser(ctx.user.id, async (tx) => {
    const [row] = await tx<{ id: string | null }[]>`
      select api.respond_to_offer(${input.offerId}, ${input.accept}, ${input.quantity ?? null}, ${input.note ?? null}) as id`;
    return row.id;
  });
}

export async function withdrawOffer(ctx: OrgContext, input: z.output<typeof withdrawOfferSchema>): Promise<void> {
  await withUser(ctx.user.id, (tx) => tx`select api.withdraw_offer(${input.offerId}, ${input.note ?? null})`);
}

export interface OfferRow {
  id: string;
  listingId: string;
  listingTitle: string;
  listingCategory: string;
  listingDeadline: Date;
  listingStatus: string;
  direction: "offer" | "request";
  status: OfferStatus;
  quantity: number;
  unit: QuantityUnit;
  message: string | null;
  responseNote: string | null;
  matchScore: number | null;
  expiresAt: Date;
  createdAt: Date;
  respondedAt: Date | null;
  counterpartyId: string;
  counterpartyName: string;
  isDemo: boolean;
}

export async function listOffers(ctx: OrgContext, opts: { status?: OfferStatus | "all"; limit?: number } = {}): Promise<OfferRow[]> {
  const isBusiness = ctx.organization.kind === "business";
  return withUser(ctx.user.id, (tx) => tx<OfferRow[]>`
    select o.id, o.listing_id, l.title as listing_title, l.category as listing_category,
           l.collection_deadline as listing_deadline, l.status as listing_status,
           o.direction, o.status, o.quantity, o.unit, o.message, o.response_note, o.match_score,
           o.expires_at, o.created_at, o.responded_at, o.is_demo,
           c.id as counterparty_id, c.name as counterparty_name
    from public.donation_offers o
    join public.food_listings l on l.id = o.listing_id
    join public.organization_names c on c.id = ${isBusiness ? tx`o.recipient_organization_id` : tx`o.business_organization_id`}
    where ${isBusiness ? tx`o.business_organization_id` : tx`o.recipient_organization_id`} = ${ctx.organization.id}
      ${opts.status && opts.status !== "all" ? tx`and o.status = ${opts.status}` : tx``}
    order by (o.status = 'pending') desc, o.created_at desc
    limit ${opts.limit ?? 100}`);
}

// ---------------------------------------------------------------------------
// Donations
// ---------------------------------------------------------------------------
export interface DonationRow {
  id: string;
  listingId: string;
  listingTitle: string;
  listingCategory: string;
  collectionDeadline: Date;
  status: DonationStatus;
  quantity: number;
  unit: QuantityUnit;
  acceptedAt: Date;
  scheduledPickupAt: Date | null;
  collectedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  counterpartyId: string;
  counterpartyName: string;
  confirmedParties: DonationParty[];
  verifiedQuantity: number | null;
  isDemo: boolean;
}

export async function listDonations(
  ctx: OrgContext,
  opts: { status?: "active" | "completed" | "cancelled" | "all"; limit?: number } = {},
): Promise<DonationRow[]> {
  const isBusiness = ctx.organization.kind === "business";
  const statuses =
    opts.status === "active" ? ["accepted", "pickup_scheduled", "handover_pending"]
    : opts.status === "completed" ? ["completed"]
    : opts.status === "cancelled" ? ["cancelled"]
    : null;
  return withUser(ctx.user.id, (tx) => tx<DonationRow[]>`
    select d.id, d.listing_id, l.title as listing_title, l.category as listing_category, l.collection_deadline,
           d.status, d.quantity, d.unit, d.accepted_at, d.scheduled_pickup_at, d.collected_at, d.completed_at,
           d.cancelled_at, d.is_demo, c.id as counterparty_id, c.name as counterparty_name,
           coalesce((select array_agg(h.party order by h.party) from public.handover_confirmations h where h.donation_id = d.id), '{}') as confirmed_parties,
           (select i.quantity_redistributed from public.impact_records i where i.donation_id = d.id) as verified_quantity
    from public.donations d
    join public.food_listings l on l.id = d.listing_id
    join public.organization_names c on c.id = ${isBusiness ? tx`d.recipient_organization_id` : tx`d.business_organization_id`}
    where ${isBusiness ? tx`d.business_organization_id` : tx`d.recipient_organization_id`} = ${ctx.organization.id}
      ${statuses ? tx`and d.status = any(${statuses})` : tx``}
    order by case d.status when 'handover_pending' then 0 when 'pickup_scheduled' then 1 when 'accepted' then 2 else 3 end,
             coalesce(d.scheduled_pickup_at, d.accepted_at) desc
    limit ${opts.limit ?? 100}`);
}

export interface DonationDetail {
  donation: DonationRow & { offerId: string | null; cancellationReason: string | null; businessOrganizationId: string; recipientOrganizationId: string };
  listing: Listing;
  business: { id: string; name: string; contactName: string; contactEmail: string; contactPhone: string; addressLine: string; city: string; timezone: string };
  recipient: { id: string; name: string; contactName: string; contactEmail: string; contactPhone: string; city: string; timezone: string };
  events: { id: string; eventType: string; scheduledFor: Date | null; notes: string | null; createdAt: Date; actorOrganizationId: string | null }[];
  confirmations: { party: DonationParty; confirmedQuantity: number; discrepancyNote: string | null; confirmedAt: Date }[];
  impact: { quantityRedistributed: number; discrepancy: number; verifiedAt: Date } | null;
  party: DonationParty;
  actions: ReturnType<typeof availableDonationActions>;
}

export async function getDonationDetail(ctx: OrgContext, id: string): Promise<DonationDetail | null> {
  return withUser(ctx.user.id, async (tx) => {
    const [d] = await tx<(DonationDetail["donation"])[]>`
      select d.*, l.title as listing_title, l.category as listing_category, l.collection_deadline,
             coalesce((select array_agg(h.party order by h.party) from public.handover_confirmations h where h.donation_id = d.id), '{}') as confirmed_parties,
             (select i.quantity_redistributed from public.impact_records i where i.donation_id = d.id) as verified_quantity,
             '' as counterparty_id, '' as counterparty_name
      from public.donations d join public.food_listings l on l.id = d.listing_id
      where d.id = ${id}`;
    if (!d) return null;
    const party: DonationParty = d.businessOrganizationId === ctx.organization.id ? "business" : "recipient";
    if (party === "recipient" && d.recipientOrganizationId !== ctx.organization.id) return null;
    const [[listing], [business], [recipient], events, confirmations, [impact]] = await Promise.all([
      tx<Listing[]>`select * from public.food_listings where id = ${d.listingId}`,
      tx<DonationDetail["business"][]>`
        select id, name, contact_name, contact_email, contact_phone, address_line, city, timezone
        from public.organizations where id = ${d.businessOrganizationId}`,
      tx<DonationDetail["recipient"][]>`
        select id, name, contact_name, contact_email, contact_phone, city, timezone
        from public.organizations where id = ${d.recipientOrganizationId}`,
      tx<DonationDetail["events"]>`
        select id, event_type, scheduled_for, notes, created_at, actor_organization_id
        from public.pickup_events where donation_id = ${id} order by created_at`,
      tx<DonationDetail["confirmations"]>`
        select party, confirmed_quantity, discrepancy_note, confirmed_at
        from public.handover_confirmations where donation_id = ${id} order by confirmed_at`,
      tx<NonNullable<DonationDetail["impact"]>[]>`
        select quantity_redistributed, discrepancy, verified_at from public.impact_records where donation_id = ${id}`,
    ]);
    const counterparty = party === "business" ? recipient : business;
    return {
      donation: { ...d, counterpartyId: counterparty.id, counterpartyName: counterparty.name },
      listing,
      business,
      recipient,
      events,
      confirmations,
      impact: impact ?? null,
      party,
      actions: availableDonationActions({ status: d.status, party, confirmedParties: d.confirmedParties }),
    };
  });
}

export async function schedulePickup(ctx: OrgContext, input: z.output<typeof schedulePickupSchema>): Promise<void> {
  const pickupAt = localInputToUtc(input.pickupAt, ctx.organization.timezone);
  await withUser(ctx.user.id, (tx) => tx`select api.schedule_pickup(${input.donationId}, ${pickupAt}, ${input.notes ?? null})`);
}

export async function confirmHandover(ctx: OrgContext, input: z.output<typeof confirmHandoverSchema>): Promise<"handover_pending" | "completed"> {
  return withUser(ctx.user.id, async (tx) => {
    const [row] = await tx<{ result: "handover_pending" | "completed" }[]>`
      select api.confirm_handover(${input.donationId}, ${input.quantity}, ${input.note ?? null}) as result`;
    return row.result;
  });
}

export async function cancelDonation(ctx: OrgContext, input: z.output<typeof cancelDonationSchema>): Promise<void> {
  await withUser(ctx.user.id, (tx) => tx`select api.cancel_donation(${input.donationId}, ${input.reason})`);
}

export async function reportIssue(ctx: OrgContext, input: z.output<typeof reportIssueSchema>): Promise<string> {
  return withUser(ctx.user.id, async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      select api.report_issue(${input.subjectType}, ${input.subjectId ?? null}, ${input.category}, ${input.description}) as id`;
    return row.id;
  });
}
