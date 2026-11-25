import type { Metadata } from "next";
import { AlertTriangle, Brain, CheckCircle2, Database, FlaskConical, Server, TrendingUp } from "lucide-react";
import { deleteDatasetAction, loadSyntheticDemoAction, removeSyntheticDataAction } from "@/app/actions/operations";
import { ActionButton } from "@/components/common/action-button";
import { EmptyState, KeyValue, Notice, PageHeader, Section } from "@/components/common/layout";
import { BasisBadge, Pill } from "@/components/common/status";
import { ForecastCharts } from "@/components/features/forecasting/forecast-charts";
import { AddObservationDialog, CsvUpload, RunForecast } from "@/components/features/forecasting/forecast-controls";
import { requireOrgKind } from "@/lib/auth/guards";
import { evaluateForecast, formatPercent } from "@/lib/domain/forecast/metrics";
import { formatDate, formatDateTime } from "@/lib/domain/time";
import { formatNumber, formatQuantity, round } from "@/lib/domain/units";
import { demandHistory, demandSummary } from "@/services/demand";
import { getForecastDashboard } from "@/services/forecasting";
import { mlConfigured, mlHealth } from "@/services/ml-client";

export const metadata: Metadata = { title: "Forecasting" };

const ALGO: Record<string, string> = {
  historical_average: "Historical average (baseline)",
  linear_regression: "Linear regression",
  random_forest: "Random forest",
};

