import type { Metadata } from "next";
import { HandHeart, Leaf, Target } from "lucide-react";
import { CategoryBars, TimeSeriesChart } from "@/components/charts/chart-kit";
import { PageHeader, Section, StatCard } from "@/components/common/layout";
import { RangeControls } from "@/components/features/analytics/range-controls";
import { requireOrgKind } from "@/lib/auth/guards";
import { labelFor } from "@/lib/domain/constants";
import { formatPercent } from "@/lib/domain/forecast/metrics";
import { formatDate } from "@/lib/domain/time";
import { formatTotals, round } from "@/lib/domain/units";
import { recipientAnalytics, resolveRange } from "@/services/analytics";

export const metadata: Metadata = { title: "Impact" };

export default async function RecipientImpactPage(props: PageProps<"/app/recipient/impact">) {
  const ctx = await requireOrgKind("recipient");
  const sp = await props.searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const range = resolveRange(str(sp.range), ctx.organization.timezone, { from: str(sp.from), to: str(sp.to) });
  const unit = str(sp.unit) === "kg" ? "kg" : "portions";
  const a = await recipientAnalytics(ctx, range);
  const pick = (kg: number, portions: number) => round(unit === "kg" ? kg : portions, 2);
  return (
    <>
      <PageHeader title="Received food & impact" description={`${formatDate(range.from)} – ${formatDate(range.to)}. Received food counts only donations whose handover both organizations confirmed.`} />
      <RangeControls basePath="/app/recipient/impact" preset={range.preset} from={range.from} to={range.to} unit={unit} />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Received (verified)" value={formatTotals({ kg: round(a.received.kg, 1), portions: round(a.received.portions, 0) }, "0")} sub={`${a.received.count} completed donations`} icon={Leaf} basis="verified" emphasis />
        <StatCard label="Accepted" value={formatTotals({ kg: round(a.accepted.kg, 1), portions: round(a.accepted.portions, 0) }, "0")} sub={`${a.accepted.count} donations accepted`} icon={HandHeart} basis="recorded" />
        <StatCard label="Completion rate" value={formatPercent(a.donations.successRate, 0)} sub={`${a.donations.completed} completed · ${a.donations.cancelled} cancelled`} icon={Target} basis="recorded" />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Section title="Received per day" description={`In ${unit}.`}>
          <TimeSeriesChart ariaLabel="Food received per day" data={a.daily.map((d) => ({ day: d.day, received: pick(d.kg, d.portions) }))} xKey="day" unit={unit} series={[{ key: "received", label: "Received (verified)", slot: 1, kind: "bar" }]} emptyMessage="Nothing received in this period." />
        </Section>
        <Section title="Monthly totals" description={`Last 12 months, in ${unit}.`}>
          <TimeSeriesChart ariaLabel="Food received per month" data={a.monthly.map((m) => ({ day: m.month, received: pick(m.kg, m.portions) }))} xKey="day" unit={unit} series={[{ key: "received", label: "Received (verified)", slot: 1, kind: "bar" }]} emptyMessage="Nothing received yet." />
        </Section>
        <Section title="By category" description={`In ${unit}.`}>
          <CategoryBars ariaLabel="Food received by category" data={a.byCategory.map((c) => ({ name: labelFor("category", c.category), received: pick(c.kg, c.portions) }))} categoryKey="name" unit={unit} series={[{ key: "received", label: "Received", slot: 1 }]} emptyMessage="Nothing received in this period." />
        </Section>
        <Section title="By business" description="Donations completed in this period." bodyClassName="p-0">
          {a.byBusiness.length === 0 ? <p className="p-5 text-sm text-ink-muted">No completed donations in this period.</p> : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-ink-muted"><tr><th scope="col" className="px-5 py-2.5 font-medium">Business</th><th scope="col" className="px-3 py-2.5 text-right font-medium">Donations</th><th scope="col" className="px-5 py-2.5 text-right font-medium">Received</th></tr></thead>
              <tbody className="divide-y divide-line">
                {a.byBusiness.map((b) => (
                  <tr key={b.name}><td className="px-5 py-2.5 font-medium text-ink">{b.name}</td><td className="px-3 py-2.5 text-right tabular">{b.donations}</td><td className="px-5 py-2.5 text-right tabular">{formatTotals({ kg: round(b.kg, 1), portions: round(b.portions, 0) })}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      </div>
    </>
  );
}
