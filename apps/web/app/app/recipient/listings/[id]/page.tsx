import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, ImageOff, ShieldAlert, Thermometer } from "lucide-react";
import { KeyValue, Notice, PageHeader, Section } from "@/components/common/layout";
import { ListingStatusBadge, Pill } from "@/components/common/status";
import { RequestFoodDialog, ReportIssueDialog, RespondButtons } from "@/components/features/donations/dialogs";
import { ComponentBars, DistanceLabel, MatchReasons, ScoreBadge } from "@/components/features/matching/match-card";
import { requireOrgKind } from "@/lib/auth/guards";
import { labelFor } from "@/lib/domain/constants";
import { formatDateTime, formatRelative } from "@/lib/domain/time";
import { formatQuantity, round } from "@/lib/domain/units";
import { getRecipientListing } from "@/services/listings";
import { evaluateListingForMe } from "@/services/matching";
import { requestNow } from "@/lib/request-time";

export const metadata: Metadata = { title: "Food listing" };

export default async function RecipientListingPage(props: PageProps<"/app/recipient/listings/[id]">) {
  const { id } = await props.params;
  const ctx = await requireOrgKind("recipient");
  const l = /^[0-9a-f-]{36}$/i.test(id) ? await getRecipientListing(ctx, id) : null;
  if (!l) notFound();
  const tz = ctx.organization.timezone;
  const match = await evaluateListingForMe(ctx, l);
  const open = (l.status === "available" || l.status === "reserved") && l.collectionDeadline.getTime() > requestNow().getTime();

  return (
    <>
      <PageHeader
        back={{ href: "/app/recipient/matches", label: "Available food" }}
        eyebrow={<div className="flex flex-wrap gap-2"><ListingStatusBadge status={l.status} />{l.isDemo && <Pill tone="brand">Demo data</Pill>}</div>}
        title={l.title}
        description={`${l.businessName}${l.businessCity ? ` · ${l.businessCity}` : ""} · ${formatQuantity(l.quantity, l.unit)}`}
        actions={<ReportIssueDialog subjectType="listing" subjectId={l.id} />}
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-6">
          <Section title="Food, handling and safety information" description={`Supplied and confirmed by ${l.businessName}. Review it before accepting.`}>
            <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {l.images.length ? l.images.map((img) => (
                <div key={img.id} className="aspect-[4/3] overflow-hidden rounded-lg bg-muted">{img.url && <img src={img.url} alt={img.altText ?? l.title} className="size-full object-cover" />}</div>
              )) : <div className="col-span-2 grid aspect-[3/1] place-items-center rounded-lg bg-muted text-xs text-ink-muted sm:col-span-4"><span className="flex items-center gap-1.5"><ImageOff className="size-4" aria-hidden /> No photos</span></div>}
            </div>
            <KeyValue
              items={[
                { label: "Quantity", value: `${formatQuantity(l.quantity, l.unit)}${l.portions ? ` (≈${l.portions} portions)` : ""}` },
                { label: "Category", value: labelFor("category", l.category) },
                { label: "Available from", value: formatDateTime(l.availableFrom, tz) },
                { label: "Collect by", value: <span className="flex items-center gap-1"><Clock className="size-3.5" aria-hidden /> {formatDateTime(l.collectionDeadline, tz)} ({formatRelative(l.collectionDeadline)})</span> },
                { label: "Storage requirement", value: <span className="flex items-center gap-1"><Thermometer className="size-3.5" aria-hidden /> {labelFor("storage", l.storageRequirement)}</span> },
                { label: "Prepared", value: l.preparedAt ? formatDateTime(l.preparedAt, tz) : "Not stated" },
                { label: "Dietary", value: l.dietaryTags.length ? l.dietaryTags.map((t) => labelFor("dietary", t)).join(", ") : "None declared" },
                { label: "Allergens declared", value: l.allergens.length ? l.allergens.map((a) => labelFor("allergen", a)).join(", ") : "None of the 14 major allergens" },
              ]}
            />
            {l.ingredients && <p className="mt-4 text-sm text-ink"><span className="text-xs font-medium text-ink-muted">Ingredients</span><br />{l.ingredients}</p>}
            {l.description && <p className="mt-3 text-sm leading-relaxed text-ink">{l.description}</p>}
            <p className="mt-3 text-sm text-ink"><span className="text-xs font-medium text-ink-muted">Pickup address</span><br />{l.pickupAddress}</p>
            {l.instructions && <p className="mt-3 text-sm text-ink"><span className="text-xs font-medium text-ink-muted">Collection instructions</span><br />{l.instructions}</p>}
            <Notice tone="neutral" icon={ShieldAlert} className="mt-5">
              REPLATE AI does not verify freshness or safety. The business is responsible for the information above; inspect the food at collection and decline it if you have concerns.
            </Notice>
          </Section>
        </div>

        <div className="flex flex-col gap-6">
          <Section title="Match for your organization">
            {!match ? (
              <p className="text-sm text-ink-muted">Configure your receiving capabilities to see a match score.</p>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <ScoreBadge score={match.score} />
                  <div>
                    <p className="font-semibold text-ink">{match.eligible ? "Eligible" : "Not eligible"}</p>
                    <p className="text-xs text-ink-muted"><DistanceLabel km={match.distanceKm} status={match.distanceStatus} /></p>
                  </div>
                </div>
                <div className="mt-4"><MatchReasons eligible={match.eligible} explanation={match.explanation} ineligibilityReasons={match.ineligibilityReasons} /></div>
                {match.components && <div className="mt-4"><ComponentBars components={match.components} weights={match.appliedWeights} /></div>}
              </>
            )}
            <div className="mt-5 border-t border-line pt-4">
              {l.myDonation ? (
                <Link href={`/app/donations/${l.myDonation.id}`} className="text-sm font-medium text-emerald-700 hover:underline">This food is allocated to you — view the donation</Link>
              ) : l.myPending?.direction === "offer" ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-ink">{l.businessName} offered you {formatQuantity(l.myPending.quantity, l.unit)}. Expires {formatRelative(l.myPending.expiresAt)}.</p>
                  <RespondButtons offerId={l.myPending.id} quantity={l.myPending.quantity} unit={l.unit} kind="offer" size="default" />
                </div>
              ) : l.myPending ? (
                <p className="text-sm text-ink-muted">Your request for {formatQuantity(l.myPending.quantity, l.unit)} is awaiting the business&apos;s response.</p>
              ) : open && match?.eligible && ctx.organization.status === "verified" ? (
                <RequestFoodDialog className="h-10 w-full" listingId={l.id} title={l.title} maxQuantity={l.quantity} suggestedQuantity={round(Math.min(l.quantity, match.acceptableQuantity), 2)} unit={l.unit} matchScore={match.score} />
              ) : (
                <p className="text-sm text-ink-muted">{open ? "Your organization can't request this listing (see the reasons above)." : "This listing is no longer open."}</p>
              )}
            </div>
          </Section>
        </div>
      </div>
    </>
  );
}
