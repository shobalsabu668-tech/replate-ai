import Link from "next/link";
import { ArrowRight, Inbox } from "lucide-react";
import { withdrawOfferAction } from "@/app/actions/donations";
import { ActionButton } from "@/components/common/action-button";
import { EmptyState } from "@/components/common/layout";
import { DonationStatusBadge, OfferStatusBadge, Pill } from "@/components/common/status";
import { labelFor } from "@/lib/domain/constants";
import { formatDateTime, formatRelative } from "@/lib/domain/time";
import { formatQuantity } from "@/lib/domain/units";
import type { DonationRow, OfferRow } from "@/services/donations";
import { RespondButtons } from "./dialogs";

export function TabLinks({ base, tabs, active }: { base: string; tabs: { key: string; label: string; count?: number }[]; active: string }) {
  return (
    <div role="tablist" aria-label="Sections" className="relative mb-4 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <Link
          key={t.key}
          role="tab"
          aria-selected={active === t.key}
          href={`${base}?tab=${t.key}`}
          className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium ${active === t.key ? "border-emerald text-forest" : "border-transparent text-ink-muted hover:text-ink"}`}
        >
          {t.label}
          {t.count !== undefined && t.count > 0 && <span className="rounded-full bg-muted px-1.5 text-xs text-ink">{t.count}</span>}
        </Link>
      ))}
    </div>
  );
}

export function OfferList({
  offers,
  viewer,
  timezone,
  emptyTitle,
}: {
  offers: OfferRow[];
  viewer: "business" | "recipient";
  timezone: string;
  emptyTitle: string;
}) {
  if (offers.length === 0) return <EmptyState icon={Inbox} title={emptyTitle} />;
  return (
    <ul className="overflow-hidden rounded-xl border border-line bg-card shadow-card divide-y divide-line">
      {offers.map((o) => {
        const canRespond = o.status === "pending" && ((viewer === "recipient" && o.direction === "offer") || (viewer === "business" && o.direction === "request"));
        const canWithdraw = o.status === "pending" && ((viewer === "business" && o.direction === "offer") || (viewer === "recipient" && o.direction === "request"));
        const listingHref = viewer === "business" ? `/app/business/surplus/${o.listingId}` : `/app/recipient/listings/${o.listingId}`;
        return (
          <li key={o.id} className="flex flex-col gap-3 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={listingHref} className="font-medium text-ink hover:text-emerald-700">{o.listingTitle}</Link>
                <Pill tone="neutral" dot={false}>{o.direction === "offer" ? "Offer" : "Request"}</Pill>
                {o.isDemo && <Pill tone="brand" dot={false}>Demo</Pill>}
              </div>
              <p className="mt-0.5 text-xs text-ink-muted">
                {o.direction === "offer" ? (viewer === "business" ? `To ${o.counterpartyName}` : `From ${o.counterpartyName}`) : viewer === "business" ? `From ${o.counterpartyName}` : `To ${o.counterpartyName}`}
                {" · "}{formatQuantity(o.quantity, o.unit)} · {labelFor("category", o.listingCategory)}
                {o.matchScore !== null && ` · match ${Math.round(o.matchScore * 100)}`}
                {o.status === "pending" ? ` · expires ${formatRelative(o.expiresAt)}` : ` · ${formatDateTime(o.respondedAt ?? o.createdAt, timezone)}`}
              </p>
              {o.message && <p className="mt-1 text-xs italic text-ink-muted">“{o.message}”</p>}
              {o.responseNote && o.status !== "pending" && <p className="mt-1 text-xs text-ink-muted">Note: {o.responseNote}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <OfferStatusBadge status={o.status} />
              {canRespond && <RespondButtons offerId={o.id} quantity={o.quantity} unit={o.unit} kind={o.direction} />}
              {canWithdraw && (
                <ActionButton variant="ghost" className="h-8" action={withdrawOfferAction} payload={{ offerId: o.id }} confirm={{ title: `Withdraw this ${o.direction}?`, confirmLabel: "Withdraw" }}>
                  Withdraw
                </ActionButton>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function DonationList({ donations, viewer, timezone, emptyTitle }: { donations: DonationRow[]; viewer: "business" | "recipient"; timezone: string; emptyTitle: string }) {
  if (donations.length === 0) return <EmptyState icon={Inbox} title={emptyTitle} />;
  return (
    <ul className="overflow-hidden rounded-xl border border-line bg-card shadow-card divide-y divide-line">
      {donations.map((d) => {
        const mine = d.confirmedParties.includes(viewer);
        return (
          <li key={d.id}>
            <Link href={`/app/donations/${d.id}`} className="flex flex-col gap-2 px-4 py-3.5 hover:bg-muted/50 sm:flex-row sm:items-center sm:px-5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium text-ink">{d.listingTitle}</p>
                  {d.isDemo && <Pill tone="brand" dot={false}>Demo</Pill>}
                </div>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {viewer === "business" ? `To ${d.counterpartyName}` : `From ${d.counterpartyName}`} · {formatQuantity(d.quantity, d.unit)}
                  {d.status === "completed" && d.verifiedQuantity !== null && ` · ${formatQuantity(d.verifiedQuantity, d.unit)} verified`}
                  {d.status === "pickup_scheduled" && d.scheduledPickupAt && ` · pickup ${formatDateTime(d.scheduledPickupAt, timezone)}`}
                  {d.status === "accepted" && ` · deadline ${formatRelative(d.collectionDeadline)}`}
                  {d.status === "handover_pending" && (mine ? " · waiting for the other organization" : " · your confirmation is needed")}
                  {d.status === "completed" && d.completedAt && ` · completed ${formatDateTime(d.completedAt, timezone)}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <DonationStatusBadge status={d.status} />
                <ArrowRight className="size-4 text-ink-muted" aria-hidden />
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
