"use client";

import { useState } from "react";
import { BarChart3, Table2 } from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import { cn } from "@/lib/utils";

/**
 * Chart kit (Recharts). Mark specs follow the data-viz method:
 *  - categorical slots via validated tokens (--chart-1..3), max three series;
 *  - 2px lines, bars ≤ 24px with 4px rounded data-ends, 10% area washes;
 *  - hairline solid gridlines, recessive axes, text in text tokens only;
 *  - crosshair + tooltip on line/area, per-mark tooltip on bars;
 *  - a legend for ≥ 2 series and a table view for every chart.
 */
export type SeriesSlot = 1 | 2 | 3;
export interface Series {
  key: string;
  label: string;
  slot: SeriesSlot;
  kind?: "line" | "area" | "bar";
}

const COLOR: Record<SeriesSlot | 4, string> = { 1: "var(--chart-1)", 2: "var(--chart-2)", 3: "var(--chart-3)", 4: "var(--chart-4)" };
const GRID = "var(--chart-5)";
const AXIS_TICK = { fill: "var(--brand-ink-muted)", fontSize: 11 };

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
export const tickNumber = (v: number) => (Math.abs(v) >= 10_000 ? compact.format(v) : full.format(v));

export function shortDate(iso: string): string {
  const d = new Date(`${iso.length === 7 ? `${iso}-01` : iso}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", iso.length === 7 ? { month: "short", year: "2-digit", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
}

function ChartTooltip({ active, payload, label, unit, formatLabel }: Partial<TooltipContentProps<number, string>> & { unit?: string; formatLabel?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-popover px-3 py-2 text-xs shadow-raised">
      <p className="mb-1 font-medium text-ink">{formatLabel ? formatLabel(String(label)) : String(label)}</p>
      <ul className="flex flex-col gap-1">
        {payload
          .filter((p) => p.value !== null && p.value !== undefined && !String(p.dataKey).startsWith("__"))
          .map((p) => (
            <li key={String(p.dataKey)} className="flex items-center gap-2 text-ink-muted">
              <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: p.color }} />
              <span>{p.name}</span>
              <span className="ml-auto pl-3 font-medium text-ink tabular">
                {Array.isArray(p.value) ? `${full.format(p.value[0])}–${full.format(p.value[1])}` : full.format(Number(p.value))}
                {unit ? ` ${unit}` : ""}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

export function Legend({ items }: { items: { label: string; slot: SeriesSlot | 4; style?: "line" | "dot" | "band" | "dashed" }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted" aria-label="Legend">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          {item.style === "band" ? (
            <span aria-hidden className="h-2.5 w-4 rounded-sm" style={{ background: COLOR[item.slot], opacity: 0.18 }} />
          ) : item.style === "dashed" ? (
            <span aria-hidden className="w-4 border-t-2 border-dashed" style={{ borderColor: COLOR[item.slot] }} />
          ) : item.style === "line" ? (
            <span aria-hidden className="h-0.5 w-4 rounded" style={{ background: COLOR[item.slot] }} />
          ) : (
            <span aria-hidden className="size-2 rounded-full" style={{ background: COLOR[item.slot] }} />
          )}
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** Frame with legend, chart/table toggle and an empty state. */
export function ChartFrame({
  legend,
  table,
  empty,
  emptyMessage = "No data for this period yet.",
  height = 260,
  children,
  ariaLabel,
}: {
  legend?: React.ReactNode;
  table: { columns: string[]; rows: (string | number)[][] };
  empty?: boolean;
  emptyMessage?: string;
  height?: number;
  children: React.ReactNode;
  ariaLabel: string;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  if (empty) {
    return (
      <div className="grid place-items-center rounded-lg border border-dashed border-line bg-canvas/60 text-center text-sm text-ink-muted" style={{ height }}>
        <p className="max-w-xs px-6">{emptyMessage}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-h-4">{legend}</div>
        <div className="inline-flex rounded-md border border-line p-0.5" role="group" aria-label="Chart view">
          {(["chart", "table"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={cn("flex items-center gap-1 rounded px-2 py-1 text-xs font-medium", view === v ? "bg-muted text-ink" : "text-ink-muted hover:text-ink")}
            >
              {v === "chart" ? <BarChart3 className="size-3.5" aria-hidden /> : <Table2 className="size-3.5" aria-hidden />}
              {v === "chart" ? "Chart" : "Table"}
            </button>
          ))}
        </div>
      </div>
      {view === "chart" ? (
        <div role="img" aria-label={ariaLabel} style={{ height }} className="w-full">
          {children}
        </div>
      ) : (
        <div className="relative max-h-80 overflow-auto rounded-lg border border-line">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-canvas">
              <tr>
                {table.columns.map((c) => (
                  <th key={c} scope="col" className="px-3 py-2 font-semibold text-ink-muted">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {table.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j} className={cn("px-3 py-1.5 text-ink", typeof cell === "number" && "tabular")}>{typeof cell === "number" ? full.format(cell) : cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Lines / areas over a category axis (time). */
export function TimeSeriesChart({
  data,
  xKey,
  series,
  unit,
  height = 260,
  band,
  reference,
  emptyMessage,
  ariaLabel,
  xFormatter = shortDate,
}: {
  data: Record<string, unknown>[];
  xKey: string;
  series: Series[];
  unit?: string;
  height?: number;
  band?: { lowKey: string; highKey: string; label: string; slot: SeriesSlot };
  reference?: { key: string; label: string };
  emptyMessage?: string;
  ariaLabel: string;
  xFormatter?: (v: string) => string;
}) {
  const empty = data.length === 0 || data.every((d) => series.every((s) => !Number(d[s.key])));
  const chartData = band ? data.map((d) => ({ ...d, __band: d[band.lowKey] === null || d[band.lowKey] === undefined ? null : [d[band.lowKey], d[band.highKey]] })) : data;
  const legendItems = [
    ...series.map((s) => ({ label: s.label, slot: s.slot, style: (s.kind === "bar" ? "dot" : "line") as "dot" | "line" })),
    ...(band ? [{ label: band.label, slot: band.slot, style: "band" as const }] : []),
    ...(reference ? [{ label: reference.label, slot: 4 as const, style: "dashed" as const }] : []),
  ];
  const columns = [xKey === "day" || xKey === "date" ? "Date" : "Period", ...series.map((s) => s.label), ...(band ? [band.label] : []), ...(reference ? [reference.label] : [])];
  const rows = data.map((d) => [
    xFormatter(String(d[xKey])),
    ...series.map((s) => (d[s.key] === null || d[s.key] === undefined ? "—" : Number(d[s.key]))),
    ...(band ? [d[band.lowKey] === null || d[band.lowKey] === undefined ? "—" : `${full.format(Number(d[band.lowKey]))}–${full.format(Number(d[band.highKey]))}`] : []),
    ...(reference ? [d[reference.key] === null || d[reference.key] === undefined ? "—" : Number(d[reference.key])] : []),
  ]);
  return (
    <ChartFrame legend={legendItems.length > 1 ? <Legend items={legendItems} /> : undefined} table={{ columns, rows }} empty={empty} emptyMessage={emptyMessage} height={height} ariaLabel={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke={GRID} strokeWidth={1} />
          <XAxis dataKey={xKey} tickFormatter={xFormatter} tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={24} />
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={tickNumber} width={48} />
          <Tooltip
            cursor={{ stroke: "var(--brand-ink-muted)", strokeWidth: 1, strokeOpacity: 0.4 }}
            content={(props) => <ChartTooltip {...(props as TooltipContentProps<number, string>)} unit={unit} formatLabel={xFormatter} />}
          />
          {band && <Area type="monotone" dataKey="__band" name={band.label} stroke="none" fill={COLOR[band.slot]} fillOpacity={0.14} isAnimationActive={false} connectNulls />}
          {reference && (
            <Line type="monotone" dataKey={reference.key} name={reference.label} stroke={COLOR[4]} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls />
          )}
          {series.map((s) =>
            s.kind === "bar" ? (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={COLOR[s.slot]} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            ) : s.kind === "area" ? (
              <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={COLOR[s.slot]} strokeWidth={2} fill={COLOR[s.slot]} fillOpacity={0.1} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} isAnimationActive={false} />
            ) : (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={COLOR[s.slot]} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} isAnimationActive={false} connectNulls />
            ),
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** Grouped horizontal bars for categorical breakdowns (≤ 3 series). */
export function CategoryBars({
  data,
  categoryKey,
  series,
  unit,
  ariaLabel,
  emptyMessage,
}: {
  data: Record<string, unknown>[];
  categoryKey: string;
  series: Series[];
  unit?: string;
  ariaLabel: string;
  emptyMessage?: string;
}) {
  const empty = data.length === 0 || data.every((d) => series.every((s) => !Number(d[s.key])));
  const height = Math.max(180, data.length * (series.length * 18 + 20) + 40);
  return (
    <ChartFrame
      legend={series.length > 1 ? <Legend items={series.map((s) => ({ label: s.label, slot: s.slot }))} /> : undefined}
      table={{ columns: ["Category", ...series.map((s) => s.label)], rows: data.map((d) => [String(d[categoryKey]), ...series.map((s) => Number(d[s.key] ?? 0))]) }}
      empty={empty}
      emptyMessage={emptyMessage}
      height={height}
      ariaLabel={ariaLabel}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }} barGap={2}>
          <CartesianGrid horizontal={false} stroke={GRID} strokeWidth={1} />
          <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={tickNumber} />
          <YAxis type="category" dataKey={categoryKey} tick={{ ...AXIS_TICK, fill: "var(--brand-ink)" }} tickLine={false} axisLine={{ stroke: GRID }} width={120} />
          <Tooltip cursor={{ fill: "var(--muted)", fillOpacity: 0.6 }} content={(props) => <ChartTooltip {...(props as TooltipContentProps<number, string>)} unit={unit} />} />
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={COLOR[s.slot]} radius={[0, 4, 4, 0]} maxBarSize={16} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
