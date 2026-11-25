import type { Metadata } from "next";
import { ScrollText } from "lucide-react";
import { FilterBar } from "@/components/common/filter-bar";
import { EmptyState, PageHeader } from "@/components/common/layout";
import { Pagination } from "@/components/common/pagination";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/domain/time";
import { listAuditLogs } from "@/services/admin";

export const metadata: Metadata = { title: "Audit log · Admin" };

const ENTITY_TYPES = ["organizations", "food_listings", "donation_offers", "donations", "handover_confirmations", "impact_records", "waste_logs", "reported_issues", "platform_settings", "profiles", "organization_members", "recipient_capabilities", "food_images", "demand_datasets", "forecast_models", "assistant"];

function summarize(data: Record<string, unknown> | null): string {
  if (!data) return "";
  return Object.entries(data)
    .filter(([k]) => !["id", "createdAt", "updatedAt"].includes(k))
    .slice(0, 6)
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`.slice(0, 80))
    .join(" · ");
}

export default async function AuditLogsPage(props: PageProps<"/admin/audit-logs">) {
  const ctx = await requireAdmin();
  const sp = await props.searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const q = { entityType: str(sp.entity), q: str(sp.q), page: Number(str(sp.page) ?? 1) || 1 };
  const result = await listAuditLogs(ctx, q);
  return (
    <>
      <PageHeader title="Audit log" description="Append-only record of every change to organizations, listings, offers, donations, confirmations, impact records, waste logs and settings — written by database triggers." />
      <div className="mb-4">
        <FilterBar search={{ placeholder: "Entity ID or action" }} selects={[{ name: "entity", label: "Entity type", options: [{ value: "all", label: "All entities" }, ...ENTITY_TYPES.map((e) => ({ value: e, label: e.replace(/_/g, " ") }))] }]} />
      </div>
      {result.items.length === 0 ? <EmptyState icon={ScrollText} title="No audit entries match" /> : (
        <div className="overflow-hidden rounded-xl border border-line bg-card shadow-card">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="text-left text-xs text-ink-muted">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-medium">When</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Action</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Actor</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Organization</th>
                  <th scope="col" className="px-5 py-2.5 font-medium">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line align-top">
                {result.items.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap px-5 py-2 text-xs text-ink-muted">{formatDateTime(a.occurredAt)}</td>
                    <td className="px-3 py-2"><code className="font-mono text-xs text-ink">{a.action}</code><p className="font-mono text-[0.65rem] text-ink-muted">{a.entityId?.slice(0, 8)}</p></td>
                    <td className="px-3 py-2 text-xs text-ink-muted">{a.actorName ?? a.actorEmail ?? (a.source === "db_trigger" ? "system" : a.source)}</td>
                    <td className="px-3 py-2 text-xs text-ink-muted">{a.organizationName ?? "—"}</td>
                    <td className="max-w-md px-5 py-2 text-xs text-ink-muted"><span className="line-clamp-2 break-all">{summarize(a.newData) || summarize(a.oldData)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line px-5 py-3"><Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath="/admin/audit-logs" params={{ entity: q.entityType, q: q.q }} /></div>
        </div>
      )}
    </>
  );
}
