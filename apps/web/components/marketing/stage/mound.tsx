"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferAttribute, BufferGeometry, type Mesh, MeshStandardMaterial } from "three";
import { mound, MOUNDS } from "./formations";
import { frame } from "./frame-state";
import { plateTopY } from "./plate-geometry";
import { easeInOutCubic, easeOutCubic, seg } from "./timeline";

/**
 * The rice body under the grains: a matte mound whose profile follows the
 * story, so gaps between grains read as more rice, not as holes. The profile
 * is recomputed only while the story moves (≈1k vertices).
 */
const RINGS = 26;
const SEGMENTS = 56;
const R_MAX = 0.62;
const INSET = 0.012;
/** Scratch profile heights (filled and consumed synchronously inside one frame callback). */
const ys = new Float32Array(RINGS + 1);

export interface MoundAmounts {
  served: number;
  cap: number;
  surplus: number;
}

/** How much of each mound sits on the kitchen's plate at story position t. */
export function businessMound(t: number): MoundAmounts {
  const intro = easeOutCubic(Math.min(1, Math.max(0, (frame.intro - 0.18) / 0.72)));
  return {
    served: intro * (1 - easeInOutCubic(seg(t, [2.02, 2.32]))),
    cap: intro * (1 - easeInOutCubic(seg(t, [1.36, 1.7]))),
    surplus: easeInOutCubic(seg(t, [3.12, 3.32])) * (1 - easeInOutCubic(seg(t, [3.72, 4.0]))),
  };
}

/** The re-plated portion on the recipient's plate. */
export function recipientMound(t: number): MoundAmounts {
  return { served: 0, cap: 0, surplus: easeInOutCubic(seg(t, [3.86, 4.08])) };
}

function profileHeight(r: number, a: MoundAmounts) {
  const s = MOUNDS.served;
  const c = MOUNDS.cap;
  const p = MOUNDS.surplus;
  return (
    mound(r, s.radius, s.height, s.power) * a.served +
    mound(r, c.radius, c.height, c.power) * a.cap +
    mound(r, p.radius, p.height, p.power) * a.surplus
  );
}

export function Mound({ amounts, position = [0, 0, 0] }: { amounts: (t: number) => MoundAmounts; position?: [number, number, number] }) {
  const ref = useRef<Mesh>(null);
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    const count = (RINGS + 1) * SEGMENTS;
    g.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(count * 3), 3));
    const index: number[] = [];
    for (let i = 0; i < RINGS; i++) {
      for (let j = 0; j < SEGMENTS; j++) {
        const a = i * SEGMENTS + j;
        const b = i * SEGMENTS + ((j + 1) % SEGMENTS);
        const c = (i + 1) * SEGMENTS + j;
        const d = (i + 1) * SEGMENTS + ((j + 1) % SEGMENTS);
        // Counter-clockwise seen from above, so the surface faces up (front-facing).
        index.push(a, b, c, b, d, c);
      }
    }
    g.setIndex(index);
    return g;
  }, []);
  const material = useMemo(() => new MeshStandardMaterial({ color: "#e6d8bb", roughness: 0.92, metalness: 0, envMapIntensity: 0.15 }), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  const last = useRef("");

  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const a = amounts(frame.t);
    const key = `${a.served.toFixed(4)}|${a.cap.toFixed(4)}|${a.surplus.toFixed(4)}`;
    if (key === last.current) return;
    last.current = key;
    const visible = a.served + a.cap + a.surplus > 0.002;
    mesh.visible = visible;
    if (!visible) return;

    const pos = mesh.geometry.attributes.position as BufferAttribute;
    const nor = mesh.geometry.attributes.normal as BufferAttribute;
    const p = pos.array as Float32Array;
    const n = nor.array as Float32Array;
    for (let i = 0; i <= RINGS; i++) {
      const r = (i / RINGS) * R_MAX;
      ys[i] = plateTopY(r) + Math.max(0, profileHeight(r, a) - INSET) + 0.001;
    }
    for (let i = 0; i <= RINGS; i++) {
      const r = (i / RINGS) * R_MAX;
      const slope = (ys[Math.min(RINGS, i + 1)] - ys[Math.max(0, i - 1)]) / ((i === 0 || i === RINGS ? 1 : 2) * (R_MAX / RINGS));
      const inv = 1 / Math.hypot(slope, 1);
      for (let j = 0; j < SEGMENTS; j++) {
        const phi = (j / SEGMENTS) * Math.PI * 2;
        const cos = Math.cos(phi);
        const sin = Math.sin(phi);
        const k = (i * SEGMENTS + j) * 3;
        p[k] = cos * r;
        p[k + 1] = ys[i];
        p[k + 2] = sin * r;
        n[k] = -slope * cos * inv;
        n[k + 1] = inv;
        n[k + 2] = -slope * sin * inv;
      }
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  });

  // No receiveShadow: under the grains it would read as dark holes; real rice scatters light.
  return <mesh ref={ref} geometry={geometry} material={material} position={position} castShadow />;
}
