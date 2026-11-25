import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/common/layout";
import { ListingForm } from "@/components/features/listings/listing-form";
import { requireOrgKind } from "@/lib/auth/guards";
import { isListingEditable } from "@/lib/domain/listing-lifecycle";
import { utcToLocalInput } from "@/lib/domain/time";
import { visionAvailable } from "@/services/classify";
import { getOwnListing } from "@/services/listings";

export const metadata: Metadata = { title: "Edit listing" };

export default async function EditListingPage(props: PageProps<"/app/business/surplus/[id]/edit">) {
  const { id } = await props.params;
  const ctx = await requireOrgKind("business");
  const detail = /^[0-9a-f-]{36}$/i.test(id) ? await getOwnListing(ctx, id) : null;
  if (!detail) notFound();
  const l = detail.listing;
  if (!isListingEditable(l.status)) redirect(`/app/business/surplus/${id}`);
  const tz = ctx.organization.timezone;
  return (
    <>
      <PageHeader title={`Edit: ${l.title}`} back={{ href: `/app/business/surplus/${id}`, label: "Back to listing" }} />
      <ListingForm
        mode="edit"
        listingId={id}
        visionAvailable={visionAvailable()}
        orgVerified={ctx.organization.status === "verified"}
        timezone={tz}
        existingImages={detail.images.map((i) => ({ id: i.id, url: i.url, altText: i.altText }))}
        defaults={{
          title: l.title,
          description: l.description ?? "",
          category: l.category as never,
          quantity: l.quantity,
          unit: l.unit,
          portions: l.portions ?? undefined,
          preparedAt: l.preparedAt ? utcToLocalInput(l.preparedAt, tz) : "",
          availableFrom: utcToLocalInput(l.availableFrom, tz),
          collectionDeadline: utcToLocalInput(l.collectionDeadline, tz),
          storageRequirement: l.storageRequirement as never,
          dietaryTags: l.dietaryTags as never,
          allergens: l.allergens as never,
          allergensConfirmed: l.allergensConfirmed,
          ingredients: l.ingredients ?? "",
          pickupAddress: l.pickupAddress,
          pickupLatitude: l.pickupLatitude ?? undefined,
          pickupLongitude: l.pickupLongitude ?? undefined,
          instructions: l.instructions ?? "",
          tags: l.tags,
          aiAssisted: l.aiAssisted,
          safetyAttestation: l.safetyAttestation,
        }}
      />
    </>
  );
}
