import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Recycle, Trash2 } from "lucide-react";
import { deleteWasteLogAction } from "@/app/actions/operations";
import { CategoryBars, TimeSeriesChart } from "@/components/charts/chart-kit";
import { ActionButton } from "@/components/common/action-button";
import { EmptyState, PageHeader, Section, StatCard } from "@/components/common/layout";
import { Pagination } from "@/components/common/pagination";
import { Pill } from "@/components/common/status";
import { DisposalBreakdown } from "@/components/features/waste/disposal-breakdown";
import { WasteHistoryDialog, WasteLogDialog } from "@/components/features/waste/waste-dialogs";
import { requireOrgKind } from "@/lib/auth/guards";
import { disposalGroup, labelFor } from "@/lib/domain/constants";
import { formatPercent } from "@/lib/domain/forecast/metrics";
import { METRIC_DEFINITIONS } from "@/lib/domain/impact";
import { addDays, formatDate, localDateString } from "@/lib/domain/time";
import { formatQuantity, formatTotals, round } from "@/lib/domain/units";
import { listWasteLogs, wasteReport } from "@/services/waste";

export const metadata: Metadata = { title: "Waste logs" };

const GRANULARITY = { day: { label: "Daily", days: 30 }, week: { label: "Weekly", days: 84 }, month: { label: "Monthly", days: 365 } } as const;

