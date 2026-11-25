import { Ban, Check, MapPin } from "lucide-react";
import type { MatchComponents, MatchWeights } from "@/lib/domain/matching/types";
import { WEIGHT_KEYS, WEIGHT_LABELS } from "@/lib/domain/matching/weights";
import { round } from "@/lib/domain/units";
import { cn } from "@/lib/utils";

export function ScoreBadge({ score, size = "md" }: { score: number | null; size?: "sm" | "md" }) {
  const value = score === null ? null : Math.round(score * 100);
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-xl font-semibold tabular",
        size === "md" ? "size-12 text-lg" : "size-9 text-sm",
        value === null ? "bg-muted text-ink-muted" : value >= 80 ? "bg-forest text-lime" : value >= 60 ? "bg-emerald-50 text-forest" : "bg-muted text-ink",
      )}
      aria-label={value === null ? "Not eligible" : `Match score ${value} out of 100`}
    >
      {value ?? "—"}
    </span>
  );
}

/** The five normalised score components as compact meters. */
export function ComponentBars({ components, weights }: { components: MatchComponents; weights: MatchWeights | null }) {
  return (
    <dl className="grid grid-cols-5 gap-2">
      {WEIGHT_KEYS.map((k) => {
        const v = components[k];
        const w = weights?.[k];
        return (
          <div key={k} title={`${WEIGHT_LABELS[k].label}: ${WEIGHT_LABELS[k].description}`}>
            <dt className="flex items-center justify-between text-[0.65rem] font-medium uppercase tracking-wide text-ink-muted">
              <span>{WEIGHT_LABELS[k].symbol}</span>
              <span className="tabular">{v === null ? "n/a" : round(v, 2).toFixed(2)}</span>
            </dt>
            <dd className="mt-1 h-1.5 overflow-hidden rounded-full bg-emerald-50">
              {v !== null && <span className="block h-full rounded-full bg-emerald" style={{ width: `${Math.max(4, v * 100)}%` }} />}
            </dd>
            {w !== undefined && <dd className="mt-0.5 text-[0.6rem] text-ink-muted tabular">w {round(w, 2)}</dd>}
          </div>
        );
      })}
    </dl>
  );
}

export function MatchReasons({ eligible, explanation, ineligibilityReasons }: { eligible: boolean; explanation: string[]; ineligibilityReasons: string[] }) {
  const items = eligible ? explanation : ineligibilityReasons;
  return (
    <ul className="flex flex-col gap-1">
      {items.map((reason) => (
        <li key={reason} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
          {eligible ? <Check className="mt-0.5 size-3.5 shrink-0 text-emerald" aria-hidden /> : <Ban className="mt-0.5 size-3.5 shrink-0 text-danger" aria-hidden />}
          {reason}
        </li>
      ))}
    </ul>
  );
}

export function DistanceLabel({ km, status }: { km: number | null; status: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <MapPin className="size-3" aria-hidden />
      {km !== null ? `≈${round(km, 1)} km` : status === "listing_location_missing" ? "Distance unknown (no pickup coordinates)" : "Distance unknown (location not shared)"}
    </span>
  );
}
