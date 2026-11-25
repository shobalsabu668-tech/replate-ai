import type { Metadata } from "next";
import Link from "next/link";
import { Settings2, Target } from "lucide-react";
import { FilterBar } from "@/components/common/filter-bar";
import { EmptyState, Notice, PageHeader } from "@/components/common/layout";
import { ListingMatchCard } from "@/components/features/matching/listing-match-card";
import { Button } from "@/components/ui/button";
import { requireOrgKind } from "@/lib/auth/guards";
import { FOOD_CATEGORIES } from "@/lib/domain/constants";
import { rankListingsForMe } from "@/services/matching";

export const metadata: Metadata = { title: "Available food" };

export default async function MatchesPage(props: PageProps<"/app/recipient/matches">) {
  const ctx = await requireOrgKind("recipient");
  const sp = await props.searchParams;
  const str = (v: unknown) => (typeof v === "string" && v !== "all" ? v : undefined);
  const num = (v: unknown) => (str(v) && Number.isFinite(Number(v)) ? Number(v) : undefined);
  const filters = {
    category: str(sp.category),
    maxDistanceKm: num(sp.distance),
    deadlineWithinHours: num(sp.deadline),
    minQuantity: num(sp.min),
    compatibility: (str(sp.compat) === "all" ? "all" : str(sp.compat) ?? "eligible") as "eligible" | "all",
  };
  if (sp.compat === "all") filters.compatibility = "all";
  const verified = ctx.organization.status === "verified";
  const { profile, results, total } = await rankListingsForMe(ctx, filters);

  return (
    <>
      <PageHeader
        title="Available food"
        description="Open surplus from verified businesses, ranked by Match AI for your organization's capacity, pickup hours, location, preferences and handling."
        actions={
          <Button asChild variant="outline" className="h-9">
            <Link href="/app/settings#capabilities"><Settings2 className="size-4" aria-hidden /> Receiving capabilities</Link>
          </Button>
        }
      />
      {!verified && (
        <Notice tone="warning" className="mb-6" title="Available after verification">
          Food listings become visible once a platform administrator verifies your organization. You&apos;ll get a notification.
        </Notice>
      )}
      {verified && !profile && (
        <Notice tone="warning" className="mb-6" title="Receiving capabilities missing">
          Set your capacity and accepted categories so Match AI can rank food for you.
        </Notice>
      )}
      <div className="mb-4">
        <FilterBar
          selects={[
            { name: "compat", label: "Compatibility", defaultValue: "eligible", options: [{ value: "eligible", label: "Eligible for us" }, { value: "all", label: "Show all, with reasons" }] },
            { name: "category", label: "Category", options: [{ value: "all", label: "All categories" }, ...FOOD_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))] },
            { name: "distance", label: "Distance", options: [{ value: "all", label: "Any distance" }, { value: "2", label: "Within 2 km" }, { value: "5", label: "Within 5 km" }, { value: "10", label: "Within 10 km" }, { value: "25", label: "Within 25 km" }] },
            { name: "deadline", label: "Deadline", options: [{ value: "all", label: "Any deadline" }, { value: "2", label: "Due within 2 h" }, { value: "6", label: "Due within 6 h" }, { value: "24", label: "Due within 24 h" }] },
            { name: "min", label: "Minimum quantity", options: [{ value: "all", label: "Any quantity" }, { value: "5", label: "≥ 5" }, { value: "10", label: "≥ 10" }, { value: "25", label: "≥ 25" }] },
          ]}
        />
      </div>
      <p className="mb-3 text-xs text-ink-muted">
        Showing {results.length} of {total} open listing{total === 1 ? "" : "s"}. Distances are approximate. Scores: S = 0.30 Capacity + 0.25 Urgency + 0.20 Distance + 0.15 Category + 0.10 Handling.
      </p>
      {results.length === 0 ? (
        <EmptyState icon={Target} title="No matching food right now" description={filters.compatibility === "eligible" ? "Try “Show all, with reasons” to see why open listings don't match, or widen your capabilities." : "There are no open listings at the moment."} />
      ) : (
        <div className="flex flex-col gap-3">
          {results.map((r) => (
            <ListingMatchCard key={r.listing.id} result={r} timezone={ctx.organization.timezone} canRequest={verified} />
          ))}
        </div>
      )}
    </>
  );
}
