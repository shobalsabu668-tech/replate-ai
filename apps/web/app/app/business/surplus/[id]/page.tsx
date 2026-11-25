import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Clock, GitBranch, ImageOff, Info, Pencil, Send, Target, Thermometer } from "lucide-react";
import { cancelListingAction, publishListingAction } from "@/app/actions/listings";
import { withdrawOfferAction } from "@/app/actions/donations";
import { ActionButton } from "@/components/common/action-button";
import { EmptyState, KeyValue, Notice, PageHeader, Section } from "@/components/common/layout";
import { DonationStatusBadge, ListingStatusBadge, OfferStatusBadge, Pill } from "@/components/common/status";
import { RespondButtons, ReportIssueDialog, SendOfferDialog } from "@/components/features/donations/dialogs";
import { ComponentBars, DistanceLabel, MatchReasons, ScoreBadge } from "@/components/features/matching/match-card";
import { Button } from "@/components/ui/button";
import { requireOrgKind } from "@/lib/auth/guards";
import { labelFor } from "@/lib/domain/constants";
import { isListingCancellable, isListingEditable, LISTING_STATUS_META } from "@/lib/domain/listing-lifecycle";
import { formatDateTime, formatRelative } from "@/lib/domain/time";
import { formatQuantity, round } from "@/lib/domain/units";
import { getOwnListing } from "@/services/listings";
import { rankRecipientsForListing } from "@/services/matching";
import { requestNow } from "@/lib/request-time";

export const metadata: Metadata = { title: "Listing" };

