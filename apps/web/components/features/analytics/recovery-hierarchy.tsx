import { BasisBadge } from "@/components/common/status";
import { formatPercent } from "@/lib/domain/forecast/metrics";
import { METRIC_DEFINITIONS } from "@/lib/domain/impact";
import { formatTotals, round } from "@/lib/domain/units";
import type { DiversionSummary } from "@/lib/domain/waste";
import { surplusRecoveryShare } from "@/lib/domain/waste";

type Amount = { kg: number; portions: number };

/**
 * The food recovery hierarchy for one period: prevent, redistribute, recover
 * (animal feed, compost, digestion), dispose. Measured tiers share one scale in
 * the selected unit. The prevention tier is a model estimate, so it gets no bar
 * and is never added to the measured tiers.
 */
export function RecoveryHierarchy({
  unit,
  estimated,
  redistributed,
  diversion,
}: {
  unit: "kg" | "portions";
  estimated: Amount & { days: number };
  redistributed: Amount & { count: number };
  diversion: DiversionSummary;
}) {
  const pick = (a: Amount) => (unit === "kg" ? a.kg : a.portions);
  const both = (a: Amount, empty = "0") => formatTotals({ kg: round(a.kg, 1), portions: round(a.portions, 0) }, empty);
  const measured = [
    { n: 2, label: "Redistribute to people", detail: `${redistributed.count} verified donation${redistributed.count === 1 ? "" : "s"}`, amount: redistributed, basis: "verified" as const, color: "var(--chart-1)" },
    { n: 3, label: "Recover: animal feed, compost, digestion", detail: `${diversion.diverted.logs} waste log${diversion.diverted.logs === 1 ? "" : "s"}`, amount: diversion.diverted, basis: "recorded" as const, color: "var(--chart-1)", light: true },
    { n: 4, label: "Dispose: landfill, incineration, drain", detail: `${diversion.disposed.logs} waste log${diversion.disposed.logs === 1 ? "" : "s"}`, amount: diversion.disposed, basis: "recorded" as const, color: "var(--chart-3)" },
  ];
  const max = Math.max(0, ...measured.map((m) => pick(m.amount)));
  const share = surplusRecoveryShare(pick(redistributed), pick(diversion.diverted), pick(diversion.disposed));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-2xl font-semibold text-ink tabular">{share === null ? "—" : formatPercent(share, 0)}</p>
        <p className="text-sm text-ink-muted">
          {METRIC_DEFINITIONS.surplusRecovery.label.toLowerCase()} ({unit}){share === null ? ": nothing with a known outcome in this period" : ""}
        </p>
      </div>

      <ol className="flex flex-col gap-3">
        <li className="rounded-lg border border-dashed border-info/30 bg-info-50/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink"><span className="mr-2 text-ink-muted tabular">1</span>Prevent: prepare less</p>
            <BasisBadge basis="estimated" />
          </div>
          <p className="mt-1 text-sm text-ink tabular">{both(estimated, "No estimate")}</p>
          <p className="mt-0.5 text-xs text-ink-muted">Avoidable overproduction from {estimated.days} forecast day{estimated.days === 1 ? "" : "s"}. An estimate, so it has no bar and is never added to the tiers below.</p>
        </li>
        {measured.map((m) => (
          <li key={m.n} className="grid gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-ink"><span className="mr-2 text-ink-muted tabular">{m.n}</span>{m.label}</p>
              <BasisBadge basis={m.basis} />
            </div>
            <span aria-hidden className="h-2.5 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full"
                style={{ width: `${max > 0 ? (pick(m.amount) / max) * 100 : 0}%`, minWidth: pick(m.amount) > 0 ? 4 : 0, background: m.color, opacity: m.light ? 0.55 : 1 }}
              />
            </span>
            <p className="text-xs text-ink-muted tabular">{both(m.amount)} · {m.detail}</p>
          </li>
        ))}
      </ol>
      {diversion.unknown.logs > 0 && (
        <p className="text-xs text-ink-muted">
          {diversion.unknown.logs} waste log{diversion.unknown.logs === 1 ? " has" : "s have"} no recorded destination ({both(diversion.unknown)}) and {diversion.unknown.logs === 1 ? "is" : "are"} left out.
        </p>
      )}
    </div>
  );
}
