import { ArrowRight, MapPin, ShieldCheck, Sparkles, Thermometer } from "lucide-react";

/**
 * Illustrative product preview for the landing page. All values are invented
 * for illustration and the component says so explicitly — it is not data.
 */
const demand = [62, 70, 66, 74, 92, 81, 55, 64, 72, 68, 77, 95, 84, 58];
const prepared = [80, 84, 82, 86, 108, 98, 70, 80, 84, 82, 88, 110, 98, 72];

function points(values: number[], w: number, h: number, max: number) {
  return values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (v / max) * h}`).join(" ");
}

export function HeroVisual() {
  const w = 300;
  const h = 96;
  const max = 120;
  return (
    <div className="relative mx-auto w-full max-w-[520px]">
      <div aria-hidden className="absolute -inset-6 -z-10 rounded-[2rem] bg-gradient-to-br from-emerald-50 via-transparent to-lime-50" />
      <div className="grid gap-4">
        {/* Forecast card */}
        <div className="rounded-2xl border border-line bg-card p-5 shadow-raised">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700">
                <Sparkles className="size-3.5" aria-hidden /> Predict AI
              </p>
              <p className="mt-1 text-sm font-semibold text-ink">Vegetable biryani — next 14 days</p>
            </div>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[0.65rem] font-medium uppercase tracking-wide text-ink-muted">Illustrative</span>
          </div>
          <svg viewBox={`0 0 ${w} ${h + 8}`} className="mt-4 h-28 w-full" role="img" aria-label="Illustrative chart: usual preparation above forecast demand">
            {[0.25, 0.5, 0.75].map((f) => (
              <line key={f} x1="0" x2={w} y1={h * f} y2={h * f} className="stroke-line" strokeDasharray="3 4" />
            ))}
            <polyline points={points(prepared, w, h, max)} fill="none" className="stroke-ink-muted/40" strokeWidth="2" strokeDasharray="5 4" />
            <polyline points={points(demand, w, h, max)} fill="none" className="stroke-emerald" strokeWidth="2.5" strokeLinejoin="round" />
          </svg>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-emerald" /> Forecast demand</span>
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded border-t-2 border-dashed border-ink-muted/50" /> Usual preparation</span>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-[1.25fr_1fr]">
          {/* Match card */}
          <div className="rounded-2xl border border-line bg-card p-5 shadow-raised">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Match AI</p>
            <p className="mt-1 text-sm font-semibold text-ink">Surplus: 24 portions</p>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted"><Thermometer className="size-3" aria-hidden /> Refrigerated · collect by 21:00</p>
            <ul className="mt-4 flex flex-col gap-2.5">
              {[
                { name: "Community kitchen", score: 92, km: "1.2" },
                { name: "Night shelter", score: 81, km: "3.4" },
              ].map((r) => (
                <li key={r.name} className="flex items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-sm font-semibold text-forest tabular">{r.score}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{r.name}</span>
                    <span className="flex items-center gap-1 text-xs text-ink-muted"><MapPin className="size-3" aria-hidden /> ≈{r.km} km · eligible</span>
                  </span>
                  <ArrowRight className="size-4 text-ink-muted" aria-hidden />
                </li>
              ))}
            </ul>
          </div>
          {/* Impact card */}
          <div className="flex flex-col justify-between rounded-2xl bg-forest p-5 text-white shadow-raised">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-lime">Impact</p>
              <p className="mt-1 text-sm font-semibold">Counted only after both sides confirm</p>
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2.5 text-xs">
              <ShieldCheck className="size-4 text-lime" aria-hidden />
              Business ✓ · Recipient ✓
            </div>
          </div>
        </div>
        <p className="text-center text-[0.7rem] text-ink-muted">Illustrative product preview. Figures are examples, not platform data.</p>
      </div>
    </div>
  );
}
