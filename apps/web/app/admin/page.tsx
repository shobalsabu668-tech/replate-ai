import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Building2, Flag, HandHeart, Leaf, ListChecks, ShieldAlert, Trash2 } from "lucide-react";
import { TimeSeriesChart } from "@/components/charts/chart-kit";
import { EmptyState, PageHeader, Section, StatCard } from "@/components/common/layout";
import { DonationStatusBadge, ListingStatusBadge } from "@/components/common/status";
import { RangeControls } from "@/components/features/analytics/range-controls";
import { requireAdmin } from "@/lib/auth/guards";
import { formatTotals, round } from "@/lib/domain/units";
import { listOrganizations, suspiciousActivity } from "@/services/admin";
import { platformAnalytics, resolveRange } from "@/services/analytics";

export const metadata: Metadata = { title: "Platform administration" };

export default async function AdminOverviewPage(props: PageProps<"/admin">) {
  const ctx = await requireAdmin();
  const sp = await props.searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const range = resolveRange(str(sp.range), "UTC", { from: str(sp.from), to: str(sp.to) });
  const [p, flags, queue] = await Promise.all([platformAnalytics(ctx, range), suspiciousActivity(ctx), listOrganizations(ctx, { status: "pending" })]);
  return (
    <>
      <PageHeader title="Platform overview" description="Activity, verification and risk across every organization. Demo organizations are included and labelled." />
      <RangeControls basePath="/admin" preset={range.preset} from={range.from} to={range.to} showUnit={false} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Organizations" value={p.orgs.businesses + p.orgs.recipients} sub={`${p.orgs.businesses} businesses · ${p.orgs.recipients} recipients · ${p.demoShare.demoOrgs} demo`} icon={Building2} href="/admin/organizations" />
        <StatCard label="Awaiting verification" value={p.orgs.pending} sub={`${p.orgs.suspended} suspended · ${p.orgs.rejected} rejected`} icon={ShieldAlert} href="/admin/organizations?status=pending" />
        <StatCard label="Redistributed (verified)" value={formatTotals({ kg: round(p.impact.kg, 1), portions: round(p.impact.portions, 0) }, "0")} sub={`${p.impact.count} donations · ${p.impact.demoCount} demo`} icon={Leaf} basis="verified" emphasis />
        <StatCard label="Open reports" value={p.reports.open} sub={`${p.reports.investigating} investigating`} icon={Flag} href="/admin/reports" />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Section title="Monthly verified redistribution" description="All organizations, kg (portions are listed in the table view).">
          <TimeSeriesChart ariaLabel="Platform monthly redistribution" data={p.monthly.map((m) => ({ day: m.month, kg: round(m.kg, 1), portions: round(m.portions, 0) }))} xKey="day" unit="kg" series={[{ key: "kg", label: "Redistributed (kg)", slot: 1, kind: "bar" }]} />
        </Section>
        <Section title="Verification queue" actions={<Link href="/admin/organizations?status=pending" className="text-sm font-medium text-emerald-700 hover:underline">Review all</Link>} bodyClassName="p-0">
          {queue.items.length === 0 ? <div className="p-5"><EmptyState icon={ShieldAlert} title="No organizations awaiting verification" /></div> : (
            <ul className="divide-y divide-line">
              {queue.items.slice(0, 6).map((o) => (
                <li key={o.id}><Link href={`/admin/organizations/${o.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-muted/50">
                  <span className="min-w-0"><span className="block truncate text-sm font-medium text-ink">{o.name}</span><span className="text-xs capitalize text-ink-muted">{o.kind} · {o.city}</span></span>
                  <span className="text-xs text-emerald-700">Review</span>
                </Link></li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Section title="Suspicious activity indicators" description="Explainable rules — review, don't auto-punish." className="xl:col-span-1" bodyClassName="p-0">
          {flags.length === 0 ? <div className="p-5"><EmptyState icon={AlertTriangle} title="Nothing flagged" /></div> : (
            <ul className="divide-y divide-line">
              {flags.map((f, i) => (
                <li key={i}><Link href={`/admin/organizations/${f.organizationId}`} className="flex gap-3 px-5 py-3 hover:bg-muted/50">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  <span><span className="block text-sm font-medium text-ink">{f.organizationName}</span><span className="text-xs text-ink-muted">{f.detail} ({f.count})</span></span>
                </Link></li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Listings by status" bodyClassName="p-5">
          <ul className="flex flex-col gap-2">{p.listingsByStatus.map((s) => <li key={s.status} className="flex items-center justify-between text-sm"><ListingStatusBadge status={s.status} /><span className="tabular text-ink">{s.n}</span></li>)}</ul>
          <Link href="/admin/listings" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:underline"><ListChecks className="size-4" aria-hidden /> Monitor listings</Link>
        </Section>
        <Section title="Donations by status" bodyClassName="p-5">
          <ul className="flex flex-col gap-2">{p.donationsByStatus.map((s) => <li key={s.status} className="flex items-center justify-between text-sm"><DonationStatusBadge status={s.status} /><span className="tabular text-ink">{s.n}</span></li>)}</ul>
          <p className="mt-4 flex items-center gap-2 text-xs text-ink-muted"><Trash2 className="size-3.5" aria-hidden /> Recorded waste in period: {formatTotals({ kg: round(p.waste.kg, 1), portions: round(p.waste.portions, 0) }, "0")} ({p.waste.count} logs)</p>
          <Link href="/admin/donations" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:underline"><HandHeart className="size-4" aria-hidden /> Monitor donations</Link>
        </Section>
      </div>
    </>
  );
}