export default async function BusinessListingPage(props: PageProps<"/app/business/surplus/[id]">) {
  const { id } = await props.params;
  const ctx = await requireOrgKind("business");
  const detail = /^[0-9a-f-]{36}$/i.test(id) ? await getOwnListing(ctx, id) : null;
  if (!detail) notFound();
  const { listing: l, images, history, offers, donation, parent, children } = detail;
  const tz = ctx.organization.timezone;
  const verified = ctx.organization.status === "verified";
  const open = (l.status === "available" || l.status === "reserved") && l.collectionDeadline.getTime() > requestNow().getTime();
  const showMatches = open || l.status === "draft";
  const ranking = showMatches ? await rankRecipientsForListing(ctx, id) : null;
  const eligible = ranking?.results.filter((r) => r.eligible) ?? [];
  const ineligible = ranking?.results.filter((r) => !r.eligible) ?? [];
  const pendingRequests = offers.filter((o) => o.status === "pending" && o.direction === "request");
  const meta = LISTING_STATUS_META[l.status];

  return (
    <>
      <PageHeader
        back={{ href: "/app/business/surplus", label: "Surplus food" }}
        eyebrow={<div className="flex flex-wrap items-center gap-2"><ListingStatusBadge status={l.status} />{l.isDemo && <Pill tone="brand">Demo data</Pill>}{l.aiAssisted && <Pill tone="info" dot={false}>AI-assisted listing</Pill>}</div>}
        title={l.title}
        description={meta.description}
        actions={
          <>
            {isListingEditable(l.status) && (
              <Button asChild variant="outline" className="h-9">
                <Link href={`/app/business/surplus/${id}/edit`}><Pencil className="size-4" aria-hidden /> Edit</Link>
              </Button>
            )}
            {l.status === "draft" && (
              <ActionButton className="h-9" disabled={!verified} action={publishListingAction} payload={id}>
                <Send className="size-4" aria-hidden /> Publish
              </ActionButton>
            )}
            {isListingCancellable(l.status) && (
              <ActionButton
                variant="destructive"
                className="h-9"
                action={cancelListingAction}
                payload={{ listingId: id }}
                reasonKey="reason"
                confirm={{ title: "Cancel this listing?", description: "Pending offers and requests will be withdrawn and recipients notified. This cannot be undone.", confirmLabel: "Cancel listing", destructive: true, reason: { label: "Reason (optional)", placeholder: "e.g. Used in staff meals" } }}
              >
                Cancel listing
              </ActionButton>
            )}
            <ReportIssueDialog subjectType="listing" subjectId={id} />
          </>
        }
      />

      {l.status === "draft" && !verified && (
        <Notice tone="warning" className="mb-6" icon={Info} title="Publishing unlocks after verification">
          You can prepare this listing and preview which recipients would match. A platform administrator must verify your organization before it is shown to recipients.
        </Notice>
      )}
      {l.status === "draft" && verified && (!l.allergensConfirmed || !l.safetyAttestation) && (
        <Notice tone="warning" className="mb-6" icon={Info} title="Complete the safety confirmations to publish">
          Edit the listing to confirm the allergen information and the handling attestation.
        </Notice>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          {pendingRequests.length > 0 && (
            <Section title="Requests awaiting your response" description="Accepting locks the food for that recipient; the first acceptance wins." className="border-info/30">
              <ul className="flex flex-col gap-3">
                {pendingRequests.map((o) => (
                  <li key={o.id} className="flex flex-col gap-3 rounded-lg border border-line p-3 sm:flex-row sm:items-center">
                    <ScoreBadge score={o.matchScore} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">{o.recipientName} requested {formatQuantity(o.quantity, o.unit)}</p>
                      <p className="text-xs text-ink-muted">{o.message ? `“${o.message}” · ` : ""}expires {formatRelative(o.expiresAt)}</p>
                    </div>
                    <RespondButtons offerId={o.id} quantity={o.quantity} unit={o.unit} kind="request" />
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {donation && (
            <Section title="Donation" description="This food has been allocated." actions={<Button asChild className="h-8"><Link href={`/app/donations/${donation.id}`}>Open donation <ArrowRight className="size-4" aria-hidden /></Link></Button>}>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <DonationStatusBadge status={donation.status} />
                <span className="text-ink">{formatQuantity(donation.quantity, donation.unit)} to <strong>{donation.recipientName}</strong></span>
                {donation.scheduledPickupAt && <span className="text-ink-muted">· pickup {formatDateTime(donation.scheduledPickupAt, tz)}</span>}
              </div>
            </Section>
          )}

          {showMatches && ranking && (
            <Section
              title={<span className="flex items-center gap-2"><Target className="size-4 text-emerald" aria-hidden /> Match AI — recommended recipients</span>}
              description={`${eligible.length} eligible of ${ranking.results.length} verified recipients. Hard requirements are checked first; eligible organizations are ranked by S = 0.30C + 0.25U + 0.20D + 0.15T + 0.10H.`}
            >
              {eligible.length === 0 ? (
                <EmptyState icon={Target} title="No eligible recipients right now" description="Check the reasons below. Extending the deadline or adding cold-chain details can widen the match." />
              ) : (
                <ol className="flex flex-col gap-3">
                  {eligible.map((r) => (
                    <li key={r.recipientId} className="rounded-xl border border-line p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                        <ScoreBadge score={r.score} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-ink">#{r.rank} {r.recipient.name}</p>
                            {r.recipient.isDemo && <Pill tone="brand" dot={false}>Demo</Pill>}
                          </div>
                          <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-muted">
                            <span>{labelFor("orgType", r.recipient.orgType)} · {r.recipient.city}</span>
                            <DistanceLabel km={r.distanceKm} status={r.distanceStatus} />
                            <span>Can take ≈{formatQuantity(round(r.acceptableQuantity, 2), l.unit)} today</span>
                          </p>
                          <div className="mt-3"><MatchReasons eligible explanation={r.explanation} ineligibilityReasons={[]} /></div>
                          {r.components && <div className="mt-3 max-w-md"><ComponentBars components={r.components} weights={r.appliedWeights} /></div>}
                        </div>
                        <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                          {r.pendingOfferId ? (
                            <Pill tone="warning">Offer pending</Pill>
                          ) : open && verified ? (
                            <SendOfferDialog className="h-9" listingId={id} recipientId={r.recipientId} recipientName={r.recipient.name} maxQuantity={l.quantity} suggestedQuantity={round(Math.min(l.quantity, r.acceptableQuantity), 2)} unit={l.unit} matchScore={r.score} />
                          ) : (
                            <span className="text-xs text-ink-muted">{l.status === "draft" ? "Publish to send offers" : "Verification required"}</span>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {ineligible.length > 0 && (
                <details className="mt-4 rounded-lg border border-line bg-canvas p-3">
                  <summary className="cursor-pointer text-sm font-medium text-ink">Not eligible ({ineligible.length}) — why</summary>
                  <ul className="mt-3 flex flex-col gap-3">
                    {ineligible.map((r) => (
                      <li key={r.recipientId}>
                        <p className="text-sm font-medium text-ink">{r.recipient.name}</p>
                        <MatchReasons eligible={false} explanation={[]} ineligibilityReasons={r.ineligibilityReasons} />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </Section>
          )}

          <Section title="Offers and requests" bodyClassName="p-0">
            {offers.length === 0 ? (
              <div className="p-5"><EmptyState icon={Send} title="No offers or requests yet" /></div>
            ) : (
              <ul className="divide-y divide-line">
                {offers.map((o) => (
                  <li key={o.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">
                        {o.direction === "offer" ? `Offer to ${o.recipientName}` : `Request from ${o.recipientName}`} · {formatQuantity(o.quantity, o.unit)}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {formatDateTime(o.createdAt, tz)}{o.matchScore !== null ? ` · score ${Math.round(o.matchScore * 100)}` : ""}{o.responseNote ? ` · “${o.responseNote}”` : ""}
                      </p>
                    </div>
                    <OfferStatusBadge status={o.status} />
                    {o.status === "pending" && o.direction === "offer" && (
                      <ActionButton variant="ghost" className="h-8" action={withdrawOfferAction} payload={{ offerId: o.id }} confirm={{ title: "Withdraw this offer?", confirmLabel: "Withdraw" }}>
                        Withdraw
                      </ActionButton>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="flex flex-col gap-6">
          <Section title="Details" bodyClassName="p-0">
            <div className="grid grid-cols-2 gap-1 border-b border-line p-1">
              {images.length > 0 ? images.slice(0, 4).map((img) => (
                <div key={img.id} className="aspect-[4/3] overflow-hidden rounded-lg bg-muted">
                  {img.url && <img src={img.url} alt={img.altText ?? l.title} className="size-full object-cover" />}
                </div>
              )) : (
                <div className="col-span-2 grid aspect-[3/1] place-items-center rounded-lg bg-muted text-xs text-ink-muted"><span className="flex items-center gap-1.5"><ImageOff className="size-4" aria-hidden /> No photos</span></div>
              )}
            </div>
            <div className="p-5">
              <KeyValue
                items={[
                  { label: "Quantity", value: `${formatQuantity(l.quantity, l.unit)}${l.portions ? ` (≈${l.portions} portions)` : ""}` },
                  { label: "Category", value: labelFor("category", l.category) },
                  { label: "Available from", value: formatDateTime(l.availableFrom, tz) },
                  { label: "Collection deadline", value: <span className="flex items-center gap-1"><Clock className="size-3.5" aria-hidden /> {formatDateTime(l.collectionDeadline, tz)}</span> },
                  { label: "Storage", value: <span className="flex items-center gap-1"><Thermometer className="size-3.5" aria-hidden /> {labelFor("storage", l.storageRequirement)}</span> },
                  { label: "Prepared", value: l.preparedAt ? formatDateTime(l.preparedAt, tz) : "—" },
                  { label: "Dietary", value: l.dietaryTags.length ? l.dietaryTags.map((t) => labelFor("dietary", t)).join(", ") : "None declared" },
                  { label: "Allergens", value: l.allergensConfirmed ? (l.allergens.length ? l.allergens.map((a) => labelFor("allergen", a)).join(", ") : "None of the 14 major allergens") : "Not yet confirmed" },
                ]}
              />
              {l.ingredients && <p className="mt-4 text-sm text-ink"><span className="text-xs font-medium text-ink-muted">Ingredients</span><br />{l.ingredients}</p>}
              {l.description && <p className="mt-4 text-sm leading-relaxed text-ink">{l.description}</p>}
              <p className="mt-4 text-sm text-ink"><span className="text-xs font-medium text-ink-muted">Pickup</span><br />{l.pickupAddress}{l.instructions ? ` — ${l.instructions}` : ""}</p>
              {(parent || children.length > 0) && (
                <div className="mt-4 rounded-lg bg-canvas p-3 text-xs text-ink-muted">
                  <p className="flex items-center gap-1.5 font-medium text-ink"><GitBranch className="size-3.5" aria-hidden /> Partial acceptance</p>
                  {parent && <p className="mt-1">Remainder of <Link className="text-emerald-700 underline" href={`/app/business/surplus/${parent.id}`}>{parent.title}</Link>.</p>}
                  {children.map((c) => <p key={c.id} className="mt-1">Remaining {formatQuantity(c.quantity, c.unit)} relisted as <Link className="text-emerald-700 underline" href={`/app/business/surplus/${c.id}`}>a new listing</Link> ({c.status}).</p>)}
                </div>
              )}
            </div>
          </Section>

          <Section title="Status history" description="Every change is recorded and enforced by the database.">
            <ol className="relative flex flex-col gap-4 border-l border-line pl-4">
              {history.map((h, i) => (
                <li key={i} className="relative">
                  <span aria-hidden className="absolute -left-[1.32rem] top-1 size-2.5 rounded-full border-2 border-card bg-emerald" />
                  <p className="text-sm font-medium capitalize text-ink">{h.toStatus.replace(/_/g, " ")}</p>
                  <p className="text-xs text-ink-muted">{formatDateTime(h.createdAt, tz)}{h.reason ? ` · ${h.reason}` : ""}</p>
                </li>
              ))}
            </ol>
          </Section>
        </div>
      </div>
    </>
  );
}