export default async function ForecastsPage() {
  const ctx = await requireOrgKind("business");
  const tz = ctx.organization.timezone;
  const [dash, summary, history, health] = await Promise.all([getForecastDashboard(ctx), demandSummary(ctx), demandHistory(ctx, 90), mlHealth()]);
  const latest = dash.latest;
  // JSON keys are camel-cased on read (postgres.camel transform).
  const spec = (latest?.featureSpec ?? {}) as { evaluationMessage?: string; testStart?: string; testEnd?: string; trainRows?: number; testRows?: number };
  const synthetic = Boolean(latest?.isSyntheticData) || summary.syntheticRows > 0;
  const realisedMetrics = evaluateForecast(dash.realised.map((r) => r.actual), dash.realised.map((r) => r.predicted));
  const testWindow = spec.testStart && spec.testEnd ? `${formatDate(spec.testStart)} – ${formatDate(spec.testEnd)}` : null;

  return (
    <>
      <PageHeader
        title="Predict AI — demand forecasting"
        description="Learns each menu item's demand from your history and recommends how much to prepare. Models are judged on recent days they never saw."
        eyebrow={synthetic ? <BasisBadge basis="synthetic" /> : undefined}
      />

      {synthetic && (
        <Notice tone="warning" icon={FlaskConical} className="mb-6" title="Forecasts are trained on synthetic demo data">
          {summary.syntheticRows} of {summary.rows} demand observations are synthetic. Metrics below describe performance on synthetic data and must not be presented as real business-validated accuracy.
        </Notice>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Section title="Model training" description="Train, evaluate and forecast in one step." className="xl:col-span-2">
          <RunForecast disabled={summary.rows === 0} />
          {summary.rows === 0 && <p className="mt-3 text-sm text-ink-muted">Add historical demand data first (CSV upload, manual entry or the synthetic demo dataset).</p>}
          <div className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-3">
            <div className="flex items-start gap-3">
              <Server className="mt-0.5 size-4 text-ink-muted" aria-hidden />
              <div>
                <p className="text-xs text-ink-muted">ML service</p>
                <p className="text-sm font-medium text-ink">{!mlConfigured() ? "Not configured" : health.ok ? "Online" : "Unreachable"}</p>
                <p className="text-xs text-ink-muted">{health.ok ? "Python · scikit-learn" : "Fallback baseline will be used"}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Brain className="mt-0.5 size-4 text-ink-muted" aria-hidden />
              <div>
                <p className="text-xs text-ink-muted">Latest model</p>
                <p className="text-sm font-medium text-ink">{latest ? ALGO[latest.selectedAlgorithm] ?? latest.selectedAlgorithm : "None yet"}</p>
                <p className="text-xs text-ink-muted">{latest ? `${latest.engine === "fallback_baseline" ? "Fallback baseline" : latest.modelSource === "loaded_from_cache" ? "Loaded from cache" : "Trained"} · ${formatDateTime(latest.trainedAt, tz)}` : "Run a forecast"}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Database className="mt-0.5 size-4 text-ink-muted" aria-hidden />
              <div>
                <p className="text-xs text-ink-muted">Training data</p>
                <p className="text-sm font-medium text-ink">{formatNumber(summary.rows)} observations · {summary.items} items</p>
                <p className="text-xs text-ink-muted">{summary.start ? `${formatDate(summary.start)} – ${formatDate(summary.end)}` : "No data"}</p>
              </div>
            </div>
          </div>
        </Section>

        <Section title="Demand data" description="CSV upload or one day at a time." actions={<AddObservationDialog />}>
          <CsvUpload />
          <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
            <ActionButton
              variant="outline"
              className="h-8"
              action={loadSyntheticDemoAction}
              confirm={{ title: "Load the synthetic demo dataset?", description: "Adds 18 weeks of invented demand for five menu items, clearly labelled as synthetic. Existing synthetic data is replaced; your own data is kept.", confirmLabel: "Load synthetic data" }}
            >
              <FlaskConical className="size-3.5" aria-hidden /> Load synthetic demo data
            </ActionButton>
            {summary.syntheticRows > 0 && (
              <ActionButton variant="ghost" className="h-8" action={removeSyntheticDataAction} confirm={{ title: "Remove synthetic demo data?", destructive: true, confirmLabel: "Remove" }}>
                Remove synthetic data
              </ActionButton>
            )}
          </div>
        </Section>
      </div>

      {!latest ? (
        <div className="mt-6">
          <EmptyState icon={TrendingUp} title="No forecasts yet" description="Once demand history is available, run a forecast to see predictions, recommended preparation and model evaluation." />
        </div>
      ) : (
        <>
          {latest.warnings.length > 0 && (
            <div className="mt-6 flex flex-col gap-2">
              {latest.warnings.map((w) => (
                <Notice key={w} tone="warning" icon={AlertTriangle}>{w}</Notice>
              ))}
            </div>
          )}

          <div className="mt-6">
            <ForecastCharts history={history} backtest={latest.backtest} forecasts={dash.forecasts} testWindow={testWindow} />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_1fr]">
            <Section
              title="Model evaluation"
              description={spec.evaluationMessage ?? "Held-out evaluation"}
              actions={latest.isSyntheticData ? <BasisBadge basis="synthetic" /> : undefined}
              bodyClassName="p-0"
            >
              {dash.evaluations.length === 0 ? (
                <div className="p-5">
                  <Notice tone="neutral" title="No accuracy can be reported yet">
                    {latest.selectionReason ?? "There is not enough history to measure forecast error."} Forecasts use the transparent same-weekday average.
                  </Notice>
                </div>
              ) : (
                <>
                  <div className="relative overflow-x-auto">
                    <table className="w-full min-w-[520px] text-sm">
                      <thead className="text-left text-xs text-ink-muted">
                        <tr>
                          <th scope="col" className="px-5 py-2.5 font-medium">Model</th>
                          <th scope="col" className="px-3 py-2.5 text-right font-medium">MAE</th>
                          <th scope="col" className="px-3 py-2.5 text-right font-medium">RMSE</th>
                          <th scope="col" className="px-3 py-2.5 text-right font-medium">WAPE</th>
                          <th scope="col" className="px-5 py-2.5 text-right font-medium">Test rows</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {dash.evaluations.map((e) => (
                          <tr key={e.algorithm} className={e.isSelected ? "bg-emerald-50/60" : undefined}>
                            <td className="px-5 py-2.5 font-medium text-ink">
                              <span className="flex items-center gap-2">{ALGO[e.algorithm] ?? e.algorithm}{e.isSelected && <Pill tone="success">Selected</Pill>}</span>
                            </td>
                            <td className="px-3 py-2.5 text-right tabular">{e.mae === null ? "—" : round(e.mae, 2)}</td>
                            <td className="px-3 py-2.5 text-right tabular">{e.rmse === null ? "—" : round(e.rmse, 2)}</td>
                            <td className="px-3 py-2.5 text-right tabular">{formatPercent(e.wape)}</td>
                            <td className="px-5 py-2.5 text-right tabular text-ink-muted">{e.testRows ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="border-t border-line p-5">
                    <p className="flex gap-2 text-sm text-ink"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald" aria-hidden />{latest.selectionReason}</p>
                    <KeyValue
                      className="mt-4"
                      items={[
                        { label: "Evaluation period", value: testWindow ?? "—" },
                        { label: "Training / test rows", value: `${spec.trainRows ?? "—"} / ${spec.testRows ?? "—"}` },
                        { label: "Uncertainty", value: latest.intervalMethod ? `${latest.intervalMethod} (n = ${latest.intervalN})` : "Not available" },
                        { label: "Model version", value: <code className="break-all font-mono text-xs">{latest.modelVersion}</code> },
                        { label: "Data fingerprint", value: <code className="font-mono text-xs">{latest.dataFingerprint?.slice(0, 16)}…</code> },
                        { label: "Service level", value: latest.serviceLevel ? `${Math.round(latest.serviceLevel * 100)}%` : "—" },
                      ]}
                    />
                    <p className="mt-4 text-xs leading-relaxed text-ink-muted">
                      MAE and RMSE are in each item&apos;s own unit, averaged across items. WAPE = total absolute error ÷ total actual demand; it is undefined when total demand is zero.
                    </p>
                  </div>
                </>
              )}
            </Section>

            <Section title="Out-of-sample tracking" description="Earlier forecasts compared with demand you recorded afterwards." bodyClassName="p-5">
              {realisedMetrics.n === 0 ? (
                <p className="text-sm text-ink-muted">No forecasted day has a recorded actual yet. Once you log demand for forecast dates, real-world error appears here.</p>
              ) : (
                <KeyValue
                  items={[
                    { label: "Forecast days with actuals", value: realisedMetrics.n },
                    { label: "MAE", value: realisedMetrics.mae === null ? "—" : round(realisedMetrics.mae, 2) },
                    { label: "WAPE", value: formatPercent(realisedMetrics.wape) },
                    { label: "Basis", value: synthetic ? "Includes synthetic data" : "Recorded actuals" },
                  ]}
                />
              )}
            </Section>
          </div>

          <Section title="Forecasts and preparation recommendations" description="Recommended preparation = forecast + a safety buffer sized from held-out errors at the chosen service level." className="mt-6" actions={<BasisBadge basis="estimated" />} bodyClassName="p-0">
            <div className="relative max-h-[28rem] overflow-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="sticky top-0 bg-card text-left text-xs text-ink-muted shadow-[0_1px_0_var(--border)]">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 font-medium">Date</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Menu item</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Forecast</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">80% range</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Prepare</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Usually</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-medium">Avoidable if usual*</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {dash.forecasts.map((f) => (
                    <tr key={`${f.targetDate}-${f.menuItem}`}>
                      <td className="px-5 py-2 text-ink-muted">{formatDate(f.targetDate)}</td>
                      <td className="px-3 py-2 font-medium text-ink">{f.menuItem}</td>
                      <td className="px-3 py-2 text-right tabular">{formatQuantity(round(f.predictedDemand, 1), f.unit)}</td>
                      <td className="px-3 py-2 text-right tabular text-ink-muted">{f.lowerBound === null ? "—" : `${round(f.lowerBound, 1)}–${round(f.upperBound ?? 0, 1)}`}</td>
                      <td className="px-3 py-2 text-right tabular font-semibold text-ink">{formatQuantity(f.recommendedPreparation, f.unit)}</td>
                      <td className="px-3 py-2 text-right tabular text-ink-muted">{f.typicalPreparation === null ? "—" : formatQuantity(round(f.typicalPreparation, 1), f.unit)}</td>
                      <td className="px-5 py-2 text-right tabular text-ink-muted">{f.typicalPreparation === null ? "—" : formatQuantity(round(Math.max(0, f.typicalPreparation - f.recommendedPreparation), 1), f.unit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-line px-5 py-3 text-xs text-ink-muted">* Estimated avoidable overproduction = usual preparation (same weekday, last 4 weeks) − recommended preparation. An estimate, not a measured outcome.</p>
          </Section>
        </>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Section title="Forecast history" bodyClassName="p-0">
          {dash.history.length === 0 ? (
            <p className="p-5 text-sm text-ink-muted">No model runs yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {dash.history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
                  <span className="font-medium text-ink">{ALGO[h.selectedAlgorithm] ?? h.selectedAlgorithm}</span>
                  <span className="text-xs text-ink-muted">{formatDateTime(h.createdAt, tz)} · {h.trainingRows} rows{h.mae !== null ? ` · MAE ${round(h.mae, 2)}` : ""}{h.wape !== null ? ` · WAPE ${formatPercent(h.wape)}` : ""}</span>
                  <span className="ml-auto flex gap-1.5">
                    {h.engine === "fallback_baseline" && <Pill tone="warning" dot={false}>Fallback</Pill>}
                    {h.isSyntheticData && <Pill tone="brand" dot={false}>Synthetic</Pill>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Datasets" bodyClassName="p-0">
          {summary.datasets.length === 0 ? (
            <p className="p-5 text-sm text-ink-muted">No datasets uploaded.</p>
          ) : (
            <ul className="divide-y divide-line">
              {summary.datasets.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-ink">{d.filename ?? d.source}</p>
                    <p className="text-xs text-ink-muted">{d.rowCount} rows{d.rejectedCount ? ` · ${d.rejectedCount} rejected at upload` : ""}{d.dateStart ? ` · ${formatDate(d.dateStart)} – ${formatDate(d.dateEnd)}` : ""}</p>
                  </div>
                  {(d.isSynthetic || d.source === "synthetic_demo") && <Pill tone="brand" dot={false}>Synthetic</Pill>}
                  <ActionButton variant="ghost" className="h-8 text-danger" action={deleteDatasetAction} payload={d.id} confirm={{ title: "Delete this dataset?", description: "Its observations are removed. Past forecasts remain in the history.", destructive: true, confirmLabel: "Delete" }}>
                    Delete
                  </ActionButton>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
