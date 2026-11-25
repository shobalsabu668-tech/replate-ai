import type { Metadata } from "next";
import { HandHeart } from "lucide-react";
import { adminCancelDonationAction } from "@/app/actions/admin";
import { ActionButton } from "@/components/common/action-button";
import { FilterBar } from "@/components/common/filter-bar";
import { EmptyState, PageHeader } from "@/components/common/layout";
import { Pagination } from "@/components/common/pagination";
import { DonationStatusBadge, Pill } from "@/components/common/status";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/domain/time";
import { formatQuantity } from "@/lib/domain/units";
import { listAllDonations } from "@/services/admin";

export const metadata: Metadata = { title: "Donations · Admin" };

export default async function AdminDonationsPage(props: PageProps<"/admin/donations">) {
  const ctx = await requireAdmin();
  const sp = await props.searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const q = { status: str(sp.status), flagged: str(sp.flagged) === "1", page: Number(str(sp.page) ?? 1) || 1 };
  const result = await listAllDonations(ctx, q);
  return (
    <>
      <PageHeader title="Donations" description="Monitor donation transactions. “Needs attention” shows cancellations, handover discrepancies and active donations past their deadline." />
      <div className="mb-4">
        <FilterBar selects={[
          { name: "status", label: "Status", options: [{ value: "all", label: "All statuses" }, ...["accepted", "pickup_scheduled", "handover_pending", "completed", "cancelled"].map((s) => ({ value: s, label: s.replace(/_/g, " ") }))] },
          { name: "flagged", label: "Attention", options: [{ value: "all", label: "All donations" }, { value: "1", label: "Needs attention" }] },
        ]} />
      </div>
      {result.items.length === 0 ? <EmptyState icon={HandHeart} title="No donations match" /> : (
        <div className="overflow-hidden rounded-xl border border-line bg-card shadow-card">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="text-left text-xs text-ink-muted">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-medium">Donation</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Business → recipient</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Accepted</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.items.map((d) => (
                  <tr key={d.id}>
                    <td className="px-5 py-2.5">
                      <p className="font-medium text-ink">{d.listingTitle}</p>
                      <p className="flex flex-wrap gap-1.5 text-xs text-ink-muted">
                        {formatQuantity(d.quantity, d.unit)}
                        {d.isDemo && <Pill tone="brand" dot={false}>Demo</Pill>}
                        {d.overdue && <Pill tone="danger">Past deadline</Pill>}
                        {(d.discrepancy ?? 0) > 0 && <Pill tone="warning">Discrepancy {formatQuantity(d.discrepancy!, d.unit)}</Pill>}
                        {d.cancellationReason && <span>· {d.cancellationReason}</span>}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-ink-muted">{d.businessName} → {d.recipientName}</td>
                    <td className="px-3 py-2.5 text-ink-muted">{formatDateTime(d.acceptedAt)}</td>
                    <td className="px-3 py-2.5"><DonationStatusBadge status={d.status} /></td>
                    <td className="px-5 py-2 text-right">
                      {["accepted", "pickup_scheduled", "handover_pending"].includes(d.status) && (
                        <ActionButton variant="ghost" className="h-8 text-danger" action={adminCancelDonationAction} payload={{ donationId: d.id }} reasonKey="reason"
                          confirm={{ title: "Cancel this donation?", description: "Both organizations are notified. Use this to resolve disputes or stuck handovers.", destructive: true, confirmLabel: "Cancel donation", reason: { label: "Reason", required: true, minLength: 5 } }}>
                          Cancel
                        </ActionButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line px-5 py-3"><Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath="/admin/donations" params={{ status: q.status, flagged: q.flagged ? "1" : undefined }} /></div>
        </div>
      )}
    </>
  );
}
