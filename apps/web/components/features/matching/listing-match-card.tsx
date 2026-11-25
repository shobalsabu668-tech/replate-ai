import Link from "next/link";
import { Clock, ImageOff, Thermometer } from "lucide-react";
import { Pill } from "@/components/common/status";
import { RequestFoodDialog } from "@/components/features/donations/dialogs";
import { labelFor } from "@/lib/domain/constants";
import { formatDateTime, formatRelative } from "@/lib/domain/time";
import { formatQuantity, round } from "@/lib/domain/units";
import type { RankedListing } from "@/services/matching";
import { ComponentBars, DistanceLabel, MatchReasons, ScoreBadge } from "./match-card";

/** A listing as seen by a recipient, with its Match AI explanation. */
export function ListingMatchCard({ result, timezone, canRequest }: { result: RankedListing; timezone: string; canRequest: boolean }) {
  const l = result.listing;
  const img = l.images[0]?.url;
  return (
    <article className="flex flex-col gap-4 rounded-xl border border-line bg-card p-4 shadow-card sm:flex-row">
      <Link href={`/app/recipient/listings/${l.id}`} className="block size-full shrink-0 overflow-hidden rounded-lg border border-line bg-muted sm:size-28" aria-hidden tabIndex={-1}>
        {img ? <img src={img} alt="" className="aspect-[4/3] size-full object-cover sm:aspect-auto" /> : <span className="grid h-20 w-full place-items-center text-ink-muted/60 sm:size-full"><ImageOff className="size-5" /></span>}
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start gap-3">
          <ScoreBadge score={result.score} size="sm" />
          <div className="min-w-0 flex-1">
            <Link href={`/app/recipient/listings/${l.id}`} className="font-semibold text-ink hover:text-emerald-700">{l.title}</Link>
            <p className="mt-0.5 text-xs text-ink-muted">{l.businessName} · {labelFor("category", l.category)} · {formatQuantity(l.quantity, l.unit)}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {l.isDemo && <Pill tone="brand" dot={false}>Demo</Pill>}
            {l.status === "reserved" && !l.myPending && <Pill tone="info">Others interested</Pill>}
          </div>
        </div>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1"><Clock className="size-3" aria-hidden /> Collect by {formatDateTime(l.collectionDeadline, timezone)} ({formatRelative(l.collectionDeadline)})</span>
          <span className="inline-flex items-center gap-1"><Thermometer className="size-3" aria-hidden /> {labelFor("storage", l.storageRequirement)}</span>
          <DistanceLabel km={result.distanceKm} status={result.distanceStatus} />
        </p>
        <div className="mt-3">
          <MatchReasons eligible={result.eligible} explanation={result.explanation} ineligibilityReasons={result.ineligibilityReasons} />
        </div>
        {result.components && <div className="mt-3 max-w-md"><ComponentBars components={result.components} weights={result.appliedWeights} /></div>}
      </div>
      <div className="flex shrink-0 flex-col items-stretch gap-2 sm:w-44 sm:items-end">
        {l.myDonation ? (
          <Link href={`/app/donations/${l.myDonation.id}`} className="text-sm font-medium text-emerald-700 hover:underline">View your donation</Link>
        ) : l.myPending ? (
          <Pill tone="warning">{l.myPending.direction === "offer" ? "Offer waiting for you" : "Request sent"}</Pill>
        ) : result.eligible && canRequest ? (
          <RequestFoodDialog className="h-9" listingId={l.id} title={l.title} maxQuantity={l.quantity} suggestedQuantity={round(Math.min(l.quantity, result.acceptableQuantity), 2)} unit={l.unit} matchScore={result.score} />
        ) : null}
        <Link href={`/app/recipient/listings/${l.id}`} className="text-xs font-medium text-ink-muted hover:text-ink sm:text-right">Full details & handling</Link>
      </div>
    </article>
  );
}
