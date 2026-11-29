import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { OrgContext } from "@/lib/auth/guards";
import { withUser, type Tx } from "@/lib/db";
import type { QuantityUnit } from "@/lib/domain/constants";
import { IMAGE_EXTENSION, MAX_IMAGE_BYTES, validateImage } from "@/lib/domain/images";
import type { ListingStatus } from "@/lib/domain/listing-lifecycle";
import type { OfferStatus } from "@/lib/domain/donation-lifecycle";
import { localInputToUtc } from "@/lib/domain/time";
import { DomainError, NotFoundError } from "@/lib/errors";
import { getStorage } from "@/lib/storage";
import type { listingSchema } from "@/lib/validation";

export type ListingInput = z.output<typeof listingSchema>;

export interface Listing {
  id: string;
  organizationId: string;
  parentListingId: string | null;
  title: string;
  description: string | null;
  category: string;
  quantity: number;
  unit: QuantityUnit;
  portions: number | null;
  preparedAt: Date | null;
  availableFrom: Date;
  collectionDeadline: Date;
  storageRequirement: string;
  dietaryTags: string[];
  allergens: string[];
  allergensConfirmed: boolean;
  ingredients: string | null;
  pickupAddress: string;
  pickupLatitude: number | null;
  pickupLongitude: number | null;
  instructions: string | null;
  tags: string[];
  status: ListingStatus;
  statusChangedAt: Date;
  cancellationReason: string | null;
  aiAssisted: boolean;
  safetyAttestation: boolean;
  isDemo: boolean;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ListingImage {
  id: string;
  storagePath: string;
  contentType: string;
  altText: string | null;
  url: string | null;
}

export const MAX_IMAGES_PER_LISTING = 4;

function toRow(input: ListingInput, timezone: string) {
  const availableFrom = localInputToUtc(input.availableFrom, timezone);
  const collectionDeadline = localInputToUtc(input.collectionDeadline, timezone);
  if (collectionDeadline.getTime() <= Date.now()) {
    throw new DomainError("deadline_passed", "The collection deadline must be in the future.");
  }
  if (collectionDeadline.getTime() - availableFrom.getTime() > 60 * 24 * 3_600_000) {
    throw new DomainError("invalid_input", "The collection window cannot exceed 60 days.");
  }
  return {
    title: input.title,
    description: input.description ?? null,
    category: input.category,
    quantity: input.quantity,
    unit: input.unit,
    portions: input.unit === "portions" ? null : (input.portions ?? null),
    preparedAt: input.preparedAt ? localInputToUtc(input.preparedAt, timezone) : null,
    availableFrom,
    collectionDeadline,
    storageRequirement: input.storageRequirement,
    dietaryTags: input.dietaryTags,
    allergens: input.allergens,
    allergensConfirmed: input.allergensConfirmed,
    ingredients: input.ingredients ?? null,
    pickupAddress: input.pickupAddress,
    pickupLatitude: input.pickupLatitude ?? null,
    pickupLongitude: input.pickupLongitude ?? null,
    instructions: input.instructions ?? null,
    tags: [...new Set(input.tags.map((t) => t.toLowerCase()))],
    aiAssisted: input.aiAssisted,
    safetyAttestation: input.safetyAttestation,
  };
}

export async function createListing(ctx: OrgContext, input: ListingInput): Promise<{ id: string; published: boolean; notice?: string }> {
  const row = { ...toRow(input, ctx.organization.timezone), organizationId: ctx.organization.id, createdBy: ctx.user.id };
  const id = await withUser(ctx.user.id, async (tx) => {
    const [created] = await tx<{ id: string }[]>`insert into public.food_listings ${tx(row as never)} returning id`;
    return created.id;
  });
  if (!input.publish) return { id, published: false };
  try {
    await publishListing(ctx, id);
    return { id, published: true };
  } catch (error) {
    if (error instanceof DomainError && error.code === "organization_not_verified") {
      return { id, published: false, notice: "Saved as a draft. It can be published once your organization is verified." };
    }
    throw error;
  }
}

export async function updateListing(ctx: OrgContext, id: string, input: ListingInput): Promise<void> {
  const row = toRow(input, ctx.organization.timezone);
  await withUser(ctx.user.id, async (tx) => {
    const updated = await tx`
      update public.food_listings set ${tx(row as never)}
      where id = ${id} and organization_id = ${ctx.organization.id} returning id`;
    if (updated.length === 0) throw NotFoundError("Listing");
  });
  if (input.publish) {
    const status = await withUser(ctx.user.id, async (tx) => (await tx<{ status: string }[]>`select status from public.food_listings where id = ${id}`)[0]?.status);
    if (status === "draft") await publishListing(ctx, id);
  }
}

export async function publishListing(ctx: OrgContext, id: string): Promise<void> {
  await withUser(ctx.user.id, (tx) => tx`select api.publish_listing(${id})`);
}

export async function cancelListing(ctx: OrgContext, id: string, reason?: string): Promise<void> {
  await withUser(ctx.user.id, (tx) => tx`select api.cancel_listing(${id}, ${reason ?? null})`);
}

/**
 * Photos for the given listings, with signed URLs (one batched Storage call).
 * `firstOnly` loads just the first photo of each listing, for list views.
 */
async function signedImages(tx: Tx, listingIds: string[], opts: { firstOnly?: boolean } = {}): Promise<Map<string, ListingImage[]>> {
  const map = new Map<string, ListingImage[]>();
  if (listingIds.length === 0) return map;
  const rows = opts.firstOnly
    ? await tx<(Omit<ListingImage, "url"> & { listingId: string })[]>`
        select distinct on (listing_id) id, listing_id, storage_path, content_type, alt_text from public.food_images
        where listing_id = any(${listingIds}::uuid[]) order by listing_id, created_at`
    : await tx<(Omit<ListingImage, "url"> & { listingId: string })[]>`
        select id, listing_id, storage_path, content_type, alt_text from public.food_images
        where listing_id = any(${listingIds}::uuid[]) order by created_at`;
  const urls = await getStorage().signedUrls(rows.map((r) => r.storagePath));
  for (const r of rows) {
    const list = map.get(r.listingId) ?? [];
    list.push({ id: r.id, storagePath: r.storagePath, contentType: r.contentType, altText: r.altText, url: urls.get(r.storagePath) ?? null });
    map.set(r.listingId, list);
  }
  return map;
}

export interface ListingOffer {
  id: string;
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
  recipientOrganizationId: string;
  recipientName: string;
}

export interface ListingDetail {
  listing: Listing;
  images: ListingImage[];
  history: { fromStatus: string | null; toStatus: string; reason: string | null; createdAt: Date }[];
  offers: ListingOffer[];
  donation: { id: string; status: string; quantity: number; unit: QuantityUnit; recipientName: string; scheduledPickupAt: Date | null } | null;
  parent: { id: string; title: string } | null;
  children: { id: string; quantity: number; unit: QuantityUnit; status: string }[];
}

export async function getOwnListing(ctx: OrgContext, id: string): Promise<ListingDetail | null> {
  return withUser(ctx.user.id, async (tx) => {
    const [listing] = await tx<Listing[]>`
      select * from public.food_listings where id = ${id} and organization_id = ${ctx.organization.id}`;
    if (!listing) return null;
    const [images, history, offers, donationRows, parentRows, children] = await Promise.all([
      signedImages(tx, [id]),
      tx<ListingDetail["history"]>`
        select from_status, to_status, reason, created_at from public.listing_status_history
        where listing_id = ${id} order by id`,
      tx<ListingOffer[]>`
        select o.id, o.direction, o.status, o.quantity, o.unit, o.message, o.response_note, o.match_score,
               o.expires_at, o.created_at, o.responded_at, o.recipient_organization_id, r.name as recipient_name
        from public.donation_offers o join public.organization_names r on r.id = o.recipient_organization_id
        where o.listing_id = ${id} order by o.created_at desc`,
      tx<NonNullable<ListingDetail["donation"]>[]>`
        select d.id, d.status, d.quantity, d.unit, d.scheduled_pickup_at, r.name as recipient_name
        from public.donations d join public.organization_names r on r.id = d.recipient_organization_id
        where d.listing_id = ${id} and d.status <> 'cancelled'`,
      listing.parentListingId
        ? tx<{ id: string; title: string }[]>`select id, title from public.food_listings where id = ${listing.parentListingId}`
        : Promise.resolve([]),
      tx<ListingDetail["children"]>`
        select id, quantity, unit, status from public.food_listings where parent_listing_id = ${id} order by created_at`,
    ]);
    return {
      listing,
      images: images.get(id) ?? [],
      history,
      offers,
      donation: donationRows[0] ?? null,
      parent: parentRows[0] ?? null,
      children,
    };
  });
}

export interface ListingListItem extends Listing {
  pendingOffers: number;
  imageUrl: string | null;
}

export interface ListingQuery {
  status?: string;
  q?: string;
  sort?: "deadline" | "newest" | "quantity";
  page?: number;
  pageSize?: number;
}

export async function listOwnListings(ctx: OrgContext, query: ListingQuery = {}) {
  const pageSize = Math.min(query.pageSize ?? 20, 100);
  const page = Math.max(1, query.page ?? 1);
  const statusFilter =
    query.status === "open" ? ["available", "reserved"]
    : query.status === "active" ? ["accepted", "pickup_scheduled", "handover_pending"]
    : query.status && query.status !== "all" ? [query.status]
    : null;
  const search = query.q?.trim() ? `%${query.q.trim().replace(/[%_\\]/g, (m) => `\\${m}`)}%` : null;
  return withUser(ctx.user.id, async (tx) => {
    const order =
      query.sort === "newest" ? tx`l.created_at desc`
      : query.sort === "quantity" ? tx`l.quantity desc`
      : tx`case when l.status in ('available','reserved','accepted','pickup_scheduled','handover_pending') then 0 else 1 end, l.collection_deadline asc`;
    const rows = await tx<(Listing & { pendingOffers: number; total: number })[]>`
      select l.*,
        (select count(*) from public.donation_offers o where o.listing_id = l.id and o.status = 'pending')::int as pending_offers,
        count(*) over ()::int as total
      from public.food_listings l
      where l.organization_id = ${ctx.organization.id}
        ${statusFilter ? tx`and l.status = any(${statusFilter})` : tx``}
        ${search ? tx`and (l.title ilike ${search} or l.description ilike ${search})` : tx``}
      order by ${order}
      limit ${pageSize} offset ${(page - 1) * pageSize}`;
    const images = await signedImages(tx, rows.map((r) => r.id), { firstOnly: true });
    const total = rows[0]?.total ?? 0;
    return {
      items: rows.map(({ total: _t, ...r }) => ({ ...r, imageUrl: images.get(r.id)?.[0]?.url ?? null })) as ListingListItem[],
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    };
  });
}

// ---------------------------------------------------------------------------
// Recipient-side listing access
// ---------------------------------------------------------------------------
export interface RecipientListing extends Listing {
  businessName: string;
  businessCity: string | null;
  businessType: string | null;
  images: ListingImage[];
  myPending: { id: string; direction: "offer" | "request"; quantity: number; expiresAt: Date } | null;
  myDonation: { id: string; status: string } | null;
}

export async function listOpenListings(ctx: OrgContext): Promise<RecipientListing[]> {
  return withUser(ctx.user.id, async (tx) => {
    const rows = await tx<(Listing & { businessName: string; businessCity: string | null; businessType: string | null })[]>`
      select l.*, d.name as business_name, d.city as business_city, d.org_type as business_type
      from public.food_listings l
      join public.organization_directory d on d.id = l.organization_id
      where l.status in ('available', 'reserved') and l.collection_deadline > now()
      order by l.collection_deadline asc
      limit 500`;
    const [images, pending, donations] = await Promise.all([
      // Match cards show one photo; the detail page loads them all.
      signedImages(tx, rows.map((r) => r.id), { firstOnly: true }),
      tx<{ id: string; listingId: string; direction: "offer" | "request"; quantity: number; expiresAt: Date }[]>`
        select id, listing_id, direction, quantity, expires_at from public.donation_offers
        where recipient_organization_id = ${ctx.organization.id} and status = 'pending'`,
      tx<{ id: string; listingId: string; status: string }[]>`
        select id, listing_id, status from public.donations
        where recipient_organization_id = ${ctx.organization.id} and status <> 'cancelled'`,
    ]);
    return rows.map((r) => {
      const p = pending.find((x) => x.listingId === r.id);
      const d = donations.find((x) => x.listingId === r.id);
      return {
        ...r,
        images: images.get(r.id) ?? [],
        myPending: p ? { id: p.id, direction: p.direction, quantity: p.quantity, expiresAt: p.expiresAt } : null,
        myDonation: d ? { id: d.id, status: d.status } : null,
      };
    });
  });
}

export async function getRecipientListing(ctx: OrgContext, id: string): Promise<RecipientListing | null> {
  return withUser(ctx.user.id, async (tx) => {
    const [row] = await tx<(Listing & { businessName: string; businessCity: string | null; businessType: string | null })[]>`
      select l.*, coalesce(d.name, o.name) as business_name, coalesce(d.city, o.city) as business_city,
             coalesce(d.org_type, o.org_type) as business_type
      from public.food_listings l
      left join public.organization_directory d on d.id = l.organization_id
      left join public.organization_names o on o.id = l.organization_id
      where l.id = ${id}`;
    if (!row) return null;
    const [images, pending, donation] = await Promise.all([
      signedImages(tx, [id]),
      tx<NonNullable<RecipientListing["myPending"]>[]>`
        select id, direction, quantity, expires_at from public.donation_offers
        where listing_id = ${id} and recipient_organization_id = ${ctx.organization.id} and status = 'pending'`,
      tx<NonNullable<RecipientListing["myDonation"]>[]>`
        select id, status from public.donations
        where listing_id = ${id} and recipient_organization_id = ${ctx.organization.id} and status <> 'cancelled'`,
    ]);
    return { ...row, images: images.get(id) ?? [], myPending: pending[0] ?? null, myDonation: donation[0] ?? null };
  });
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------
export async function uploadListingImage(ctx: OrgContext, listingId: string, file: File): Promise<ListingImage> {
  if (file.size > MAX_IMAGE_BYTES) throw new DomainError("invalid_file", "Images must be 5 MB or smaller.");
  // The database also enforces the photo limit (food_images_limit trigger), so
  // concurrent uploads cannot exceed it; this check just fails fast.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validateImage(bytes);
  if (!check.ok) throw new DomainError("invalid_file", check.error);

  const existing = await withUser(ctx.user.id, async (tx) => {
    const [listing] = await tx<{ status: string }[]>`
      select status from public.food_listings where id = ${listingId} and organization_id = ${ctx.organization.id}`;
    if (!listing) throw NotFoundError("Listing");
    if (listing.status !== "draft" && listing.status !== "available") {
      throw new DomainError("listing_locked", "Photos can only be changed while the listing is a draft or available.");
    }
    const [{ count }] = await tx<{ count: number }[]>`select count(*)::int as count from public.food_images where listing_id = ${listingId}`;
    return count;
  });
  if (existing >= MAX_IMAGES_PER_LISTING) {
    throw new DomainError("too_many_images", `A listing can have at most ${MAX_IMAGES_PER_LISTING} photos.`);
  }

  const storagePath = `${ctx.organization.id}/${randomUUID()}.${IMAGE_EXTENSION[check.type]}`;
  const storage = getStorage();
  await storage.put(storagePath, bytes, check.type);
  try {
    const [row] = await withUser(ctx.user.id, (tx) => tx<{ id: string }[]>`
      insert into public.food_images (listing_id, organization_id, storage_path, content_type, size_bytes, alt_text, uploaded_by)
      values (${listingId}, ${ctx.organization.id}, ${storagePath}, ${check.type}, ${bytes.length}, ${file.name.slice(0, 120) || null}, ${ctx.user.id})
      returning id`);
    return { id: row.id, storagePath, contentType: check.type, altText: file.name, url: await storage.signedUrl(storagePath) };
  } catch (error) {
    await storage.remove([storagePath]);
    throw error;
  }
}

export async function deleteListingImage(ctx: OrgContext, imageId: string): Promise<void> {
  const path = await withUser(ctx.user.id, async (tx) => {
    const [row] = await tx<{ storagePath: string }[]>`
      delete from public.food_images where id = ${imageId} and organization_id = ${ctx.organization.id} returning storage_path`;
    if (!row) throw NotFoundError("Photo");
    const [{ remaining }] = await tx<{ remaining: number }[]>`
      select count(*)::int as remaining from public.food_images where storage_path = ${row.storagePath}`;
    return remaining === 0 ? row.storagePath : null;
  });
  // Remainder listings may share the object; only delete it when unreferenced.
  if (path) await getStorage().remove([path]);
}
