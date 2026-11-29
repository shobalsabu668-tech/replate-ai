"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferGeometry, type Group, Line, LineBasicMaterial, LineDashedMaterial, LineSegments, Vector3 } from "three";
import type { Formations } from "./formations";
import { frame } from "./frame-state";
import { band } from "./timeline";

type Role = "usual" | "baseline" | "ticks";
type Guide = Line & { material: LineBasicMaterial; userData: { role: Role } };

/** Opacity of each guide for the current story position. */
const OPACITY: Record<Role, (t: number) => number> = {
  usual: (t) => 0.6 * band(t, 2.3, 2.5, 3.0, 3.14),
  baseline: (t) => 0.3 * band(t, 2.2, 2.45, 3.0, 3.14),
  ticks: (t) => 0.95 * band(t, 2.6, 2.84, 3.0, 3.14),
};

/**
 * Hairline guides that make the grain columns read as the app's forecast
 * chart: a dashed line at the usual preparation, lime ticks at the
 * recommended preparation (forecast + buffer), and a baseline per row.
 */
export function ChartGuides({ formations }: { formations: Formations }) {
  const group = useRef<Group>(null);
  const guides = useMemo(() => {
    const rows = new Map<number, typeof formations.columns>();
    for (const c of formations.columns) rows.set(c.row, [...(rows.get(c.row) ?? []), c]);
    const out: Line[] = [];
    for (const cols of rows.values()) {
      const usual = new Line(
        new BufferGeometry().setFromPoints(cols.map((c) => new Vector3(c.x, c.usualTop + 0.012, c.z + 0.075))),
        new LineDashedMaterial({ color: "#f3efe6", dashSize: 0.035, gapSize: 0.03, transparent: true, opacity: 0, depthWrite: false }),
      );
      usual.computeLineDistances();
      usual.userData = { role: "usual" };
      const half = (cols[1] ? cols[1].x - cols[0].x : 0.2) / 2;
      const baseline = new Line(
        new BufferGeometry().setFromPoints([
          new Vector3(cols[0].x - half, cols[0].baseY - 0.025, cols[0].z),
          new Vector3(cols[cols.length - 1].x + half, cols[0].baseY - 0.025, cols[0].z),
        ]),
        new LineBasicMaterial({ color: "#f3efe6", transparent: true, opacity: 0, depthWrite: false }),
      );
      baseline.userData = { role: "baseline" };
      out.push(usual, baseline);
    }
    const tickPts: Vector3[] = [];
    for (const c of formations.columns) {
      tickPts.push(
        new Vector3(c.x - 0.078, c.recommendedTop + 0.01, c.z + 0.07),
        new Vector3(c.x + 0.078, c.recommendedTop + 0.01, c.z + 0.07),
      );
    }
    const ticks = new LineSegments(
      new BufferGeometry().setFromPoints(tickPts),
      new LineBasicMaterial({ color: "#c7e89b", transparent: true, opacity: 0, depthWrite: false }),
    );
    ticks.userData = { role: "ticks" };
    out.push(ticks);
    return out;
  }, [formations]);

  useEffect(
    () => () => {
      for (const g of guides) {
        g.geometry.dispose();
        (g.material as LineBasicMaterial).dispose();
      }
    },
    [guides],
  );

  useFrame(() => {
    for (const child of group.current?.children ?? []) {
      const guide = child as Guide;
      guide.material.opacity = OPACITY[guide.userData.role](frame.t);
    }
  });

  return (
    <group ref={group}>
      {guides.map((g, i) => (
        <primitive key={i} object={g} />
      ))}
    </group>
  );
}
