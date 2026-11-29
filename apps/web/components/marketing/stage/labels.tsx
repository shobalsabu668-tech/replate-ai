"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useSyncExternalStore } from "react";
import { Vector3 } from "three";
import { cn } from "@/lib/utils";
import { scoreLabel } from "../home/match-scenario";
import type { Formations } from "./formations";
import { frame } from "./frame-state";
import { computeLayout, type StageLayout } from "./layout";
import { stageStore } from "./stage-store";
import { band, BEAT, seg } from "./timeline";

/**
 * Crisp DOM labels pinned to points in the scene. The projector (inside the
 * canvas) writes transforms and opacity straight to the elements every frame:
 * no React renders. Decorative: the chapter text says the same thing.
 */
const registry = new Map<string, HTMLElement>();
const register = (id: string) => (el: HTMLElement | null) => {
  if (el) registry.set(id, el);
  else registry.delete(id);
};

interface LabelSpec {
  id: string;
  at: Vector3;
  visible: (t: number) => number;
  /** Optional secondary detail opacity (score or reason), written to --detail. */
  detail?: (t: number) => number;
}

const v = new Vector3();

export function LabelProjector({ layout, formations }: { layout: StageLayout; formations: Formations }) {
  const specs = useMemo<LabelSpec[]>(() => {
    const cols = formations.columns;
    // Legend labels hang right-aligned off the last day (a Sunday: thickest avoidable layer),
    // inside the chart's own width so they never clip at the screen edge.
    const last = cols[cols.length - 1];
    const right = last.x + 0.06;
    const { x: px, z: pz } = layout.recipientPlate;
    return [
      {
        id: "usual",
        at: new Vector3(right, last.usualTop + 0.012, last.z + 0.075),
        visible: (t) => band(t, 2.32, 2.5, 2.98, 3.1),
      },
      {
        id: "avoidable",
        at: new Vector3(right, (last.recommendedTop + last.usualTop) / 2, last.z + 0.075),
        visible: (t) => band(t, 2.36, 2.5, 2.58, 2.72),
      },
      {
        id: "recommended",
        at: new Vector3(right, last.recommendedTop + 0.01, last.z + 0.075),
        visible: (t) => band(t, 2.68, 2.84, 2.98, 3.1),
      },
      {
        id: "chart-note",
        at: new Vector3(cols[0].x - 0.08, cols[layout.portrait ? 7 : 0].baseY - 0.03, cols[0].z),
        visible: (t) => band(t, 2.3, 2.5, 2.98, 3.1),
      },
      ...layout.recipients.map((r, i) => ({
        id: `recipient-${i}`,
        at: new Vector3(r.x, 0.12, r.z + (r.top ? 0.62 : 0.36)),
        visible: (t: number) => band(t, BEAT.mapIn[0] + i * 0.025, BEAT.mapIn[0] + 0.14 + i * 0.025, 4.0, 4.2),
        detail: (t: number) => (r.eligible ? seg(t, BEAT.scores) : seg(t, BEAT.rules)),
      })),
      {
        id: "handover",
        at: new Vector3(px + 0.8, 0.13, pz + 0.85),
        visible: (t) => band(t, 4.3, 4.45, 4.98, 5.02),
      },
    ];
  }, [layout, formations]);

  useFrame((state) => {
    const { width, height } = state.size;
    const t = frame.t;
    // The camera rig moved the camera earlier this frame; three only refreshes its world
    // matrix inside render(). Without this, on-demand frames (reduced motion) would project
    // labels with the previous shot's camera.
    state.camera.updateMatrixWorld();
    for (const spec of specs) {
      const el = registry.get(spec.id);
      if (!el) continue;
      const o = spec.visible(t);
      if (o <= 0.001) {
        if (el.style.opacity !== "0") el.style.opacity = "0";
        continue;
      }
      v.copy(spec.at).project(state.camera);
      if (v.z > 1) {
        el.style.opacity = "0";
        continue;
      }
      const x = (v.x * 0.5 + 0.5) * width;
      const y = (-v.y * 0.5 + 0.5) * height;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.style.opacity = o.toFixed(3);
      if (spec.detail) el.style.setProperty("--detail", spec.detail(t).toFixed(3));
    }
  });

  return null;
}

