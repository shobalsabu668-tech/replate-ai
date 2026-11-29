import type { Metadata } from "next";
import { Clock, Gauge, HandHeart, Leaf, Package, PackageCheck, PackageX, Target, Trash2 } from "lucide-react";
import { CategoryBars, TimeSeriesChart } from "@/components/charts/chart-kit";
import { Notice, PageHeader, Section, StatCard } from "@/components/common/layout";
import { BasisBadge } from "@/components/common/status";
import { RangeControls } from "@/components/features/analytics/range-controls";
import { RecoveryHierarchy } from "@/components/features/analytics/recovery-hierarchy";
import { requireOrgKind } from "@/lib/auth/guards";
import { labelFor } from "@/lib/domain/constants";
import { formatPercent } from "@/lib/domain/forecast/metrics";
import { METRIC_DEFINITIONS } from "@/lib/domain/impact";
import { addDays, formatDate, isoWeekday } from "@/lib/domain/time";
import { formatTotals, round } from "@/lib/domain/units";
import { businessAnalytics, resolveRange } from "@/services/analytics";
import { getForecastDashboard } from "@/services/forecasting";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage(props: PageProps<"/app/business/analytics">) {
  const ctx = await requireOrgKind("business");
  const sp = await props.searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const range = resolveRange(str(sp.range), ctx.organization.timezone, { from: str(sp.from), to: str(sp.to) });
  const unit = str(sp.unit) === "portions" ? "portions" : "kg";
  const [a, forecastDash] = await Promise.all([businessAnalytics(ctx, range), getForecastDashboard(ctx)]);
  const k = a.kpis;
  const totals = (t: { kg: number; portions: number }) => formatTotals({ kg: round(t.kg, 1), portions: round(t.portions, 0) }, "0");
  const pick = (kg: number, portions: number) => round(unit === "kg" ? kg : portions, 2);

  // Weekly aggregation (ISO weeks starting Monday).
  const weekly = new Map<string, { day: string; listed: number; redistributed: number; waste: number }>();
  for (const d of a.daily) {
    const monday = addDays(d.day, -(isoWeekday(d.day) - 1));
    const w = weekly.get(monday) ?? { day: monday, listed: 0, redistributed: 0, waste: 0 };
    w.listed += pick(d.listedKg, d.listedPortions);
    w.redistributed += pick(d.redistributedKg, d.redistributedPortions);
    w.waste += pick(d.wasteKg, d.wastePortions);
    weekly.set(monday, w);
  }
  const realisedByDay = new Map<string, { day: string; actual: number; predicted: number }>();
  for (const r of forecastDash.realised.filter((x) => x.unit === unit && x.targetDate >= range.from && x.targetDate <= range.to)) {
    const e = realisedByDay.get(r.targetDate) ?? { day: r.targetDate, actual: 0, predicted: 0 };
    e.actual += r.actual;
    e.predicted += r.predicted;
    realisedByDay.set(r.targetDate, e);
  }
  const change = a.observedWasteChange;
  const changeValue = unit === "kg" ? change.changeKgPct : change.changePortionsPct;

  return (
    <>
      <PageHeader title="Impact analytics" description={`${formatDate(range.from)} – ${formatDate(range.to)}. Every figure uses the platform's fixed metric definitions; hover a figure's badge to see its basis.`} />
      <RangeControls basePath="/app/business/analytics" preset={range.preset} from={range.from} to={range.to} unit={unit} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={METRIC_DEFINITIONS.listed.label} value={totals(k.listed)} sub={`${k.listed.count} listings`} icon={Package} basis="recorded" />
        <StatCard label={METRIC_DEFINITIONS.accepted.label} value={totals(k.accepted)} sub={`${k.accepted.count} donations`} icon={HandHeart} basis="recorded" />
        <StatCard label={METRIC_DEFINITIONS.collected.label} value={totals(k.collected)} sub="Recipient-confirmed" icon={PackageCheck} basis="recorded" />
        <StatCard label={METRIC_DEFINITIONS.redistributed.label} value={totals(k.redistributed)} sub={`${k.redistributed.count} completed donations`} icon={Leaf} basis="verified" emphasis />
        <StatCard label={METRIC_DEFINITIONS.expired.label} value={totals(k.expired)} sub={`${k.expired.count} listings expired`} icon={PackageX} basis="recorded" />
        <StatCard label="Donation success rate" value={formatPercent(a.donations.successRate, 0)} sub={`${a.donations.completed} completed · ${a.donations.cancelled} cancelled`} icon={Target} basis="recorded" />
        <StatCard label="Average time to match" value={a.matching.avgHoursToMatch === null ? "—" : `${round(a.matching.avgHoursToMatch, 1)} h`} sub={`Publish → acceptance, ${a.matching.matchedDonations} donations`} icon={Clock} basis="recorded" />
        <StatCard label={METRIC_DEFINITIONS.recordedWaste.label} value={totals(k.waste)} sub={`${k.waste.count} waste logs`} icon={Trash2} basis="recorded" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-dashed border-info/30 bg-info-50/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ink">{METRIC_DEFINITIONS.estimatedPrevention.label}</p>
            <BasisBadge basis="estimated" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-ink">{formatTotals({ kg: round(a.estimated.kg, 1), portions: round(a.estimated.portions, 0) }, "No estimate")}</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">{METRIC_DEFINITIONS.estimatedPrevention.definition} Based on {a.estimated.days} forecast day{a.estimated.days === 1 ? "" : "s"} in this period. Never added to verified totals.</p>
        </div>
        <div className="rounded-xl border border-dashed border-warning/30 bg-warning-50/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ink">{METRIC_DEFINITIONS.verifiedPrevention.label}</p>
            <BasisBadge basis="observed" />
          </div>
          {change.eligible && changeValue !== null ? (
            <>
              <p className="mt-2 text-2xl font-semibold text-ink">{changeValue <= 0 ? "−" : "+"}{Math.abs(Math.round(changeValue * 100))}% <span className="text-sm font-normal text-ink-muted">recorded waste per logged day ({unit})</span></p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                {formatDate(change.comparison.start)}–{formatDate(change.comparison.end)} ({change.comparison.loggedDays} logged days) vs {formatDate(change.baseline.start)}–{formatDate(change.baseline.end)} ({change.baseline.loggedDays}). Observational: it does not prove the platform caused the change.
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">{change.reason ?? `No ${unit} waste recorded in the comparison periods.`}</p>
          )}
        </div>
      </div>

      <Section
        title="Food recovery hierarchy"
        className="mt-6"
        description={`Where surplus ended up, from the most to the least preferred outcome, in ${unit}. ${METRIC_DEFINITIONS.surplusRecovery.definition}`}
      >
        <RecoveryHierarchy unit={unit} estimated={a.estimated} redistributed={k.redistributed} diversion={a.diversion} />
      </Section>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Section title="Daily: listed vs redistributed" description={`Per day, in ${unit}.`}>
          <TimeSeriesChart
            ariaLabel="Daily listed and redistributed food"
            data={a.daily.map((d) => ({ day: d.day, listed: pick(d.listedKg, d.listedPortions), redistributed: pick(d.redistributedKg, d.redistributedPortions) }))}
            xKey="day"
            unit={unit}
            series={[{ key: "listed", label: "Listed", slot: 2 }, { key: "redistributed", label: "Redistributed (verified)", slot: 1, kind: "area" }]}
          />
        </Section>
        <Section title="Weekly totals" description={`Weeks starting Monday, in ${unit}.`}>
          <TimeSeriesChart
            ariaLabel="Weekly listed and redistributed food"
            data={[...weekly.values()].map((w) => ({ ...w, listed: round(w.listed, 2), redistributed: round(w.redistributed, 2) }))}
            xKey="day"
            unit={unit}
            series={[{ key: "listed", label: "Listed", slot: 2, kind: "bar" }, { key: "redistributed", label: "Redistributed (verified)", slot: 1, kind: "bar" }]}
          />
        </Section>
        <Section title="Monthly redistribution" description={`Verified redistribution over the last 12 months, in ${unit}.`}>
          <TimeSeriesChart
            ariaLabel="Monthly verified redistribution"
            data={a.monthly.map((m) => ({ day: m.month, value: pick(m.kg, m.portions) }))}
            xKey="day"
            unit={unit}
            series={[{ key: "value", label: "Redistributed (verified)", slot: 1, kind: "bar" }]}
          />
        </Section>
        <Section title="By food category" description={`Listed vs redistributed in this period, in ${unit}.`}>
          <CategoryBars
            ariaLabel="Listed and redistributed food by category"
            data={a.byCategory.map((c) => ({ name: labelFor("category", c.category), listed: pick(c.listedKg, c.listedPortions), redistributed: pick(c.redistributedKg, c.redistributedPortions) }))}
            categoryKey="name"
            unit={unit}
            series={[{ key: "listed", label: "Listed", slot: 2 }, { key: "redistributed", label: "Redistributed", slot: 1 }]}
          />
        </Section>
        <Section title="Waste trend" description={`Recorded waste per day, in ${unit}.`}>
          <TimeSeriesChart
            ariaLabel="Recorded waste per day"
            data={a.daily.map((d) => ({ day: d.day, waste: pick(d.wasteKg, d.wastePortions) }))}
            xKey="day"
            unit={unit}
            series={[{ key: "waste", label: "Recorded waste", slot: 3, kind: "bar" }]}
            emptyMessage="No waste recorded in this period."
          />
        </Section>
        <Section title="Forecast vs actual" description={`Daily totals of forecasts that now have a recorded actual, in ${unit}.`}>
          <TimeSeriesChart
            ariaLabel="Forecast versus actual demand"
            data={[...realisedByDay.values()].sort((x, y) => x.day.localeCompare(y.day)).map((r) => ({ ...r, actual: round(r.actual, 2), predicted: round(r.predicted, 2) }))}
            xKey="day"
            unit={unit}
            series={[{ key: "actual", label: "Actual demand", slot: 2 }, { key: "predicted", label: "Forecast", slot: 1 }]}
            emptyMessage="No forecast dates with recorded actual demand in this period."
          />
        </Section>
      </div>

      <Section title="Recipient matching performance" className="mt-6" description="How offers and requests resolved, and whether higher match scores were accepted more often.">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {[
              ["Offers sent", a.matching.offers.sent],
              ["Requests received", a.matching.offers.requestsReceived],
              ["Accepted", a.matching.offers.accepted],
              ["Declined", a.matching.offers.declined],
              ["Expired", a.matching.offers.expired],
              ["Acceptance rate", formatPercent(a.matching.offers.acceptanceRate, 0)],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <dt className="text-xs text-ink-muted">{label}</dt>
                <dd className="mt-0.5 text-lg font-semibold text-ink tabular">{value}</dd>
              </div>
            ))}
          </dl>
          {a.matching.scoreBands.length === 0 ? (
            <Notice tone="neutral" icon={Gauge}>No scored offers have been resolved in this period.</Notice>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-ink-muted">
                <tr><th scope="col" className="py-2 font-medium">Match score</th><th scope="col" className="py-2 text-right font-medium">Resolved</th><th scope="col" className="py-2 text-right font-medium">Accepted</th><th scope="col" className="py-2 text-right font-medium">Rate</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {a.matching.scoreBands.map((b) => (
                  <tr key={b.band}>
                    <td className="py-2 font-medium text-ink">{b.band}</td>
                    <td className="py-2 text-right tabular">{b.total}</td>
                    <td className="py-2 text-right tabular">{b.accepted}</td>
                    <td className="py-2 text-right tabular">{b.total ? formatPercent(b.accepted / b.total, 0) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Section>
    </>
  );
}
