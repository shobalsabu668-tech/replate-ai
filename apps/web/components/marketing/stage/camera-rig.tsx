"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { type PerspectiveCamera, Vector3 } from "three";
import { frame } from "./frame-state";
import type { StageLayout } from "./layout";
import { stageStore } from "./stage-store";
import { clamp01, damp, lerp, smoothstep } from "./timeline";

/**
 * Staged set-ups, like a food photographer's slider: the camera travels
 * between them as the story advances and never jumps. `dx`/`dy` shift the
 * subject within the frame (view offset) so it sits beside the text instead
 * of under it: right of centre on wide screens, above centre on tall ones.
 */
interface Shot {
  t: number;
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
  dx: number;
  dy: number;
}

function shots(layout: StageLayout): Shot[] {
  const { x: px, z: pz } = layout.recipientPlate;
  if (layout.portrait) {
    return [
      // Hero and finale: subject in the top third, text below. Story chapters: subject centred,
      // because the text arrives on solid reading sheets.
      { t: 0, pos: [4.41, 3.15, 5.68], target: [0, 0.15, 0], fov: 42, dx: 0, dy: 0.26 },
      { t: 0.75, pos: [3.96, 2.85, 5.1], target: [0.05, 0.12, 0], fov: 42, dx: 0, dy: 0.22 },
      { t: 1.3, pos: [3.98, 1.86, 4.61], target: [0.55, -0.1, 0.1], fov: 42, dx: 0, dy: 0.1 },
      { t: 1.95, pos: [4.03, 1.35, 4.82], target: [0.85, -0.75, 0.2], fov: 42, dx: 0, dy: 0.06 },
      { t: 2.42, pos: [0, 2.0, 6.6], target: [0, 1.92, 0], fov: 42, dx: 0, dy: 0.08 },
      { t: 2.96, pos: [0, 1.98, 6.3], target: [0, 1.9, 0], fov: 42, dx: 0, dy: 0.08 },
      { t: 3.32, pos: [0.3, 10.5, 5.2], target: [0, 0, -1.3], fov: 46, dx: 0, dy: 0.02 },
      { t: 3.72, pos: [1.2, 8.0, 4.0], target: [0.6, 0, -1.6], fov: 46, dx: 0, dy: 0.02 },
      { t: 4.26, pos: [px + 2.0, 3.6, pz + 4.9], target: [px, 0.1, pz], fov: 42, dx: 0, dy: 0.08 },
      { t: 5, pos: [px + 1.8, 4.0, pz + 4.6], target: [px, 0.08, pz], fov: 42, dx: 0, dy: 0.08 },
      { t: 6, pos: [px, 8.3, pz + 0.95], target: [px, 0, pz], fov: 42, dx: 0, dy: 0.27 },
    ];
  }
  return [
    { t: 0, pos: [3.04, 2.17, 3.84], target: [0.04, 0.13, -0.02], fov: 30, dx: 0.19, dy: -0.03 },
    { t: 0.75, pos: [2.66, 1.86, 3.35], target: [0.14, 0.1, 0], fov: 30, dx: 0.19, dy: -0.02 },
    { t: 1.3, pos: [3.29, 1.47, 3.71], target: [0.55, -0.1, 0.1], fov: 30, dx: 0.2, dy: 0 },
    { t: 1.95, pos: [3.4, 1.0, 3.9], target: [0.85, -0.7, 0.2], fov: 30, dx: 0.2, dy: 0 },
    { t: 2.42, pos: [0, 2.13, 6.3], target: [0, 2.06, 0], fov: 30, dx: 0.18, dy: 0 },
    { t: 2.96, pos: [0, 2.09, 6.0], target: [0, 2.04, 0], fov: 30, dx: 0.18, dy: 0 },
    // Rescue: the whole map stays right of the text column on every landscape shape, labels
    // included (checked offline from 1024x768 to 3440x1440). A slow crane while the scores
    // arrive, then a hold for as long as the Match explainer is on screen, so no plate slides
    // under the panel while someone is using it.
    { t: 3.32, pos: [0.61, 8.7, 8.95], target: [0.1, 0, -0.7], fov: 34, dx: 0.21, dy: 0 },
    { t: 3.72, pos: [0.52, 9.58, 7.32], target: [0.1, 0, -0.7], fov: 34, dx: 0.21, dy: 0 },
    { t: 3.96, pos: [0.52, 9.58, 7.32], target: [0.1, 0, -0.7], fov: 34, dx: 0.21, dy: 0 },
    { t: 4.26, pos: [px + 2.55, 2.3, pz + 3.6], target: [px, 0.12, pz], fov: 30, dx: 0.2, dy: -0.01 },
    { t: 5, pos: [px + 2.2, 2.75, pz + 3.15], target: [px, 0.1, pz], fov: 30, dx: 0.2, dy: -0.01 },
    { t: 6, pos: [px, 6.2, pz + 0.8], target: [px, 0, pz], fov: 30, dx: 0.19, dy: 0 },
  ];
}

