"use client";

import { useId, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { MatchRecipient, MatchResult } from "@/lib/domain/matching/types";
import { WEIGHT_KEYS } from "@/lib/domain/matching/weights";
import { cn } from "@/lib/utils";
import { roundParts, SCORE_PARTS } from "../score-parts";
import { evaluateScenario, SCENARIO_BY_SLOT, SCENARIO_LISTING, SCENARIO_NOW, scoreLabel } from "./match-scenario";

const KM_PER_DEGREE = 111.195;
const HOURS = [
  { value: "09:00-22:00", label: "Open now, until 22:00" },
  { value: "08:00-20:00", label: "Open now, until 20:00" },
  { value: "19:30-23:00", label: "From 19:30 to 23:00" },
  { value: "08:00-16:00", label: "Until 16:00 only" },
] as const;

interface WhatIf {
  refrigeration: boolean;
  transport: boolean;
  remaining: number;
  distanceKm: number;
  hours: string;
}

function initialWhatIf(slot: number): WhatIf {
  const { recipient, distanceKm } = SCENARIO_BY_SLOT[slot];
  return {
    refrigeration: recipient.hasRefrigeration,
    transport: recipient.hasRefrigeratedTransport,
    remaining: Math.max(0, recipient.capacityPortionsPerDay - recipient.committedPortionsToday),
    distanceKm: Math.round((distanceKm ?? 1) * 2) / 2,
    hours: `${recipient.pickupStart}-${recipient.pickupEnd}`,
  };
}

function applyWhatIf(base: MatchRecipient, w: WhatIf): MatchRecipient {
  const [pickupStart, pickupEnd] = w.hours.split("-");
  const capacity = Math.max(base.capacityPortionsPerDay, w.remaining);
  return {
    ...base,
    hasRefrigeration: w.refrigeration,
    hasRefrigeratedTransport: w.transport,
    capacityPortionsPerDay: capacity,
    committedPortionsToday: capacity - w.remaining,
    approxLatitude: w.distanceKm / KM_PER_DEGREE,
    approxLongitude: 0,
    pickupStart,
    pickupEnd,
  };
}

type Points = Partial<Record<(typeof WEIGHT_KEYS)[number], { got: number; max: number }>>;

/** Each part's points out of its share of 100. The points add up to the score shown above them. */
function pointsFor(result: MatchResult): Points | null {
  const { components, appliedWeights, score } = result;
  if (!components || !appliedWeights || score === null) return null;
  const present = WEIGHT_KEYS.filter((k) => components[k] !== null);
  const max = roundParts(
    present.map((k) => appliedWeights[k] * 100),
    100,
  );
  const got = roundParts(
    present.map((k) => (components[k] ?? 0) * appliedWeights[k] * 100),
    Math.round(score * 100),
  );
  return Object.fromEntries(present.map((k, i) => [k, { got: Math.min(got[i], max[i]), max: max[i] }]));
}

const deadline = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(
  SCENARIO_LISTING.collectionDeadline,
);
const minutesLeft = Math.round((SCENARIO_LISTING.collectionDeadline.getTime() - SCENARIO_NOW.getTime()) / 60_000);

export function MatchExplainer() {
  const id = useId();
  const [slot, setSlot] = useState(0);
  const [whatIf, setWhatIf] = useState<WhatIf>(() => initialWhatIf(0));
  const base = SCENARIO_BY_SLOT[slot].recipient;
  const result = useMemo(() => evaluateScenario(applyWhatIf(base, whatIf)), [base, whatIf]);
  const points = result.eligible ? pointsFor(result) : null;
  const changed = JSON.stringify(whatIf) !== JSON.stringify(initialWhatIf(slot));

  const choose = (next: number) => {
    setSlot(next);
    setWhatIf(initialWhatIf(next));
  };
  const update = (patch: Partial<WhatIf>) => setWhatIf((w) => ({ ...w, ...patch }));

  return (
    <div role="group" aria-label="Try Match AI on an example food post" className="mt-8 overflow-hidden rounded-[1.25rem] border border-porcelain/12 bg-stage-900 text-porcelain shadow-[0_30px_80px_-40px_rgb(0_0_0/0.8)]">
      <div className="border-b border-porcelain/10 px-5 py-4">
        <p className="mk-eyebrow text-porcelain/50">Try it · runs the app&apos;s real matching code</p>
        <p className="mt-1.5 text-sm text-porcelain/85">
          <span className="text-porcelain">{SCENARIO_LISTING.title}</span> · {SCENARIO_LISTING.quantity} portions · keep chilled · collect
          by {deadline} ({Math.floor(minutesLeft / 60)} h {minutesLeft % 60} min left)
        </p>
        <p className="mt-1 text-xs text-porcelain/45">Example food and groups, not real data.</p>
      </div>

      <fieldset className="border-b border-porcelain/10 px-5 py-4">
        <legend className="sr-only">Choose a group</legend>
        <div className="flex flex-wrap gap-2">
          {SCENARIO_BY_SLOT.map((r, i) => {
            const selected = i === slot;
            return (
              <label
                key={r.recipientId}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1.5 text-xs transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-lime",
                  selected ? "border-lime bg-lime text-forest" : "border-porcelain/20 text-porcelain/80 hover:border-porcelain/45",
                )}
              >
                <input type="radio" name={`${id}-recipient`} className="sr-only" checked={selected} onChange={() => choose(i)} />
                {r.recipient.name}
                <span className={cn("ml-1.5 font-mono", selected ? "text-forest/70" : r.eligible ? "text-lime/80" : "text-clay")}>
                  {r.eligible ? scoreLabel(r.score) : "✕"}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-5 px-5 py-5">
        <div aria-live="polite" className="flex items-end gap-4">
          {result.eligible ? (
            <>
              <p className="font-display text-6xl leading-none text-lime tabular">{scoreLabel(result.score)}</p>
              <p className="pb-1 text-sm text-porcelain/70">
                Match score for {base.name}
                <span className="block text-porcelain/45">out of 100: the points below add up to it</span>
              </p>
            </>
          ) : (
            <div>
              <p className="font-display text-2xl text-clay">Can&apos;t take it, so it isn&apos;t scored</p>
              <ul className="mt-2 flex flex-col gap-1 text-sm text-porcelain/80">
                {result.ineligibilityReasons.map((reason) => (
                  <li key={reason}>✕ {reason}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {result.eligible && result.components && points && (
          <dl className="grid gap-2.5">
            {WEIGHT_KEYS.map((k) => {
              const value = result.components?.[k];
              const part = points[k];
              return (
                <div key={k} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 text-xs">
                  <dt className="text-porcelain/70" title={SCORE_PARTS[k].explain}>
                    {SCORE_PARTS[k].name}
                  </dt>
                  <dd className="h-1.5 overflow-hidden rounded-full bg-porcelain/10">
                    <span
                      className="block h-full rounded-full bg-lime transition-[width] duration-300"
                      style={{ width: `${Math.round((value ?? 0) * 100)}%` }}
                    />
                  </dd>
                  <dd className="font-mono tabular text-porcelain/70">
                    {part ? part.got : "n/a"}
                    {part && <span className="text-porcelain/35"> / {part.max}</span>}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}

        {result.eligible && (
          <ul className="flex flex-col gap-1.5 border-t border-porcelain/10 pt-4 text-sm text-porcelain/75">
            {result.explanation.map((line) => (
              <li key={line} className="flex gap-2">
                <span aria-hidden className="text-lime">
                  ✓
                </span>
                {line}
              </li>
            ))}
          </ul>
        )}
      </div>

      <fieldset className="grid gap-4 border-t border-porcelain/10 bg-stage-950/40 px-5 py-5 text-sm">
        <legend className="mk-eyebrow float-left mb-1 w-full text-porcelain/50">What if {base.name.toLowerCase()}…</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <label className="flex items-center gap-2.5">
            <input
              type="checkbox"
              className="size-4 accent-lime"
              checked={whatIf.refrigeration}
              onChange={(e) => update({ refrigeration: e.target.checked })}
            />
            has a fridge
          </label>
          <label className="flex items-center gap-2.5">
            <input
              type="checkbox"
              className="size-4 accent-lime"
              checked={whatIf.transport}
              onChange={(e) => update({ transport: e.target.checked })}
            />
            has cold transport
          </label>
        </div>
        {/* Explicit for/id pairs: an <output> inside the <label> would otherwise become the labelled control. */}
        <div className="grid gap-1.5">
          <span className="flex justify-between text-porcelain/80">
            <label htmlFor={`${id}-remaining`}>has room today for</label>
            <output htmlFor={`${id}-remaining`} className="font-mono text-lime tabular">
              {whatIf.remaining} portions
            </output>
          </span>
          <input
            id={`${id}-remaining`}
            type="range"
            min={0}
            max={120}
            step={1}
            value={whatIf.remaining}
            aria-valuetext={`${whatIf.remaining} portions`}
            onChange={(e) => update({ remaining: Number(e.target.value) })}
            className="accent-lime"
          />
        </div>
        <div className="grid gap-1.5">
          <span className="flex justify-between text-porcelain/80">
            <label htmlFor={`${id}-distance`}>is this far away</label>
            <output htmlFor={`${id}-distance`} className="font-mono text-lime tabular">
              ≈{whatIf.distanceKm} km
            </output>
          </span>
          <input
            id={`${id}-distance`}
            type="range"
            min={0.5}
            max={15}
            step={0.5}
            value={whatIf.distanceKm}
            aria-valuetext={`about ${whatIf.distanceKm} kilometres`}
            onChange={(e) => update({ distanceKm: Number(e.target.value) })}
            className="accent-lime"
          />
        </div>
        <label className="grid gap-1.5">
          <span className="text-porcelain/80">can collect</span>
          <select
            value={whatIf.hours}
            onChange={(e) => update({ hours: e.target.value })}
            className="h-10 rounded-lg border border-porcelain/20 bg-stage-950 px-3 text-porcelain outline-none focus-visible:outline-2 focus-visible:outline-lime"
          >
            {HOURS.map((h) => (
              <option key={h.value} value={h.value}>
                {h.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => setWhatIf(initialWhatIf(slot))}
          disabled={!changed}
          className="inline-flex w-fit items-center gap-2 rounded-full border border-porcelain/20 px-3.5 py-1.5 text-xs text-porcelain/80 outline-none transition-colors hover:border-porcelain/45 focus-visible:outline-2 focus-visible:outline-lime disabled:opacity-40"
        >
          <RotateCcw className="size-3.5" aria-hidden /> Reset {base.name.toLowerCase()}
        </button>
      </fieldset>
    </div>
  );
}
