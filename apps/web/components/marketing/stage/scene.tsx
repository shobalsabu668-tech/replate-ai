"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type { Group } from "three";
import { ChartGuides } from "./chart-guides";
import { CameraRig } from "./camera-rig";
import { buildFormations } from "./formations";
import { frame } from "./frame-state";
import { Grains } from "./grains";
import { LabelProjector } from "./labels";
import { Leaf } from "./leaf";
import { Lights } from "./lights";
import { computeLayout } from "./layout";
import { RecipientMap } from "./map";
import { businessMound, Mound, recipientMound } from "./mound";
import { Plate } from "./plate";
import { TIERS, type Tier } from "./quality";
import { RimRing } from "./rim-ring";
import { stageStore } from "./stage-store";
import { ContactBlob, Table } from "./table";
import { damp, easeInOutCubic, reducedMotionStill, seg } from "./timeline";

const OPEN_RING = 290 / 360;

/**
 * Runs before every other frame callback: smooths the scroll target, advances
 * the intro, and asks for another frame only while something is still moving
 * (the canvas uses frameloop="demand", so an idle page costs nothing).
 */
function TimelineDriver({ reduced }: { reduced: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => stageStore.subscribe(() => invalidate()), [invalidate]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    frame.time += dt;
    frame.reducedMotion = reduced;
    const { t: target, handover } = stageStore.get();
    const demoTarget = handover ? (Number(handover.business) + Number(handover.recipient)) / 2 : -1;
    if (reduced) {
      frame.t = reducedMotionStill(target);
      frame.intro = 1;
      frame.demoClosure = demoTarget;
      return;
    }
    frame.t = Math.abs(target - frame.t) < 0.0004 ? target : damp(frame.t, target, 3.4, dt);
    if (demoTarget < 0) frame.demoClosure = -1;
    else frame.demoClosure = frame.demoClosure < 0 ? 0 : damp(frame.demoClosure, demoTarget, 3, dt);
    if (frame.intro < 1) frame.intro = Math.min(1, frame.intro + dt / 2.3);

    const settling = frame.t !== target || (demoTarget >= 0 && Math.abs(frame.demoClosure - demoTarget) > 0.002);
    const ambient = frame.t < 0.62 || frame.intro < 1; // hero drips, intro pour
    if (settling || ambient) state.invalidate();
  }, -1);
  return null;
}

/**
 * The kitchen's plate: sinks into the dark while its food is a forecast chart
 * (an empty plate under the chart is only clutter), rises again for the
 * rescue, and shrinks away once the food has left for the recipient.
 */
function KitchenPlate({ children }: { children: React.ReactNode }) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const t = frame.t;
    const away = easeInOutCubic(seg(t, [2.26, 2.44])) * (1 - easeInOutCubic(seg(t, [2.9, 3.06])));
    const k = 1 - easeInOutCubic(seg(t, [4.02, 4.26]));
    g.visible = k > 0.001 && away < 0.999;
    g.position.y = -2.4 * away;
    g.scale.setScalar(Math.max(0.0001, k));
  });
  return <group ref={ref}>{children}</group>;
}

/** Lowers the pixel ratio when frames run long (measured only while animating). */
function PerformanceGovernor({ dprMin }: { dprMin: number }) {
  const sample = useRef({ ema: 1 / 60, frames: 0 });
  useFrame((state, delta) => {
    if (delta > 0.25) return; // first frame after an idle gap
    const s = sample.current;
    s.ema = s.ema * 0.92 + delta * 0.08;
    s.frames++;
    if (s.frames > 45 && s.ema > 1 / 36) {
      const dpr = state.viewport.dpr;
      if (dpr > dprMin + 0.01) state.setDpr(Math.max(dprMin, dpr - 0.25));
      s.frames = 0;
      s.ema = 1 / 60;
    }
  });
  return null;
}

export function Scene({ tier, reduced }: { tier: Tier; reduced: boolean }) {
  const size = useThree((s) => s.size);
  // Same breakpoint as usePortrait(): (max-aspect-ratio: 9/10).
  const portrait = size.width / Math.max(1, size.height) <= 0.9;
  const layout = useMemo(() => computeLayout(portrait), [portrait]);
  const settings = TIERS[tier];
  const formations = useMemo(
    () => buildFormations(layout, settings.grainsPerPortion, settings.grainScale),
    [layout, settings],
  );
  const { x: px, z: pz } = layout.recipientPlate;

  useEffect(() => {
    // Pour the rice only when the visitor arrives at the top of the page.
    frame.intro = !reduced && stageStore.get().t < 0.2 ? 0 : 1;
  }, [reduced]);

  return (
    <>
      <TimelineDriver reduced={reduced} />
      <CameraRig layout={layout} />
      <Lights layout={layout} shadows={settings.shadows} shadowMapSize={settings.shadowMapSize} />
      <Table layout={layout} />

      {/* The kitchen's plate: the logo's open ring, the habit-sized heap, a leaf on top. */}
      <KitchenPlate>
        <ContactBlob />
        <Plate />
        <Mound amounts={businessMound} />
        <RimRing
          gapAngle={layout.gapAngle}
          arc={() => OPEN_RING}
          glow={(t) => (0.8 - 0.42 * seg(t, [1.3, 1.6])) * Math.min(1, frame.intro * 1.5)}
        />
        {/* Resting on the slope that faces the hero camera, tilted toward it. */}
        <Leaf
          position={[0.12, formations.heapPeak - 0.035, 0.16]}
          rotation={[0.5, 0.9, -0.28]}
          visible={(t) => (frame.intro > 0.92 ? 1 - seg(t, [1.26, 1.4]) : 0)}
        />
      </KitchenPlate>

      <RecipientMap layout={layout} />
      <group position={[px, 0, pz]}>
        <Mound amounts={recipientMound} />
        <Leaf position={[-0.04, formations.surplusPeak + 0.014, 0.03]} visible={(t) => seg(t, [4.04, 4.2])} />
      </group>

      <Grains formations={formations} />
      <ChartGuides formations={formations} />
      <LabelProjector layout={layout} formations={formations} />
      <PerformanceGovernor dprMin={1} />
    </>
  );
}
