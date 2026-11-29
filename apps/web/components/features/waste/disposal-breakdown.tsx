import { DISPOSAL_ROUTES, type DisposalGroup } from "@/lib/domain/constants";
import { formatTotals, round } from "@/lib/domain/units";

/**
 * Where discarded food went, in food-recovery-hierarchy order. Colours follow
 * the chart palette's meaning elsewhere in the app (slot 1 = food that kept its
 * value, slot 3 = waste, slot 4 = de-emphasised), and every row is also named
 * and grouped in text, so identity never depends on colour alone.
 */
const GROUPS: { group: DisposalGroup; label: string; note: string; color: string }[] = [
  { group: "diverted", label: "Diverted", note: "kept out of disposal", color: "var(--chart-1)" },
  { group: "disposed", label: "Disposed", note: "value lost", color: "var(--chart-3)" },
  { group: "unknown", label: "Not recorded", note: "excluded from the diversion rate", color: "var(--chart-4)" },
];

export interface RouteRow {
  route: string;
  kg: number;
  portions: number;
  logs: number;
}

export function DisposalBreakdown({ rows, unit }: { rows: readonly RouteRow[]; unit: "kg" | "portions" }) {
  const byRoute = new Map(rows.map((r) => [r.route, r]));
  const amount = (r: RouteRow | undefined) => (r ? (unit === "kg" ? r.kg : r.portions) : 0);
  const max = Math.max(0, ...rows.map(amount));
  if (rows.every((r) => r.logs === 0)) return <p className="text-sm text-ink-muted">No waste recorded in this period.</p>;

  return (
    <div className="flex flex-col gap-4">
      {GROUPS.map(({ group, label, note, color }) => (
        <section key={group} aria-label={`${label} (${note})`}>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {label} <span className="font-normal normal-case tracking-normal">· {note}</span>
          </h3>
          <ul className="mt-1.5 flex flex-col gap-2">
            {DISPOSAL_ROUTES.filter((r) => r.group === group).map((route) => {
              const r = byRoute.get(route.value);
              const share = max > 0 ? (amount(r) / max) * 100 : 0;
              return (
                <li key={route.value} className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_minmax(0,11rem)]">
                  <span className="truncate text-ink">{route.label}</span>
                  <span aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full" style={{ width: `${share}%`, minWidth: amount(r) > 0 ? 4 : 0, background: color }} />
                  </span>
                  <span className="col-span-2 text-xs tabular text-ink-muted sm:col-span-1 sm:text-right">
                    {formatTotals({ kg: round(r?.kg ?? 0, 1), portions: round(r?.portions ?? 0, 0) }, `0 ${unit}`)} · {r?.logs ?? 0} log{(r?.logs ?? 0) === 1 ? "" : "s"}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
