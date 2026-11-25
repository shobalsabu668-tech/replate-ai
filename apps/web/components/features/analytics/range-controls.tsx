import Link from "next/link";
import { cn } from "@/lib/utils";

/** Date-range presets, custom range and unit toggle — one row above the charts (URL-driven). */
export function RangeControls({
  basePath,
  preset,
  from,
  to,
  unit,
  showUnit = true,
}: {
  basePath: string;
  preset: string;
  from: string;
  to: string;
  unit?: "kg" | "portions";
  showUnit?: boolean;
}) {
  const link = (params: Record<string, string>) => `${basePath}?${new URLSearchParams({ ...(unit ? { unit } : {}), range: preset, ...params }).toString()}`;
  const chip = (active: boolean) =>
    cn("rounded-full border px-3 py-1 text-sm font-medium", active ? "border-emerald bg-emerald-50 text-forest" : "border-line bg-card text-ink-muted hover:text-ink");
  return (
    <div className="mb-6 flex flex-col gap-3 rounded-xl border border-line bg-card p-3 shadow-card lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-2">
        {[["7d", "7 days"], ["30d", "30 days"], ["90d", "90 days"], ["365d", "12 months"]].map(([k, label]) => (
          <Link key={k} href={link({ range: k })} className={chip(preset === k)} aria-current={preset === k ? "true" : undefined}>{label}</Link>
        ))}
        <form method="get" action={basePath} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="range" value="custom" />
          {unit && <input type="hidden" name="unit" value={unit} />}
          <label className="sr-only" htmlFor="range-from">From</label>
          <input id="range-from" type="date" name="from" defaultValue={from} className="h-8 rounded-md border border-line bg-card px-2 text-sm" />
          <span className="text-ink-muted">–</span>
          <label className="sr-only" htmlFor="range-to">To</label>
          <input id="range-to" type="date" name="to" defaultValue={to} className="h-8 rounded-md border border-line bg-card px-2 text-sm" />
          <button type="submit" className={chip(preset === "custom")}>Apply</button>
        </form>
      </div>
      {showUnit && unit && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-ink-muted">Charts in</span>
          <div className="inline-flex rounded-md border border-line p-0.5">
            {(["kg", "portions"] as const).map((u) => (
              <Link key={u} href={`${basePath}?${new URLSearchParams({ range: preset, ...(preset === "custom" ? { from, to } : {}), unit: u }).toString()}`} aria-current={unit === u ? "true" : undefined} className={cn("rounded px-2.5 py-1 text-xs font-medium", unit === u ? "bg-muted text-ink" : "text-ink-muted hover:text-ink")}>
                {u === "kg" ? "Kilograms" : "Portions"}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
