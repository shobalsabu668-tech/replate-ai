import type { Metadata } from "next";
import { ListChecks } from "lucide-react";
import { adminCancelListingAction } from "@/app/actions/admin";
import { ActionButton } from "@/components/common/action-button";
import { FilterBar } from "@/components/common/filter-bar";
import { EmptyState, PageHeader } from "@/components/common/layout";
import { Pagination } from "@/components/common/pagination";
import { ListingStatusBadge, Pill } from "@/components/common/status";
import { requireAdmin } from "@/lib/auth/guards";
import { labelFor } from "@/lib/domain/constants";
import { isListingCancellable, LISTING_STATUSES } from "@/lib/domain/listing-lifecycle";
import { formatDateTime } from "@/lib/domain/time";
import { formatQuantity } from "@/lib/domain/units";
import { listAllListings } from "@/services/admin";

export const metadata: Metadata = { title: "Listings · Admin" };

export default async function AdminListingsPage(props: PageProps<"/admin/listings">) {
  const ctx = await requireAdmin();
  const sp = await props.searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const q = { status: str(sp.status), q: str(sp.q), page: Number(str(sp.page) ?? 1) || 1 };
  const result = await listAllListings(ctx, q);
  return (
    <>
      <PageHeader title="Listings" description="Monitor surplus listings across the platform and remove inappropriate ones." />
      <div className="mb-4">
        <FilterBar search={{ placeholder: "Search title or organization" }} selects={[{ name: "status", label: "Status", options: [{ value: "all", label: "All statuses" }, ...LISTING_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, " ") }))] }]} />
      </div>
      {result.items.length === 0 ? <EmptyState icon={ListChecks} title="No listings match" /> : (
        <div className="overflow-hidden rounded-xl border border-line bg-card shadow-card">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="text-left text-xs text-ink-muted">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-medium">Listing</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Business</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Deadline</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.items.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-2.5">
                      <p className="font-medium text-ink">{l.title}</p>
                      <p className="text-xs text-ink-muted">{labelFor("category", l.category)} · {formatQuantity(l.quantity, l.unit)} {l.isDemo && <Pill tone="brand" dot={false} className="ml-1">Demo</Pill>} {l.openReports > 0 && <Pill tone="warning" className="ml-1">{l.openReports} report{l.openReports === 1 ? "" : "s"}</Pill>}</p>
                    </td>
                    <td className="px-3 py-2.5 text-ink-muted">{l.organizationName}</td>
                    <td className="px-3 py-2.5 text-ink-muted">{formatDateTime(l.collectionDeadline)}</td>
                    <td className="px-3 py-2.5"><ListingStatusBadge status={l.status} /></td>
                    <td className="px-5 py-2 text-right">
                      {isListingCancellable(l.status as never) && (
                        <ActionButton variant="ghost" className="h-8 text-danger" action={adminCancelListingAction} payload={{ listingId: l.id }} reasonKey="reason"
                          confirm={{ title: "Remove this listing?", description: "Pending offers are withdrawn and the business is notified.", destructive: true, confirmLabel: "Remove listing", reason: { label: "Reason (shared with the business)", required: true, minLength: 5 } }}>
                          Remove
                        </ActionButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line px-5 py-3"><Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath="/admin/listings" params={{ status: q.status, q: q.q }} /></div>
        </div>
      )}
    </>
  );
}