export default async function WasteLogsPage(props: PageProps<"/app/business/waste-logs">) {
  const ctx = await requireOrgKind("business");
  const sp = await props.searchParams;
  const tz = ctx.organization.timezone;
  const today = localDateString(new Date(), tz);
  const g = (typeof sp.view === "string" && sp.view in GRANULARITY ? sp.view : "day") as keyof typeof GRANULARITY;
  const valid = (d: unknown) => (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
  const from = valid(sp.from) ?? addDays(today, -(GRANULARITY[g].days - 1));
  const to = valid(sp.to) ?? today;
  const page = Number(typeof sp.page === "string" ? sp.page : 1) || 1;
  const [logs, report] = await Promise.all([listWasteLogs(ctx, { from, to, page }), wasteReport(ctx, g, from, to)]);
  const totalKg = report.buckets.reduce((a, b) => a + b.kg, 0);
  const totalPortions = report.buckets.reduce((a, b) => a + b.portions, 0);
  const logCount = report.buckets.reduce((a, b) => a + b.logs, 0);
  const overproduction = report.byReason.find((r) => r.reason === "overproduction");
  const unitSeries = totalKg >= totalPortions / 10 ? "kg" : "portions";
  const d = report.diversion;
  const diversionRate = unitSeries === "kg" ? d.rateKg : d.ratePortions;
  const knownLogs = d.diverted.logs + d.disposed.logs;

  return (
    <>
      <PageHeader
        title="Waste logs"
        description="Food you discarded, why, and how it changes over time. Recorded waste is the basis for verified operational analysis."
        actions={<WasteLogDialog mode="create" today={today} openOnMount={sp.new === "1"} />}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(Object.keys(GRANULARITY) as (keyof typeof GRANULARITY)[]).map((k) => (
          <Link key={k} href={`/app/business/waste-logs?view=${k}`} aria-current={g === k ? "page" : undefined} className={`rounded-full border px-3 py-1 text-sm font-medium ${g === k ? "border-emerald bg-emerald-50 text-forest" : "border-line bg-card text-ink-muted hover:text-ink"}`}>
            {GRANULARITY[k].label}
          </Link>
        ))}
        <span className="text-xs text-ink-muted">{formatDate(from)} – {formatDate(to)}</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Recorded waste" value={formatTotals({ kg: round(totalKg, 1), portions: round(totalPortions, 0) }, "0 kg")} sub={`${logCount} logs in period`} icon={Trash2} basis="recorded" />
        <StatCard label="Due to overproduction" value={overproduction ? formatTotals({ kg: round(overproduction.kg, 1), portions: round(overproduction.portions, 0) }) : "0 kg"} sub={overproduction ? `${overproduction.logs} logs — what forecasting targets` : "No overproduction logged"} icon={ClipboardList} basis="recorded" />
        <StatCard
          label={METRIC_DEFINITIONS.diversion.label}
          value={diversionRate === null ? "—" : formatPercent(diversionRate, 0)}
          sub={knownLogs === 0 ? "Record where discarded food went" : `${formatTotals({ kg: round(d.diverted.kg, 1), portions: round(d.diverted.portions, 0) }, "0 kg")} to feed, compost or digestion · ${knownLogs} of ${logCount} logs have a destination`}
          icon={Recycle}
          basis="recorded"
        />
        <StatCard label="Most frequent item" value={report.byItem[0]?.foodItem ?? "—"} sub={report.byItem[0] ? `${report.byItem[0].logs} logs · ${formatQuantity(round(report.byItem[0].discarded, 1), report.byItem[0].unit)}` : undefined} basis="recorded" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Section title={`${GRANULARITY[g].label} recorded waste`} description={`Discarded quantity per ${g} in ${unitSeries}. Mass and portions are reported separately.`}>
          <TimeSeriesChart
            ariaLabel="Recorded waste over time"
            data={report.buckets.map((b) => ({ day: b.period, value: unitSeries === "kg" ? round(b.kg, 2) : round(b.portions, 1) }))}
            xKey="day"
            unit={unitSeries}
            series={[{ key: "value", label: `Discarded (${unitSeries})`, slot: 3, kind: "bar" }]}
            emptyMessage="No waste recorded in this period."
          />
        </Section>
        <Section title="By reason">
          <CategoryBars
            ariaLabel="Recorded waste by reason"
            data={report.byReason.map((r) => ({ name: labelFor("waste", r.reason), logs: r.logs }))}
            categoryKey="name"
            series={[{ key: "logs", label: "Logs", slot: 3 }]}
            emptyMessage="No waste recorded in this period."
          />
        </Section>
      </div>

      <Section
        title="Where it went"
        className="mt-6"
        description={`After prevention and redistribution, the next best outcome for unavoidable waste is animal feed, then compost or anaerobic digestion. Bars compare ${unitSeries}. The diversion rate counts only logs with a recorded destination.`}
      >
        <DisposalBreakdown rows={report.byRoute} unit={unitSeries} />
      </Section>

      <Section title="Logs" className="mt-6" bodyClassName="p-0">
        {logs.items.length === 0 ? (
          <div className="p-5"><EmptyState icon={ClipboardList} title="No waste logged in this period" description="Record discarded food daily to make waste patterns and reductions measurable." /></div>
        ) : (
          <>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[880px] text-sm">
                <thead className="text-left text-xs text-ink-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 font-medium">Date</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Item</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Reason</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Where it went</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Prepared</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Served</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Discarded</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-medium"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {logs.items.map((w) => (
                    <tr key={w.id}>
                      <td className="px-5 py-2 text-ink-muted">{formatDate(w.loggedOn)}</td>
                      <td className="px-3 py-2">
                        <span className="font-medium text-ink">{w.foodItem}</span>
                        <span className="ml-2 text-xs text-ink-muted">{labelFor("category", w.category)}</span>
                        {w.edited && <Pill tone="info" dot={false} className="ml-2">Edited</Pill>}
                        {w.isDemo && <Pill tone="brand" dot={false} className="ml-2">Demo</Pill>}
                      </td>
                      <td className="px-3 py-2 text-ink-muted">{labelFor("waste", w.reason)}</td>
                      <td className="px-3 py-2">
                        {disposalGroup(w.disposalRoute) === "unknown"
                          ? <span className="text-ink-muted">Not recorded</span>
                          : <Pill tone={disposalGroup(w.disposalRoute) === "diverted" ? "success" : "neutral"} dot={false}>{labelFor("disposal", w.disposalRoute)}</Pill>}
                      </td>
                      <td className="px-3 py-2 text-right tabular text-ink-muted">{w.quantityPrepared === null ? "—" : formatQuantity(w.quantityPrepared, w.unit)}</td>
                      <td className="px-3 py-2 text-right tabular text-ink-muted">{w.quantityServed === null ? "—" : formatQuantity(w.quantityServed, w.unit)}</td>
                      <td className="px-3 py-2 text-right tabular font-semibold text-ink">{formatQuantity(w.quantityDiscarded, w.unit)}</td>
                      <td className="px-5 py-1.5">
                        <div className="flex justify-end gap-1">
                          <WasteLogDialog
                            mode="edit"
                            id={w.id}
                            today={today}
                            initial={{
                              loggedOn: w.loggedOn, foodItem: w.foodItem, category: w.category, unit: w.unit, reason: w.reason, disposalRoute: w.disposalRoute, notes: w.notes ?? "",
                              quantityPrepared: w.quantityPrepared === null ? "" : String(w.quantityPrepared),
                              quantityServed: w.quantityServed === null ? "" : String(w.quantityServed),
                              quantityDiscarded: String(w.quantityDiscarded),
                            }}
                          />
                          <WasteHistoryDialog id={w.id} />
                          <ActionButton variant="ghost" size="icon-sm" aria-label="Delete waste log" action={deleteWasteLogAction} payload={w.id} confirm={{ title: "Delete this waste log?", description: "The deletion is recorded in the audit trail.", destructive: true, confirmLabel: "Delete" }}>
                            <Trash2 className="size-3.5 text-danger" />
                          </ActionButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-line px-5 py-3">
              <Pagination page={logs.page} pageCount={logs.pageCount} total={logs.total} basePath="/app/business/waste-logs" params={{ view: g, from: valid(sp.from), to: valid(sp.to) }} />
            </div>
          </>
        )}
      </Section>
    </>
  );
}
