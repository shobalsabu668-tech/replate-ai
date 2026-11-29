"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  BufferGeometry,
  Color,
  type Group,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  type Mesh,
  type MeshPhysicalMaterial,
  Vector3,
} from "three";
import { frame } from "./frame-state";
import type { RecipientSlot, StageLayout } from "./layout";
import { createPorcelain } from "./plate";
import { plateGeometry } from "./plate-geometry";
import { RimRing } from "./rim-ring";
import { ContactBlob } from "./table";
import { band, BEAT, clamp01, easeInOutCubic, easeOutCubic, seg, stagger } from "./timeline";

const MINI = 0.55;
const PORCELAIN = new Color("#f2ede2");
const DIMMED = new Color("#3b4a41");

/**
 * How far the top match's ring is closed: by the demo's confirmations once
 * the visitor uses it, otherwise by scroll. The epilogue (t ≥ 5) is always closed.
 */
export function closure(t: number) {
  if (t > 5.001) return 1;
  return frame.demoClosure >= 0 ? frame.demoClosure : seg(t, BEAT.confirm);
}

function RecipientPlate({ slot, index, gapAngle }: { slot: RecipientSlot; index: number; gapAngle: number }) {
  const group = useRef<Group>(null);
  const plate = useRef<Mesh>(null);
  const material = useMemo(() => createPorcelain(), []);
  useEffect(() => () => material.dispose(), [material]);

  useFrame(() => {
    const g = group.current;
    const porcelain = plate.current?.material as MeshPhysicalMaterial | undefined;
    if (!g || !porcelain) return;
    const t = frame.t;
    const appear = easeOutCubic(stagger(seg(t, BEAT.mapIn), index / 5, 0.5));
    // Everyone but the top match leaves once the food is on its way.
    const leave = slot.top ? 0 : seg(t, [4.05, 4.4]);
    const grow = slot.top ? easeInOutCubic(seg(t, BEAT.select)) : 0;
    const s = (MINI + (1 - MINI) * grow) * appear * (1 - leave);
    g.visible = s > 0.001;
    g.scale.setScalar(Math.max(s, 0.0001));
    const dim = slot.eligible ? 0 : seg(t, BEAT.rules);
    porcelain.color.copy(PORCELAIN).lerp(DIMMED, dim * 0.85);
    porcelain.clearcoat = 1 - dim * 0.7;
  });

  const scoreArc = (t: number) => (slot.score ?? 0) * easeInOutCubic(seg(t, BEAT.scores));
  return (
    <group ref={group} position={[slot.x, 0, slot.z]}>
      <ContactBlob />
      <mesh ref={plate} geometry={plateGeometry()} material={material} castShadow receiveShadow />
      {slot.eligible && (
        <RimRing
          gapAngle={gapAngle}
          arc={(t) => (slot.top ? scoreArc(t) + (1 - (slot.score ?? 0)) * closure(t) : scoreArc(t))}
          glow={(t) => (slot.top ? 0.55 * seg(t, BEAT.scores) + 0.45 * closure(t) : 0.55 * seg(t, BEAT.scores) * (1 - seg(t, [4.05, 4.3])))}
        />
      )}
    </group>
  );
}

function makeCircle(radius: number, index: number) {
  const pts: Vector3[] = [];
  for (let i = 0; i <= 160; i++) {
    const a = (i / 160) * Math.PI * 2;
    pts.push(new Vector3(Math.cos(a) * radius, 0.004, Math.sin(a) * radius));
  }
  const line = new Line(
    new BufferGeometry().setFromPoints(pts),
    new LineDashedMaterial({ color: "#c7e89b", dashSize: 0.06, gapSize: 0.07, transparent: true, opacity: 0, depthWrite: false }),
  );
  line.computeLineDistances();
  line.userData = { kind: "ring", index };
  return line;
}

type Fadeable = Line & { material: LineBasicMaterial; userData: { kind: "ring" | "link"; index: number } };

export function RecipientMap({ layout }: { layout: StageLayout }) {
  const { recipients } = layout;
  const lines = useRef<Group>(null);
  const objects = useMemo(() => {
    const rings = (layout.portrait ? [1.6, 2.6, 3.6] : [1.6, 2.7, 3.8]).map(makeCircle);
    const links = recipients.map((r, index) => {
      const line = new Line(
        new BufferGeometry().setFromPoints([new Vector3(0, 0.005, 0), new Vector3(r.x, 0.005, r.z)]),
        r.top
          ? new LineDashedMaterial({ color: "#c7e89b", dashSize: 0.05, gapSize: 0.05, transparent: true, opacity: 0, depthWrite: false })
          : new LineBasicMaterial({ color: "#f3efe6", transparent: true, opacity: 0, depthWrite: false }),
      );
      line.computeLineDistances();
      line.userData = { kind: "link", index };
      return line;
    });
    return [...rings, ...links];
  }, [layout.portrait, recipients]);
  useEffect(
    () => () => {
      for (const l of objects) {
        l.geometry.dispose();
        (l.material as LineBasicMaterial).dispose();
      }
    },
    [objects],
  );

  useFrame(() => {
    const t = frame.t;
    const mapVisible = band(t, 3.08, 3.3, 4.05, 4.4);
    for (const child of lines.current?.children ?? []) {
      const line = child as Fadeable;
      const { kind, index } = line.userData;
      if (kind === "ring") {
        line.material.opacity = 0.22 * mapVisible * clamp01(1.2 - index * 0.25);
        continue;
      }
      const r = recipients[index];
      const appear = stagger(seg(t, BEAT.mapIn), index / 5, 0.5);
      const ruledOut = r.eligible ? 0 : seg(t, BEAT.rules);
      const chosen = r.top ? seg(t, BEAT.select) : 0;
      line.material.opacity = mapVisible * appear * (0.22 * (1 - ruledOut * 0.85) + 0.5 * chosen);
    }
  });

  return (
    <group>
      <group ref={lines}>
        {objects.map((line, i) => (
          <primitive key={i} object={line} />
        ))}
      </group>
      {recipients.map((slot, i) => (
        <RecipientPlate key={slot.name} slot={slot} index={i} gapAngle={layout.recipientGapAngle} />
      ))}
    </group>
  );
}

