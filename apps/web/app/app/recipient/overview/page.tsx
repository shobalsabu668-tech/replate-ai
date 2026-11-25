import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarClock, Gauge, Inbox, Leaf, PackageCheck, Target } from "lucide-react";
import { EmptyState, Notice, PageHeader, Section, StatCard } from "@/components/common/layout";
import { DonationStatusBadge } from "@/components/common/status";
import { RespondButtons } from "@/components/features/donations/dialogs";
import { ListingMatchCard } from "@/components/features/matching/listing-match-card";
import { Button } from "@/components/ui/button";
import { requireOrgKind } from "@/lib/auth/guards";
import { formatDateTime, formatRelative } from "@/lib/domain/time";
import { formatQuantity, formatTotals, round } from "@/lib/domain/units";
import { recipientOverview } from "@/services/dashboard";

export const metadata: Metadata = { title: "Recipient overview" };

export default async function RecipientOverviewPage(props: PageProps<"/app/recipient/overview">) {
  const ctx = await requireOrgKind("recipient");
  const sp = await props.searchParams;
  const tz = ctx.organization.timezone;
  const data = await recipientOverview(ctx);
  const profile = data.matches.profile;
  const remainingKg = profile ? Math.max(0, profile.capacityKgPerDay - profile.committedKgToday) : 0;
  const remainingPortions = profile ? Math.max(0, profile.capacityPortionsPerDay - profile.committedPortionsToday) : 0;
  const verified = ctx.organization.status === "verified";

  return (
    <>
      <PageHeader
        title={ctx.organization.name}
        description="Food you can receive now, offers waiting for you, and your upcoming pickups."
        actions={<Button asChild className="h-9"><Link href="/app/recipient/matches"><Target className="size-4" aria-hidden /> Browse available food</Link></Button>}
      />
      {sp.welcome === "1" && (
        <Notice tone="success" className="mb-6" title="Your organization has been created">
          An administrator will verify it shortly. Meanwhile, review your receiving capabilities in Organization Settings.
        </Notice>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Compatible food available" value={verified ? data.matches.results.length : "—"} sub={verified ? `of ${data.matches.total} open listings` : "After verification"} icon={Target} basis="recorded" href="/app/recipient/matches" />
        <StatCard label="Offers awaiting your response" value={data.pendingOffers.length} sub="Accept or decline" icon={Inbox} basis="recorded" href="/app/recipient/donations?tab=offers" />
        <StatCard label="Received this month" value={formatTotals({ kg: round(data.receivedMonth.kg, 1), portions: round(data.receivedMonth.portions, 0) }, "0 kg")} sub={`${data.receivedMonth.count} completed · ${data.completed} all time`} icon={Leaf} basis="verified" emphasis href="/app/recipient/impact" />
        <StatCard label="Capacity remaining today" value={profile ? formatTotals({ kg: round(remainingKg, 1), portions: round(remainingPortions, 0) }, "Fully committed") : "—"} sub={profile ? `of ${formatTotals({ kg: profile.capacityKgPerDay, portions: profile.capacityPortionsPerDay })}` : "Not configured"} icon={Gauge} basis="recorded" href="/app/settings#capabilities" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Section title="Recommended for you" description="Top matches right now." actions={<Button asChild variant="ghost" className="h-8"><Link href="/app/recipient/matches">See all <ArrowRight className="size-4" aria-hidden /></Link></Button>} bodyClassName="p-4">
          {!verified ? (
            <EmptyState icon={Target} title="Available after verification" />
          ) : data.matches.results.length === 0 ? (
            <EmptyState icon={Target} title="No compatible food right now" description="You'll be notified when a business offers you food." />
          ) : (
            <div className="flex flex-col gap-3">
              {data.matches.results.slice(0, 3).map((r) => <ListingMatchCard key={r.listing.id} result={r} timezone={tz} canRequest={verified} />)}
            </div>
          )}
        </Section>
        <div className="flex flex-col gap-6">
          <Section title="Offers waiting for you" bodyClassName="p-0">
            {data.pendingOffers.length === 0 ? (
              <div className="p-5"><EmptyState icon={Inbox} title="No pending offers" /></div>
            ) : (
              <ul className="divide-y divide-line">
                {data.pendingOffers.map((o) => (
                  <li key={o.id} className="flex flex-col gap-2 px-5 py-3">
                    <div>
                      <Link href={`/app/recipient/listings/${o.listingId}`} className="text-sm font-medium text-ink hover:text-emerald-700">{o.listingTitle}</Link>
                      <p className="text-xs text-ink-muted">{o.businessName} · {formatQuantity(o.quantity, o.unit)} · expires {formatRelative(o.expiresAt)}</p>
                    </div>
                    <RespondButtons offerId={o.id} quantity={o.quantity} unit={o.unit} kind="offer" />
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Upcoming pickups" bodyClassName="p-0">
            {data.upcoming.length === 0 ? (
              <div className="p-5"><EmptyState icon={CalendarClock} title="No pickups in progress" /></div>
            ) : (
              <ul className="divide-y divide-line">
                {data.upcoming.map((d) => (
                  <li key={d.id}>
                    <Link href={`/app/donations/${d.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/50">
                      <PackageCheck className="size-4 shrink-0 text-emerald" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{d.listingTitle}</p>
                        <p className="text-xs text-ink-muted">{d.businessName} · {formatQuantity(d.quantity, d.unit)} · {d.scheduledPickupAt ? `pickup ${formatDateTime(d.scheduledPickupAt, tz)}` : `collect by ${formatDateTime(d.deadline, tz)}`}</p>
                      </div>
                      <DonationStatusBadge status={d.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