/* --------------------------------------------------------------------------
 * DOM side (rendered beside the canvas).
 * ------------------------------------------------------------------------ */

/** "b" business confirmed, "r" recipient confirmed: from the demo once used, else the scroll story. */
function useHandoverState() {
  return useSyncExternalStore(
    stageStore.subscribe,
    () => {
      const { t, handover } = stageStore.get();
      if (handover) return `${handover.business ? "b" : ""}${handover.recipient ? "r" : ""}`;
      const k = seg(t, BEAT.confirm);
      return k >= 1 ? "br" : k >= 0.5 ? "b" : "";
    },
    () => "",
  );
}

const pill = "absolute left-0 top-0 whitespace-nowrap will-change-transform opacity-0";

export function StageLabels({ portrait }: { portrait: boolean }) {
  const recipients = useMemo(() => computeLayout(portrait).recipients, [portrait]);
  const state = useHandoverState();
  const business = state.includes("b");
  const recipient = state.includes("r");
  const status = business && recipient ? "Completed" : business || recipient ? "Handover pending" : "Pickup scheduled";
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden font-mono text-[0.68rem] tracking-wide text-porcelain">
      {/* Chart legend beside the last column (wide screens; tall screens use the HTML legend). */}
      <span ref={register("usual")} className={cn(pill, "[@media(max-aspect-ratio:9/10)]:hidden")}>
        <span className="inline-block -translate-x-full -translate-y-[150%] text-porcelain/80">┄ What you usually make</span>
      </span>
      <span ref={register("avoidable")} className={cn(pill, "[@media(max-aspect-ratio:9/10)]:hidden")}>
        <span className="inline-block -translate-x-full -translate-y-1/2 rounded-full border border-ghost/60 bg-stage-950/80 px-2 py-0.5 text-ghost">
          Not needed · estimate
        </span>
      </span>
      <span ref={register("recommended")} className={cn(pill, "[@media(max-aspect-ratio:9/10)]:hidden")}>
        <span className="inline-block -translate-x-full -translate-y-[150%] rounded-full bg-lime px-2 py-0.5 text-forest">Suggested</span>
      </span>
      <span ref={register("chart-note")} className={pill}>
        <span className="inline-block translate-y-3 text-porcelain/70">Example · one dish · 14 days</span>
      </span>
      {recipients.map((r, i) => (
        <span key={r.name} ref={register(`recipient-${i}`)} className={pill}>
          <span className="flex -translate-x-1/2 flex-col items-center gap-1">
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5",
                r.eligible ? "border-porcelain/25 bg-stage-950/75" : "border-porcelain/10 bg-stage-950/60 text-porcelain/60",
                r.top && "border-lime/60 text-lime",
              )}
            >
              {r.name}
              {r.eligible && <span className="ml-1.5 opacity-[var(--detail,0)]">· {scoreLabel(r.score)}</span>}
            </span>
            {!r.eligible && r.reason && (
              // A backdrop like the name pill's: the stream of grains can pass behind a label
              // while someone lingers on the Match explainer, and the reason must stay legible.
              <span className="max-w-[11rem] whitespace-normal rounded-md bg-stage-950/75 px-2 py-1 text-center leading-snug text-clay opacity-[var(--detail,0)] max-xl:hidden">
                ✕ {r.reason}
              </span>
            )}
            {!r.eligible && (
              <span className="rounded-full bg-stage-950/75 px-2 py-0.5 text-clay opacity-[var(--detail,0)] xl:hidden">✕ not eligible</span>
            )}
          </span>
        </span>
      ))}
      <span ref={register("handover")} className={pill}>
        <span className="flex -translate-x-1/2 items-center gap-2 rounded-full border border-porcelain/20 bg-stage-950/80 px-3 py-1">
          <span className={business ? "text-lime" : "text-porcelain/50"}>Business {business ? "✓" : "○"}</span>
          <span className="text-porcelain/30">·</span>
          <span className={recipient ? "text-lime" : "text-porcelain/50"}>Recipient {recipient ? "✓" : "○"}</span>
          <span className="text-porcelain/30">·</span>
          <span className={business && recipient ? "text-lime" : "text-porcelain/70"}>{status}</span>
        </span>
      </span>
    </div>
  );
}
