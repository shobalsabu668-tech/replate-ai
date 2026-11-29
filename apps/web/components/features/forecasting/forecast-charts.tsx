"use client";

import { useMemo, useState } from "react";
import { TimeSeriesChart } from "@/components/charts/chart-kit";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface HistoryPoint { observedOn: string; menuItem: string; unit: string; served: number; prepared: number }
interface BacktestPoint { menuItem: string; date: string; actual: number; predicted: number }
interface ForecastPoint {
  menuItem: string;
  targetDate: string;
  unit: string;
  predictedDemand: number;
  lowerBound: number | null;
  upperBound: number | null;
  recommendedPreparation: number;
  typicalPreparation: number | null;
}

/** Item-selectable history, backtest (actual vs predicted) and forecast charts. */
export function ForecastCharts({
  history,
  backtest,
  forecasts,
  testWindow,
}: {
  history: HistoryPoint[];
  backtest: BacktestPoint[];
  forecasts: ForecastPoint[];
  testWindow: string | null;
}) {
  const items = useMemo(() => [...new Set([...forecasts.map((f) => f.menuItem), ...history.map((h) => h.menuItem)])].sort(), [forecasts, history]);
  const [item, setItem] = useState(items[0] ?? "");
  const unit = history.find((h) => h.menuItem === item)?.unit ?? forecasts.find((f) => f.menuItem === item)?.unit ?? "";
  const unitLabel = unit === "portions" ? "portions" : unit;

  const historyData = history.filter((h) => h.menuItem === item).map((h) => ({ day: h.observedOn, served: h.served, prepared: h.prepared }));
  const backtestData = backtest.filter((b) => b.menuItem === item).map((b) => ({ day: b.date, actual: b.actual, predicted: b.predicted }));
  const forecastData = forecasts
    .filter((f) => f.menuItem === item)
    .map((f) => ({ day: f.targetDate, predicted: f.predictedDemand, recommended: f.recommendedPreparation, low: f.lowerBound, high: f.upperBound, typical: f.typicalPreparation }));
  const hasBand = forecastData.some((f) => f.low !== null);

  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-ink">Menu item</span>
        <Select value={item} onValueChange={setItem}>
          <SelectTrigger className="h-9 w-64 bg-card" aria-label="Menu item"><SelectValue /></SelectTrigger>
          <SelectContent>{items.map((i) => <SelectItem key={i} value={i}>{i}</SelectItem>)}</SelectContent>
        </Select>
        {unit && <span className="text-xs text-ink-muted">Unit: {unitLabel}</span>}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-line bg-card p-4 shadow-card">
          <h3 className="text-sm font-semibold text-ink">Forecast & preparation recommendation</h3>
          <p className="mb-3 text-xs text-ink-muted">Predicted demand{hasBand ? " with its 80% range (from errors on held-out days)" : ""} and the recommended preparation, against usual preparation.</p>
          <TimeSeriesChart
            ariaLabel={`Forecast for ${item}`}
            data={forecastData}
            xKey="day"
            unit={unitLabel}
            series={[{ key: "predicted", label: "Forecast demand", slot: 1 }, { key: "recommended", label: "Recommended preparation", slot: 3 }]}
            band={hasBand ? { lowKey: "low", highKey: "high", label: "80% interval", slot: 1 } : undefined}
            reference={{ key: "typical", label: "Usual preparation" }}
            emptyMessage="No forecast for this item yet. Run a forecast."
          />
        </div>
        <div className="rounded-xl border border-line bg-card p-4 shadow-card">
          <h3 className="text-sm font-semibold text-ink">Actual vs predicted (held-out test period)</h3>
          <p className="mb-3 text-xs text-ink-muted">{testWindow ? `Predictions for ${testWindow}, made without seeing those days.` : "Shown once there is enough history to evaluate a model."}</p>
          <TimeSeriesChart
            ariaLabel={`Actual versus predicted demand for ${item}`}
            data={backtestData}
            xKey="day"
            unit={unitLabel}
            series={[{ key: "actual", label: "Actual demand", slot: 2 }, { key: "predicted", label: "Model prediction", slot: 1 }]}
            emptyMessage="No held-out evaluation available for this item yet."
          />
        </div>
      </div>
      <div className="rounded-xl border border-line bg-card p-4 shadow-card">
        <h3 className="text-sm font-semibold text-ink">Historical demand</h3>
        <p className="mb-3 text-xs text-ink-muted">Quantity served per day, with the quantity prepared for reference (last 90 days of data).</p>
        <TimeSeriesChart
          ariaLabel={`Historical demand for ${item}`}
          data={historyData}
          xKey="day"
          unit={unitLabel}
          series={[{ key: "served", label: "Served (demand)", slot: 2, kind: "area" }]}
          reference={{ key: "prepared", label: "Prepared" }}
          emptyMessage="No history for this item."
        />
      </div>
    </div>
  );
}
