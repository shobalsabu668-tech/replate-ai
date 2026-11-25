import type { Metadata } from "next";
import { PageHeader } from "@/components/common/layout";
import { ListingForm } from "@/components/features/listings/listing-form";
import { requireOrgKind } from "@/lib/auth/guards";
import { visionAvailable } from "@/services/classify";

export const metadata: Metadata = { title: "Add surplus food" };

export default async function NewListingPage() {
  const ctx = await requireOrgKind("business");
  const org = ctx.organization;
  return (
    <>
      <PageHeader
        title="Add surplus food"
        description="Describe the food, its deadline and how it must be handled. Eligible, verified recipients are matched automatically."
        back={{ href: "/app/business/surplus", label: "Surplus food" }}
      />
      <ListingForm
        mode="create"
        visionAvailable={visionAvailable()}
        orgVerified={org.status === "verified"}
        timezone={org.timezone}
        defaults={{
          pickupAddress: `${org.addressLine}, ${org.city} ${org.postalCode}`,
          pickupLatitude: org.latitude ?? undefined,
          pickupLongitude: org.longitude ?? undefined,
        }}
      />
    </>
  );
}
