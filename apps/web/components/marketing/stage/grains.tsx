"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  CapsuleGeometry,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  type InstancedMesh,
  MeshStandardMaterial,
  Vector3,
  Vector4,
} from "three";
import { AVOIDABLE, type Formations, GRAIN, SERVED, SURPLUS } from "./formations";
import { frame } from "./frame-state";
import { band, BEAT, clamp01, easeInOutCubic, easeInQuad, easeOutCubic, seg, stagger } from "./timeline";

/** Extra decorative grains that slip through the rim gap in the hero. */
const DRIPS = 7;

const SAFFRON = new Color("#e3a23b");
const GHOST = new Color("#a8bdb0");
const PORCELAIN = new Color("#f3efe6");

function createGrainMaterial(uniforms: { uTint: { value: Vector4[] }; uGlow: { value: Vector3[] } }) {
  const material = new MeshStandardMaterial({ roughness: 0.8, metalness: 0, envMapIntensity: 0.18 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTint = uniforms.uTint;
    shader.uniforms.uGlow = uniforms.uGlow;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aGroup;\nvarying float vGroup;\nvarying float vWorldY;")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vGroup = aGroup;
        #ifdef USE_INSTANCING
          vWorldY = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;
        #else
          vWorldY = (modelMatrix * vec4(transformed, 1.0)).y;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec4 uTint[3];\nuniform vec3 uGlow[3];\nvarying float vGroup;\nvarying float vWorldY;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        int grainRole = int(vGroup + 0.5);
        vec4 roleTint = grainRole == 0 ? uTint[0] : (grainRole == 1 ? uTint[1] : uTint[2]);
        diffuseColor.rgb = mix(diffuseColor.rgb, roleTint.rgb, roleTint.a);
        float fallDim = 1.0 - smoothstep(-1.25, 0.05, vWorldY);
        diffuseColor.rgb *= 1.0 - 0.88 * fallDim;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        vec3 roleGlow = grainRole == 0 ? uGlow[0] : (grainRole == 1 ? uGlow[1] : uGlow[2]);
        totalEmissiveRadiance += roleGlow * (1.0 - fallDim);`,
      );
  };
  material.customProgramCacheKey = () => "replate-grain-v1";
  return material;
}

export function Grains({ formations: f }: { formations: Formations }) {
  const meshRef = useRef<InstancedMesh>(null);
  const total = f.count + DRIPS;

  const geometry = useMemo(() => {
    const g = new CapsuleGeometry(GRAIN.radius * f.scale, GRAIN.length * f.scale, 3, 8);
    // Taper the ends and flatten slightly: a rice grain, not a capsule.
    const half = (GRAIN.length / 2 + GRAIN.radius) * f.scale;
    const p = g.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const k = Math.abs(p.getY(v)) / half;
      const taper = 1 - 0.34 * k * k;
      p.setX(v, p.getX(v) * taper);
      p.setZ(v, p.getZ(v) * taper * 0.8);
    }
    g.computeVertexNormals();
    const roles = new Float32Array(total);
    roles.set(f.group);
    roles.fill(AVOIDABLE, f.count);
    g.setAttribute("aGroup", new InstancedBufferAttribute(roles, 1));
    return g;
  }, [f, total]);

  const colors = useMemo(() => {
    const c = new Float32Array(total * 3);
    c.set(f.color);
    for (let j = 0; j < DRIPS; j++) c.set(f.color.subarray(j * 3, j * 3 + 3), (f.count + j) * 3);
    return c;
  }, [f, total]);

  /** Drip grains copy the paths of the avoidable grains nearest the gap. */
  const drips = useMemo(() => {
    const ids: number[] = [];
    for (let i = 0; i < f.count; i++) if (f.group[i] === AVOIDABLE) ids.push(i);
    ids.sort((a, b) => f.spillDelay[a] - f.spillDelay[b]);
    return ids.slice(0, DRIPS).map((id, j) => ({ id, period: 3.8 + j * 0.83, offset: j * 1.37 }));
  }, [f]);

  const uniforms = useMemo(
    () => ({
      uTint: { value: [new Vector4(), new Vector4(), new Vector4()] },
      uGlow: { value: [new Vector3(), new Vector3(), new Vector3()] },
    }),
    [],
  );
  const material = useMemo(() => createGrainMaterial(uniforms), [uniforms]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  const last = useRef({ t: -1, intro: -1 });

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = frame.t;

    // Role tints and glows (uniform-only, cheap).
    const highlight = seg(t, BEAT.highlight) * (1 - seg(t, [1.75, 2.05]));
    const chartLook = band(t, 2.15, 2.45, 3.0, 3.2);
    const listingGlow = band(t, 3.0, 3.3, 4.3, 4.7);
    const [tA, tB, tC] = uniforms.uTint.value;
    const [gA, gB, gC] = uniforms.uGlow.value;
    // Chart bands read like the app's chart: served (porcelain), surplus buffer (saffron), avoidable (ghost).
    tA.set(PORCELAIN.r, PORCELAIN.g, PORCELAIN.b, 0.55 * chartLook);
    tB.set(SAFFRON.r, SAFFRON.g, SAFFRON.b, Math.min(1, 0.82 * chartLook + 0.3 * listingGlow));
    const avoid = highlight > chartLook ? SAFFRON : GHOST;
    tC.set(avoid.r, avoid.g, avoid.b, Math.max(0.6 * highlight, 0.9 * chartLook));
    gA.set(0, 0, 0);
    gB.set(SAFFRON.r, SAFFRON.g, SAFFRON.b).multiplyScalar(0.1 * chartLook + 0.18 * listingGlow);
    gC.set(SAFFRON.r, SAFFRON.g, SAFFRON.b).multiplyScalar(1.25 * highlight).addScalar(0.06 * chartLook);

    const introActive = frame.intro < 1;
    const dripsActive = t < 0.62 && !frame.reducedMotion && !introActive;
    const moved = Math.abs(t - last.current.t) > 1e-5 || frame.intro !== last.current.intro;
    if (!moved && !dripsActive) return;

    const m = mesh.instanceMatrix.array as Float32Array;
    if (moved) {
      last.current.t = t;
      last.current.intro = frame.intro;
      for (let i = 0; i < f.count; i++) writeGrain(f, i, t, m, i);
    }
    if (dripsActive || moved) writeDrips(f, drips, t, m);
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={(mesh) => {
        meshRef.current = mesh;
        mesh?.instanceMatrix.setUsage(DynamicDrawUsage);
      }}
      args={[geometry, material, total]}
      castShadow
      receiveShadow
      frustumCulled={false}
    >
      <instancedBufferAttribute attach="instanceColor" args={[colors, 3]} />
    </instancedMesh>
  );
}

/* ---------------------------------------------------------------------------
 * Hot path. No allocations: scratch values live in module scope.
 * ------------------------------------------------------------------------- */

let px = 0;
let py = 0;
let pz = 0;
let qx = 0;
let qy = 0;
let qz = 0;
let qw = 1;
let sc = 1;

function setP(a: Float32Array, i: number) {
  px = a[i * 3];
  py = a[i * 3 + 1];
  pz = a[i * 3 + 2];
}
function setQ(a: Float32Array, i: number) {
  qx = a[i * 4];
  qy = a[i * 4 + 1];
  qz = a[i * 4 + 2];
  qw = a[i * 4 + 3];
}
/** Quadratic Bézier a → c (control b), all from arrays at index i. */
function bezier(a: Float32Array, b: Float32Array, c: Float32Array, i: number, k: number) {
  const u = 1 - k;
  const w0 = u * u;
  const w1 = 2 * u * k;
  const w2 = k * k;
  px = w0 * a[i * 3] + w1 * b[i * 3] + w2 * c[i * 3];
  py = w0 * a[i * 3 + 1] + w1 * b[i * 3 + 1] + w2 * c[i * 3 + 1];
  pz = w0 * a[i * 3 + 2] + w1 * b[i * 3 + 2] + w2 * c[i * 3 + 2];
}
/** Normalised quaternion lerp between arrays (shortest arc). */
function nlerpQ(a: Float32Array, b: Float32Array, i: number, k: number) {
  const ax = a[i * 4];
  const ay = a[i * 4 + 1];
  const az = a[i * 4 + 2];
  const aw = a[i * 4 + 3];
  let bx = b[i * 4];
  let by = b[i * 4 + 1];
  let bz = b[i * 4 + 2];
  let bw = b[i * 4 + 3];
  if (ax * bx + ay * by + az * bz + aw * bw < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  qx = ax + (bx - ax) * k;
  qy = ay + (by - ay) * k;
  qz = az + (bz - az) * k;
  qw = aw + (bw - aw) * k;
  const len = Math.hypot(qx, qy, qz, qw) || 1;
  qx /= len;
  qy /= len;
  qz /= len;
  qw /= len;
}
/** Tumble around the grain's own random axis while it travels. */
function tumble(f: Formations, i: number, angle: number) {
  if (angle === 0) return;
  const s = Math.sin(angle / 2);
  const bx = f.tumble[i * 3] * s;
  const by = f.tumble[i * 3 + 1] * s;
  const bz = f.tumble[i * 3 + 2] * s;
  const bw = Math.cos(angle / 2);
  const x = qw * bx + qx * bw + qy * bz - qz * by;
  const y = qw * by - qx * bz + qy * bw + qz * bx;
  const z = qw * bz + qx * by - qy * bx + qz * bw;
  const w = qw * bw - qx * bx - qy * by - qz * bz;
  qx = x;
  qy = y;
  qz = z;
  qw = w;
}
function compose(m: Float32Array, slot: number) {
  const o = slot * 16;
  if (sc <= 0.0001) {
    m.fill(0, o, o + 16);
    return;
  }
  const x2 = qx + qx;
  const y2 = qy + qy;
  const z2 = qz + qz;
  const xx = qx * x2;
  const xy = qx * y2;
  const xz = qx * z2;
  const yy = qy * y2;
  const yz = qy * z2;
  const zz = qz * z2;
  const wx = qw * x2;
  const wy = qw * y2;
  const wz = qw * z2;
  m[o] = (1 - (yy + zz)) * sc;
  m[o + 1] = (xy + wz) * sc;
  m[o + 2] = (xz - wy) * sc;
  m[o + 3] = 0;
  m[o + 4] = (xy - wz) * sc;
  m[o + 5] = (1 - (xx + zz)) * sc;
  m[o + 6] = (yz + wx) * sc;
  m[o + 7] = 0;
  m[o + 8] = (xz + wy) * sc;
  m[o + 9] = (yz - wx) * sc;
  m[o + 10] = (1 - (xx + yy)) * sc;
  m[o + 11] = 0;
  m[o + 12] = px;
  m[o + 13] = py;
  m[o + 14] = pz;
  m[o + 15] = 1;
}

/** Slide over the rim through the gap, then fall with gravity-like acceleration. */
function spillPath(f: Formations, i: number, k: number) {
  const SLIDE = 0.42;
  if (k < SLIDE) {
    const e = easeInOutCubic(k / SLIDE);
    const hx = f.heap[i * 3];
    const hy = f.heap[i * 3 + 1];
    const hz = f.heap[i * 3 + 2];
    const wx = f.spillWay[i * 3];
    const wy = f.spillWay[i * 3 + 1];
    const wz = f.spillWay[i * 3 + 2];
    const cx = (hx + wx) / 2;
    const cy = Math.max(hy, wy) + 0.12;
    const cz = (hz + wz) / 2;
    const u = 1 - e;
    px = u * u * hx + 2 * u * e * cx + e * e * wx;
    py = u * u * hy + 2 * u * e * cy + e * e * wy;
    pz = u * u * hz + 2 * u * e * cz + e * e * wz;
    setQ(f.heapQ, i);
    tumble(f, i, e * 0.6);
  } else {
    const kk = (k - SLIDE) / (1 - SLIDE);
    const g = easeInQuad(kk);
    px = f.spillWay[i * 3] + (f.spill[i * 3] - f.spillWay[i * 3]) * kk;
    py = f.spillWay[i * 3 + 1] + (f.spill[i * 3 + 1] - f.spillWay[i * 3 + 1]) * g;
    pz = f.spillWay[i * 3 + 2] + (f.spill[i * 3 + 2] - f.spillWay[i * 3 + 2]) * kk;
    nlerpQ(f.heapQ, f.spillQ, i, kk);
    tumble(f, i, 0.6 + kk * 3.2);
  }
}

function writeGrain(f: Formations, i: number, t: number, m: Float32Array, slot: number) {
  const role = f.group[i];
  sc = 1;
  if (t < BEAT.spill[0]) {
    setP(f.heap, i);
    setQ(f.heapQ, i);
    if (frame.intro < 1) {
      const k = stagger(frame.intro, f.introDelay[i], 0.42);
      if (k <= 0) sc = 0;
      py += (1 - easeOutCubic(k)) * f.introLift[i];
      tumble(f, i, (1 - k) * 2.4);
    }
    // "Once when too much is made": the excess layer lifts off the heap for a moment,
    // then settles back just before it spills.
    if (role === AVOIDABLE) py += 0.055 * band(t, 1.04, 1.17, 1.26, 1.345) * (0.6 + 0.4 * f.introDelay[i]);
  } else if (t < BEAT.rise[0]) {
    if (role === SERVED) {
      setP(f.heap, i);
      setQ(f.heapQ, i);
    } else {
      spillPath(f, i, stagger(seg(t, BEAT.spill), f.spillDelay[i], 0.45));
    }
  } else if (t < BEAT.settle[0]) {
    const k = easeInOutCubic(stagger(seg(t, BEAT.rise), f.riseDelay[i], 0.5));
    const from = role === SERVED ? f.heap : f.spill;
    const fromQ = role === SERVED ? f.heapQ : f.spillQ;
    bezier(from, f.riseCtrl, f.chart, i, k);
    nlerpQ(fromQ, f.chartQ, i, k);
    tumble(f, i, Math.sin(Math.PI * k) * 2.2);
    if (role === AVOIDABLE) {
      const d = easeInOutCubic(stagger(seg(t, BEAT.trim), f.trimDelay[i], 0.5));
      py += 0.24 * d;
      sc = 1 - d;
    }
  } else if (t < BEAT.stream[0]) {
    const u = seg(t, BEAT.settle);
    if (role === AVOIDABLE) {
      sc = 0;
    } else if (role === SERVED) {
      const k = easeInOutCubic(stagger(u, f.settleDelay[i], 0.5));
      setP(f.chart, i);
      setQ(f.chartQ, i);
      py -= 0.1 * k;
      sc = 1 - k;
    } else {
      const k = easeInOutCubic(stagger(u, f.settleDelay[i], 0.55));
      bezier(f.chart, f.settleCtrl, f.surplus, i, k);
      nlerpQ(f.chartQ, f.surplusQ, i, k);
      tumble(f, i, Math.sin(Math.PI * k) * 1.6);
    }
  } else if (role !== SURPLUS) {
    sc = 0;
  } else {
    const k = easeInOutCubic(stagger(seg(t, BEAT.stream), f.streamDelay[i], 0.36));
    bezier(f.surplus, f.streamCtrl, f.received, i, k);
    setQ(f.surplusQ, i);
    tumble(f, i, Math.sin(Math.PI * k) * 2.6);
  }
  compose(m, slot);
}

function writeDrips(f: Formations, drips: { id: number; period: number; offset: number }[], t: number, m: Float32Array) {
  const fade = 1 - clamp01((t - 0.42) / 0.2);
  for (let j = 0; j < drips.length; j++) {
    const { id, period, offset } = drips[j];
    const slot = f.count + j;
    const phase = ((frame.time + offset) % period) / period;
    const active = phase < 0.5 && fade > 0 && !frame.reducedMotion && frame.intro >= 1;
    if (!active) {
      sc = 0;
      compose(m, slot);
      continue;
    }
    spillPath(f, id, phase / 0.5);
    sc = fade;
    compose(m, slot);
  }
}
