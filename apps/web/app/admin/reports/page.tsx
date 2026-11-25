import type { Metadata } from "next";
import { Flag } from "lucide-react";
import { FilterBar } from "@/components/common/filter-bar";
import { EmptyState, PageHeader } from "@/components/common/layout";
import { Pill } from "@/components/common/status";
import { IssueUpdateForm } from "@/components/features/admin/admin-forms";
import { requireAdmin } from "@/lib/auth/guards";
import { labelFor } from "@/lib/domain/constants";
import { formatDateTime } from "@/lib/domain/time";
import { listReports } from "@/services/admin";

export const metadata: Metadata = { title: "Reported issues · Admin" };

const TONE: Record<string, "warning" | "info" | "success" | "neutral"> = { open: "warning", investigating: "info", resolved: "success", dismissed: "neutral" };

export default async function AdminReportsPage(props: PageProps<"/admin/reports">) {
  const ctx = await requireAdmin();
  const sp = await props.searchParams;
  const status = typeof sp.status === "string" ? sp.status : undefined;
  const reports = await listReports(ctx, { status });
  return (
    <>
      <PageHeader title="Reported issues" description="Problems reported by organizations. Reporters are notified when a report's status changes." />
      <div className="mb-4">
        <FilterBar selects={[{ name: "status", label: "Status", options: [{ value: "all", label: "All" }, { value: "open", label: "Open" }, { value: "investigating", label: "Investigating" }, { value: "resolved", label: "Resolved" }, { value: "dismissed", label: "Dismissed" }] }]} />
      </div>
      {reports.length === 0 ? <EmptyState icon={Flag} title="No reports" /> : (
        <ul className="flex flex-col gap-3">
          {reports.map((r) => (
            <li key={r.id} className="rounded-xl border border-line bg-card p-4 shadow-card">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={TONE[r.status] ?? "neutral"} className="capitalize">{r.status}</Pill>
                <span className="text-sm font-semibold text-ink">{labelFor("report", r.category)}</span>
                <span className="text-xs text-ink-muted">· {r.subjectType}{r.subjectOrg ? ` · about ${r.subjectOrg}` : ""} · from {r.reporterOrg ?? r.reporterName ?? "unknown"} · {formatDateTime(r.createdAt)}</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink">{r.description}</p>
              {r.resolutionNote && <p className="mt-2 text-sm text-ink-muted">Resolution: {r.resolutionNote}</p>}
              <div className="mt-3 border-t border-line pt-3"><IssueUpdateForm issueId={r.id} status={r.status} /></div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
