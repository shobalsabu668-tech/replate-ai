import type { Metadata } from "next";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { FilterBar } from "@/components/common/filter-bar";
import { EmptyState, PageHeader } from "@/components/common/layout";
import { Pagination } from "@/components/common/pagination";
import { OrgStatusBadge, Pill } from "@/components/common/status";
import { requireAdmin } from "@/lib/auth/guards";
import { labelFor } from "@/lib/domain/constants";
import { formatDate } from "@/lib/domain/time";
import { listOrganizations } from "@/services/admin";

export const metadata: Metadata = { title: "Organizations · Admin" };

export default async function AdminOrganizationsPage(props: PageProps<"/admin/organizations">) {
  const ctx = await requireAdmin();
  const sp = await props.searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const q = { status: str(sp.status), kind: str(sp.kind), q: str(sp.q), page: Number(str(sp.page) ?? 1) || 1 };
  const result = await listOrganizations(ctx, q);
  return (
    <>
      <PageHeader title="Organizations" description="Verify new organizations, and suspend or reinstate existing ones. Pending organizations are listed first." />
      <div className="mb-4">
        <FilterBar
          search={{ placeholder: "Search name, city or email" }}
          selects={[
            { name: "status", label: "Status", options: [{ value: "all", label: "All statuses" }, { value: "pending", label: "Pending" }, { value: "verified", label: "Verified" }, { value: "suspended", label: "Suspended" }, { value: "rejected", label: "Rejected" }] },
            { name: "kind", label: "Type", options: [{ value: "all", label: "All types" }, { value: "business", label: "Food businesses" }, { value: "recipient", label: "Recipients" }] },
          ]}
        />
      </div>
      {result.items.length === 0 ? <EmptyState icon={Building2} title="No organizations match" /> : (
        <div className="overflow-hidden rounded-xl border border-line bg-card shadow-card">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="text-left text-xs text-ink-muted">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-medium">Organization</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Contact</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Listings</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Donations</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                  <th scope="col" className="px-5 py-2.5 font-medium">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.items.map((o) => (
                  <tr key={o.id} className="hover:bg-muted/40">
                    <td className="px-5 py-2.5">
                      <Link href={`/admin/organizations/${o.id}`} className="font-medium text-ink hover:text-emerald-700">{o.name}</Link>
                      <div className="mt-0.5 flex flex-wrap gap-1.5 text-xs text-ink-muted">
                        <span className="capitalize">{o.kind}</span>· <span>{labelFor("orgType", o.orgType)}</span>· <span>{o.city}</span>
                        {o.isDemo && <Pill tone="brand" dot={false}>Demo</Pill>}
                        {o.openReports > 0 && <Pill tone="warning">{o.openReports} open report{o.openReports === 1 ? "" : "s"}</Pill>}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-ink-muted">{o.contactName}<br />{o.contactEmail}</td>
                    <td className="px-3 py-2.5 text-right tabular">{o.listings}</td>
                    <td className="px-3 py-2.5 text-right tabular">{o.donations}</td>
                    <td className="px-3 py-2.5"><OrgStatusBadge status={o.status} /></td>
                    <td className="px-5 py-2.5 text-ink-muted">{formatDate(o.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line px-5 py-3"><Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath="/admin/organizations" params={{ status: q.status, kind: q.kind, q: q.q }} /></div>
        </div>
      )}
    </>
  );
}