const pos = new Vector3();
const target = new Vector3();
const forward = new Vector3();
const right = new Vector3();
const up = new Vector3();
const WORLD_UP = new Vector3(0, 1, 0);

export function CameraRig({ layout }: { layout: StageLayout }) {
  const list = useMemo(() => shots(layout), [layout]);
  const parallax = useRef({ x: 0, y: 0 });

  useFrame((state, delta) => {
    const camera = state.camera as PerspectiveCamera;
    const t = frame.t;
    let i = 0;
    while (i < list.length - 2 && t > list[i + 1].t) i++;
    const a = list[i];
    const b = list[i + 1];
    const k = smoothstep(clamp01((t - a.t) / (b.t - a.t)));
    pos.set(lerp(a.pos[0], b.pos[0], k), lerp(a.pos[1], b.pos[1], k), lerp(a.pos[2], b.pos[2], k));
    target.set(lerp(a.target[0], b.target[0], k), lerp(a.target[1], b.target[1], k), lerp(a.target[2], b.target[2], k));

    // Shots are composed for a 16:10 screen. Narrower landscape screens (laptops, tablets on
    // their side) give the text column more of the width, so pull back and slide right.
    const { width, height } = state.size;
    const aspect = width / Math.max(1, height);
    const narrow = layout.portrait ? 0 : Math.max(0, 1.6 - aspect);
    if (narrow > 0) pos.sub(target).multiplyScalar(1 + narrow * 1.5).add(target);

    // Damped pointer parallax in camera space (off for reduced motion; pointer stays 0 on touch).
    const { pointerX, pointerY } = stageStore.get();
    const dt = Math.min(delta, 0.1);
    const p = parallax.current;
    p.x = frame.reducedMotion ? 0 : damp(p.x, pointerX, 2.2, dt);
    p.y = frame.reducedMotion ? 0 : damp(p.y, pointerY, 2.2, dt);
    forward.subVectors(target, pos).normalize();
    right.crossVectors(forward, WORLD_UP).normalize();
    up.crossVectors(right, forward);
    const reach = pos.distanceTo(target) * 0.03;
    pos.addScaledVector(right, p.x * reach).addScaledVector(up, -p.y * reach * 0.6);

    camera.position.copy(pos);
    camera.lookAt(target);
    const fov = lerp(a.fov, b.fov, k);
    const dx = lerp(a.dx, b.dx, k) + narrow * 0.13;
    const dy = lerp(a.dy, b.dy, k);
    camera.fov = fov;
    camera.setViewOffset(width, height, -dx * width, dy * height, width, height);
    camera.updateProjectionMatrix();

    if (Math.abs(p.x - pointerX) > 0.002 || Math.abs(p.y - pointerY) > 0.002) state.invalidate();
  });

  return null;
}
