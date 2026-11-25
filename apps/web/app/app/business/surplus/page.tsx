import type { Metadata } from "next";
import Link from "next/link";
import { Clock, ImageOff, Package, PackagePlus } from "lucide-react";
import { FilterBar } from "@/components/common/filter-bar";
import { EmptyState, PageHeader } from "@/components/common/layout";
import { Pagination } from "@/components/common/pagination";
import { ListingStatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { requireOrgKind } from "@/lib/auth/guards";
import { labelFor } from "@/lib/domain/constants";
import { formatDateTime, formatRelative } from "@/lib/domain/time";
import { formatQuantity } from "@/lib/domain/units";
import { listOwnListings } from "@/services/listings";

export const metadata: Metadata = { title: "Surplus food" };

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "open", label: "Open (available or reserved)" },
  { value: "active", label: "In progress (accepted → handover)" },
  { value: "draft", label: "Drafts" },
  { value: "completed", label: "Completed" },
  { value: "expired", label: "Expired" },
  { value: "cancelled", label: "Cancelled" },
];

export default async function SurplusListPage(props: PageProps<"/app/business/surplus">) {
  const ctx = await requireOrgKind("business");
  const sp = await props.searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const query = {
    status: str(sp.status),
    q: str(sp.q),
    sort: (str(sp.sort) as "deadline" | "newest" | "quantity") ?? "deadline",
    page: Number(str(sp.page) ?? 1) || 1,
  };
  const result = await listOwnListings(ctx, query);
  const tz = ctx.organization.timezone;

  return (
    <>
      <PageHeader
        title="Surplus food"
        description="Every listing your organization has created, with its live status."
        actions={
          <Button asChild className="h-9">
            <Link href="/app/business/surplus/new"><PackagePlus className="size-4" aria-hidden /> Add surplus food</Link>
          </Button>
        }
      />
      <div className="mb-4">
        <FilterBar
          search={{ placeholder: "Search listings" }}
          selects={[
            { name: "status", label: "Filter by status", options: STATUS_OPTIONS },
            { name: "sort", label: "Sort", defaultValue: "deadline", options: [{ value: "deadline", label: "Sort: deadline" }, { value: "newest", label: "Sort: newest" }, { value: "quantity", label: "Sort: quantity" }] },
          ]}
        />
      </div>

      {result.items.length === 0 ? (
        <EmptyState
          icon={Package}
          title={query.q || query.status ? "No listings match these filters" : "No surplus listed yet"}
          description={query.q || query.status ? "Try a different search or status." : "When you have food left over, list it here and REPLATE AI will find eligible recipients."}
          action={!query.q && !query.status ? <Button asChild className="h-9"><Link href="/app/business/surplus/new">Add surplus food</Link></Button> : undefined}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-card shadow-card">
          <ul className="divide-y divide-line">
            {result.items.map((l) => (
              <li key={l.id}>
                <Link href={`/app/business/surplus/${l.id}`} className="flex items-center gap-4 px-4 py-3.5 hover:bg-muted/50 sm:px-5">
                  <div className="hidden size-14 shrink-0 overflow-hidden rounded-lg border border-line bg-muted sm:block">
                    {l.imageUrl ? (
                      <img src={l.imageUrl} alt="" className="size-full object-cover" />
                    ) : (
                      <span className="grid size-full place-items-center text-ink-muted/60"><ImageOff className="size-4" aria-hidden /></span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium text-ink">{l.title}</p>
                      {l.isDemo && <span className="rounded bg-lime-50 px-1.5 py-0.5 text-[0.65rem] font-medium text-forest">Demo</span>}
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {labelFor("category", l.category)} · {formatQuantity(l.quantity, l.unit)} · {labelFor("storage", l.storageRequirement)}
                      {l.pendingOffers > 0 && <span className="font-medium text-info"> · {l.pendingOffers} pending offer{l.pendingOffers === 1 ? "" : "s"}/request{l.pendingOffers === 1 ? "" : "s"}</span>}
                    </p>
                  </div>
                  <div className="hidden text-right text-xs text-ink-muted md:block">
                    <p className="flex items-center justify-end gap-1"><Clock className="size-3" aria-hidden /> {formatDateTime(l.collectionDeadline, tz)}</p>
                    <p>{["available", "reserved", "accepted", "pickup_scheduled"].includes(l.status) ? formatRelative(l.collectionDeadline) : " "}</p>
                  </div>
                  <ListingStatusBadge status={l.status} />
                </Link>
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-5 py-3">
            <Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath="/app/business/surplus" params={{ status: query.status, q: query.q, sort: query.sort }} />
          </div>
        </div>
      )}
    </>
  );
}
