"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferGeometry, Color, Float32BufferAttribute, type Mesh, MeshBasicMaterial, ShaderMaterial } from "three";
import { frame } from "./frame-state";
import { plateTopY, RING_RADIUS, TICK_RADIUS } from "./plate-geometry";

/**
 * The logo's ring, printed on the rim: open while food can still escape,
 * closed once both sides have confirmed. `arc` is the visible fraction of the
 * circle (290/360 = the logo's open ring), starting just after the gap.
 */
const GAP_HALF = (35 * Math.PI) / 180;
const SEGMENTS = 288;

function ringGeometry(gapAngle: number) {
  const pos: number[] = [];
  const along: number[] = [];
  const idx: number[] = [];
  const start = gapAngle + GAP_HALF;
  for (let k = 0; k <= SEGMENTS; k++) {
    const a = start + (k / SEGMENTS) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    for (const r of [RING_RADIUS.inner, RING_RADIUS.outer]) {
      pos.push(cos * r, plateTopY(r) + 0.0025, sin * r);
      along.push(k / SEGMENTS);
    }
    if (k < SEGMENTS) {
      const o = k * 2;
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("aAlong", new Float32BufferAttribute(along, 1));
  g.setIndex(idx);
  return g;
}

function tickGeometry() {
  const pos: number[] = [];
  const idx: number[] = [];
  const COUNT = 120;
  for (let k = 0; k < COUNT; k++) {
    const a = (k / COUNT) * Math.PI * 2;
    const major = k % 10 === 0;
    const r0 = TICK_RADIUS.inner;
    const r1 = major ? TICK_RADIUS.major : TICK_RADIUS.minor;
    const w = major ? 0.0042 : 0.0026;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    // Perpendicular half-width in the rim plane.
    const ox = -sin * w;
    const oz = cos * w;
    const o = pos.length / 3;
    for (const [r, side] of [
      [r0, -1],
      [r0, 1],
      [r1, -1],
      [r1, 1],
    ] as const) {
      pos.push(cos * r + ox * side, plateTopY(r) + 0.002, sin * r + oz * side);
    }
    // Counter-clockwise seen from above (front-facing).
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

let ticksCache: BufferGeometry | null = null;

export function RimRing({
  gapAngle,
  position = [0, 0, 0],
  arc,
  glow,
}: {
  gapAngle: number;
  position?: [number, number, number];
  /** Visible fraction of the ring for the current frame. */
  arc: (t: number) => number;
  /** Brightness 0 … 1 for the current frame. */
  glow: (t: number) => number;
}) {
  const ring = useMemo(() => ringGeometry(gapAngle), [gapAngle]);
  const ticks = useMemo(() => (ticksCache ??= tickGeometry()), []);
  const ringMaterial = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        uniforms: {
          uArc: { value: 0 },
          uGlow: { value: 1 },
          uColor: { value: new Color("#c7e89b") },
        },
        vertexShader: /* glsl */ `
          attribute float aAlong;
          varying float vAlong;
          void main() {
            vAlong = aAlong;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uArc;
          uniform float uGlow;
          uniform vec3 uColor;
          varying float vAlong;
          void main() {
            if (vAlong > uArc || uGlow <= 0.001) discard;
            float head = smoothstep(uArc - 0.05, uArc, vAlong) * step(uArc, 0.999);
            vec3 c = uColor * (0.55 + 0.9 * uGlow + head * 0.8);
            gl_FragColor = vec4(c, clamp(uGlow * 1.4, 0.0, 1.0));
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  const tickMaterial = useMemo(
    () =>
      new MeshBasicMaterial({
        color: "#2c5c44",
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    [],
  );
  useEffect(
    () => () => {
      ring.dispose();
      ringMaterial.dispose();
      tickMaterial.dispose();
    },
    [ring, ringMaterial, tickMaterial],
  );

  const ringMesh = useRef<Mesh>(null);
  useFrame(() => {
    const material = ringMesh.current?.material as ShaderMaterial | undefined;
    if (!material) return;
    material.uniforms.uArc.value = arc(frame.t);
    material.uniforms.uGlow.value = glow(frame.t);
  });

  return (
    <group position={position}>
      <mesh ref={ringMesh} geometry={ring} material={ringMaterial} renderOrder={2} />
      <mesh geometry={ticks} material={tickMaterial} renderOrder={1} />
    </group>
  );
}
