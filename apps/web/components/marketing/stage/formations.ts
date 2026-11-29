import { Color, Quaternion, Vector3 } from "three";
import type { StageLayout } from "./layout";
import { plateTopY } from "./plate-geometry";

/**
 * Every grain's place in every chapter, computed once ("bake what you can").
 * The render loop only interpolates between these arrays.
 *
 * Grain roles follow the product's own vocabulary:
 *   SERVED   = forecast demand (eaten)
 *   SURPLUS  = recommended preparation − demand (the safety buffer that may remain and be redistributed)
 *   AVOIDABLE = usual preparation − recommended preparation (made only out of habit)
 */
export const SERVED = 0;
export const SURPLUS = 1;
export const AVOIDABLE = 2;

/** Illustrative 14-day item history (portions). Not platform data, and labelled as such on the page. */
export const ILLUSTRATIVE_DAYS = {
  demand: [78, 84, 81, 88, 72, 46, 40, 80, 86, 83, 90, 70, 44, 42],
  recommended: [91, 98, 94, 102, 84, 55, 48, 93, 100, 96, 104, 82, 53, 51],
  usual: [104, 104, 104, 106, 104, 100, 98, 104, 104, 104, 106, 104, 100, 98],
} as const;

/** Base capsule: radius and straight length (world units, plate rim radius = 1). Slender, like long-grain rice. */
export const GRAIN = { radius: 0.0115, length: 0.046 };

/**
 * Mound shapes (height above the plate at radius ρ). The heap is a complete
 * "served" mound with the excess cap on top; the listing is a smaller mound.
 * Exported so the rice body under the grains (mound.tsx) matches exactly.
 */
export const MOUNDS = {
  served: { radius: 0.6, height: 0.2, power: 0.7 },
  cap: { radius: 0.5, height: 0.21, power: 0.9 },
  surplus: { radius: 0.42, height: 0.17, power: 0.8 },
} as const;

/** Chart height per portion, the same on every tier (the tallest day, 106 portions, is ≈ 0.95). */
const UNITS_PER_PORTION = 0.95 / 106;

export interface ChartColumn {
  x: number;
  z: number;
  baseY: number;
  /** Tops of the served, surplus (= recommended) and avoidable (= usual preparation) bands. */
  servedTop: number;
  recommendedTop: number;
  usualTop: number;
  row: number;
}

export interface Formations {
  count: number;
  scale: number;
  group: Float32Array;
  color: Float32Array;
  heap: Float32Array;
  heapQ: Float32Array;
  introDelay: Float32Array;
  introLift: Float32Array;
  spillWay: Float32Array;
  spill: Float32Array;
  spillQ: Float32Array;
  spillDelay: Float32Array;
  chart: Float32Array;
  chartQ: Float32Array;
  riseCtrl: Float32Array;
  riseDelay: Float32Array;
  trimDelay: Float32Array;
  settleCtrl: Float32Array;
  settleDelay: Float32Array;
  surplus: Float32Array;
  surplusQ: Float32Array;
  received: Float32Array;
  streamCtrl: Float32Array;
  streamDelay: Float32Array;
  tumble: Float32Array;
  columns: ChartColumn[];
  /** Top of the surplus heap (local to a plate), for the leaf garnish. */
  surplusPeak: number;
  heapPeak: number;
}

/** Deterministic PRNG (mulberry32): the same food every visit, and pure renders. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Biryani: mostly white rice, streaked with saffron. */
const PALETTE: [string, number][] = [
  ["#f6efe0", 0.46], // cooked rice
  ["#efe4cb", 0.2], // ivory
  ["#f2d27c", 0.16], // pale saffron
  ["#e9b04a", 0.12], // saffron
  ["#d98d3a", 0.06], // deep saffron
];

const UP = new Vector3(0, 1, 0);
const tmpA = new Vector3();
const tmpB = new Vector3();
const tmpQ = new Quaternion();

function writeQ(out: Float32Array, i: number, q: Quaternion) {
  out[i * 4] = q.x;
  out[i * 4 + 1] = q.y;
  out[i * 4 + 2] = q.z;
  out[i * 4 + 3] = q.w;
}
function write3(out: Float32Array, i: number, x: number, y: number, z: number) {
  out[i * 3] = x;
  out[i * 3 + 1] = y;
  out[i * 3 + 2] = z;
}

/** Orient a grain's long axis along `dir`. */
function alongQ(dir: Vector3, random: () => number) {
  tmpQ.setFromUnitVectors(UP, dir.normalize());
  // Capsules are symmetric about their axis, but a tiny roll keeps lighting varied.
  const roll = new Quaternion().setFromAxisAngle(dir, random() * Math.PI);
  return tmpQ.premultiply(roll);
}

/** A grain lying on a surface with normal n, pointing in a random tangent direction. */
function lyingQ(n: Vector3, random: () => number, tilt = 0.35) {
  tmpA.set(random() - 0.5, random() - 0.5, random() - 0.5);
  tmpA.addScaledVector(n, -tmpA.dot(n));
  if (tmpA.lengthSq() < 1e-6) tmpA.set(1, 0, 0);
  tmpA.normalize().addScaledVector(n, (random() - 0.5) * tilt);
  return alongQ(tmpA, random);
}

function randomQ(random: () => number, maxPitch = 0.65) {
  const yaw = random() * Math.PI * 2;
  const pitch = (random() * 2 - 1) * maxPitch;
  tmpB.set(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
  return alongQ(tmpB, random);
}

/** Rounded mound: height above the plate at radius ρ. */
export const mound = (rho: number, radius: number, height: number, power: number) =>
  rho >= radius ? 0 : height * (1 - (rho / radius) ** 2) ** power;

function moundNormal(rho: number, phi: number, radius: number, height: number, power: number, out: Vector3) {
  const e = 0.01;
  const slope = (mound(rho + e, radius, height, power) - mound(Math.max(0, rho - e), radius, height, power)) / (2 * e);
  const s = Math.max(-2.5, Math.min(2.5, slope));
  return out.set(-s * Math.cos(phi), 1, -s * Math.sin(phi)).normalize();
}

export function buildFormations(layout: StageLayout, grainsPerPortion: number, scale: number): Formations {
  const random = rng(20261125);
  const days = ILLUSTRATIVE_DAYS;
  const perDay = days.demand.map((d, i) => ({
    served: Math.round(d * grainsPerPortion),
    surplus: Math.round((days.recommended[i] - d) * grainsPerPortion),
    avoidable: Math.round((days.usual[i] - days.recommended[i]) * grainsPerPortion),
  }));
  const counts = perDay.reduce(
    (acc, d) => ({ served: acc.served + d.served, surplus: acc.surplus + d.surplus, avoidable: acc.avoidable + d.avoidable }),
    { served: 0, surplus: 0, avoidable: 0 },
  );
  const count = counts.served + counts.surplus + counts.avoidable;
  const r = GRAIN.radius * scale;

  const f: Formations = {
    count,
    scale,
    group: new Float32Array(count),
    color: new Float32Array(count * 3),
    heap: new Float32Array(count * 3),
    heapQ: new Float32Array(count * 4),
    introDelay: new Float32Array(count),
    introLift: new Float32Array(count),
    spillWay: new Float32Array(count * 3),
    spill: new Float32Array(count * 3),
    spillQ: new Float32Array(count * 4),
    spillDelay: new Float32Array(count),
    chart: new Float32Array(count * 3),
    chartQ: new Float32Array(count * 4),
    riseCtrl: new Float32Array(count * 3),
    riseDelay: new Float32Array(count),
    trimDelay: new Float32Array(count),
    settleCtrl: new Float32Array(count * 3),
    settleDelay: new Float32Array(count),
    surplus: new Float32Array(count * 3),
    surplusQ: new Float32Array(count * 4),
    received: new Float32Array(count * 3),
    streamCtrl: new Float32Array(count * 3),
    streamDelay: new Float32Array(count),
    tumble: new Float32Array(count * 3),
    columns: [],
    surplusPeak: 0,
    heapPeak: 0,
  };

  // Grain ids: [served…][surplus…][avoidable…]
  const servedIds = Array.from({ length: counts.served }, (_, i) => i);
  const surplusIds = Array.from({ length: counts.surplus }, (_, i) => counts.served + i);
  const avoidIds = Array.from({ length: counts.avoidable }, (_, i) => counts.served + counts.surplus + i);
  for (const i of surplusIds) f.group[i] = SURPLUS;
  for (const i of avoidIds) f.group[i] = AVOIDABLE;

  // Colours (linear, via Color's sRGB conversion) with slight brightness variation.
  const totalWeight = PALETTE.reduce((s, [, w]) => s + w, 0);
  const c = new Color();
  for (let i = 0; i < count; i++) {
    let pick = random() * totalWeight;
    let hex = PALETTE[0][0];
    for (const [h, w] of PALETTE) {
      if ((pick -= w) <= 0) {
        hex = h;
        break;
      }
    }
    c.set(hex).multiplyScalar(0.94 + random() * 0.12);
    write3(f.color, i, c.r, c.g, c.b);
    tmpA.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
    write3(f.tumble, i, tmpA.x, tmpA.y, tmpA.z);
  }

  // ---- Hero heap: a complete "served" mound, with the excess cap (surplus + avoidable) on top.
  const SERVED_MOUND = MOUNDS.served;
  const CAP = MOUNDS.cap;
  const n = new Vector3();
  type Shape = { radius: number; height: number; power: number };
  /** Grains cluster at the surface; the rice body (mound.tsx) fills the inside. */
  const placeOnMound = (ids: number[], base: (rho: number) => number, shape: Shape, depthMax: number, bias = 2) =>
    ids.map(() => {
      const rho = shape.radius * Math.sqrt(random()) * 0.98;
      const phi = random() * Math.PI * 2;
      const surface = base(rho) + mound(rho, shape.radius, shape.height, shape.power);
      const depth = random() ** bias * depthMax;
      return { rho, phi, y: surface + r * 0.6 - Math.min(depth, surface - base(rho)) };
    });
  const servedSlots = placeOnMound(servedIds, (rho) => plateTopY(rho), SERVED_MOUND, 0.05 * scale);
  servedIds.forEach((id, k) => {
    const s = servedSlots[k];
    write3(f.heap, id, Math.cos(s.phi) * s.rho, s.y, Math.sin(s.phi) * s.rho);
    moundNormal(s.rho, s.phi, SERVED_MOUND.radius, SERVED_MOUND.height, SERVED_MOUND.power, n);
    writeQ(f.heapQ, id, lyingQ(n, random));
  });
  const servedSurface = (rho: number) => plateTopY(rho) + mound(rho, SERVED_MOUND.radius, SERVED_MOUND.height, SERVED_MOUND.power);
  const capIds = [...surplusIds, ...avoidIds];
  const capSlots = placeOnMound(capIds, servedSurface, CAP, CAP.height, 2.6).map((s) => ({
    ...s,
    // Higher in the cap and nearer the gap = more "just in case" = avoidable.
    priority: s.y + 0.06 * Math.cos(s.phi - layout.gapAngle) + random() * 0.02,
  }));
  capSlots.sort((a, b) => b.priority - a.priority);
  // Highest slots → avoidable; the rest → surplus.
  const capOrder = [...avoidIds, ...surplusIds];
  capOrder.forEach((id, k) => {
    const s = capSlots[k];
    write3(f.heap, id, Math.cos(s.phi) * s.rho, s.y, Math.sin(s.phi) * s.rho);
    const combinedHeight = SERVED_MOUND.height + CAP.height;
    moundNormal(s.rho, s.phi, CAP.radius, combinedHeight, CAP.power, n);
    writeQ(f.heapQ, id, lyingQ(n, random));
  });
  for (let i = 0; i < count; i++) f.heapPeak = Math.max(f.heapPeak, f.heap[i * 3 + 1]);

  // Intro pour: bottom grains land first, like rice ladled onto a plate.
  for (let i = 0; i < count; i++) {
    const y = f.heap[i * 3 + 1] / Math.max(0.001, f.heapPeak);
    f.introDelay[i] = Math.min(1, y * 0.72 + random() * 0.28);
    f.introLift[i] = 0.9 + random() * 1.3;
  }

  // ---- Spill: over the rim through the gap, then down into the dark.
  const gapHalf = (35 * Math.PI) / 180;
  for (const id of capIds) {
    const hx = f.heap[id * 3];
    const hz = f.heap[id * 3 + 2];
    const phi = Math.atan2(hz, hx);
    // A narrow stream through the gap, not a spray.
    const wayPhi = layout.gapAngle + (random() - 0.5) * 2 * gapHalf * 0.55;
    write3(f.spillWay, id, Math.cos(wayPhi) * 1.04, 0.16 + random() * 0.04, Math.sin(wayPhi) * 1.04);
    const fallPhi = wayPhi + (random() - 0.5) * 0.2;
    const fallR = 1.08 + random() * 0.42;
    write3(f.spill, id, Math.cos(fallPhi) * fallR, -1.2 - random() * 2.0, Math.sin(fallPhi) * fallR);
    writeQ(f.spillQ, id, randomQ(random, 1.4));
    let dPhi = Math.abs(phi - layout.gapAngle) % (Math.PI * 2);
    if (dPhi > Math.PI) dPhi = Math.PI * 2 - dPhi;
    const height = (f.heap[id * 3 + 1] - 0.04) / Math.max(0.001, f.heapPeak - 0.04);
    f.spillDelay[id] = Math.min(1, 0.55 * (dPhi / Math.PI) + 0.3 * (1 - height) + random() * 0.15);
  }

  // ---- Forecast chart: one column of grains per day; served at the bottom, surplus buffer, avoidable on top.
  const { chart } = layout;
  let servedCursor = 0;
  let surplusCursor = 0;
  let avoidCursor = 0;
  perDay.forEach((d, day) => {
    const row = Math.floor(day / chart.perRow);
    const col = day % chart.perRow;
    const x = (col - (chart.perRow - 1) / 2) * chart.spacing;
    const z = 0;
    const baseY = chart.rowBaseY[row];
    const h = (grains: number) => (grains / grainsPerPortion) * UNITS_PER_PORTION * chart.heightScale;
    const servedTop = baseY + h(d.served);
    const recommendedTop = servedTop + h(d.surplus);
    const usualTop = recommendedTop + h(d.avoidable);
    f.columns.push({ x, z, baseY, servedTop, recommendedTop, usualTop, row });
    const fill = (ids: number[], from: number, to: number) => {
      ids.forEach((id, k) => {
        const y = from + ((k + random()) / ids.length) * (to - from);
        const rho = chart.columnRadius * 0.82 * Math.sqrt(random());
        const a = random() * Math.PI * 2;
        write3(f.chart, id, x + Math.cos(a) * rho, y, z + Math.sin(a) * rho);
        writeQ(f.chartQ, id, randomQ(random, 0.5));
        const along = (y - baseY) / Math.max(0.001, usualTop - baseY);
        f.riseDelay[id] = Math.min(1, 0.6 * (day / 13) + 0.28 * along + random() * 0.12);
        f.trimDelay[id] = Math.min(1, 0.55 * (1 - (y - recommendedTop) / Math.max(0.001, usualTop - recommendedTop)) + random() * 0.45);
        f.settleDelay[id] = Math.min(1, 0.7 * (day / 13) + random() * 0.3);
      });
    };
    fill(servedIds.slice(servedCursor, (servedCursor += d.served)), baseY, servedTop);
    fill(surplusIds.slice(surplusCursor, (surplusCursor += d.surplus)), servedTop, recommendedTop);
    fill(avoidIds.slice(avoidCursor, (avoidCursor += d.avoidable)), recommendedTop, usualTop);
  });

  // Rise control points: heap grains lift straight up; fallen grains come back up outside the rim.
  for (let i = 0; i < count; i++) {
    const fromFallen = f.group[i] !== SERVED;
    const sx = fromFallen ? f.spill[i * 3] : f.heap[i * 3];
    const sy = fromFallen ? f.spill[i * 3 + 1] : f.heap[i * 3 + 1];
    const sz = fromFallen ? f.spill[i * 3 + 2] : f.heap[i * 3 + 2];
    const ex = f.chart[i * 3];
    const ey = f.chart[i * 3 + 1];
    const ez = f.chart[i * 3 + 2];
    if (fromFallen) {
      const len = Math.hypot(sx, sz) || 1;
      write3(f.riseCtrl, i, (sx / len) * 1.9, 0.55 + random() * 0.3, (sz / len) * 1.9);
    } else {
      write3(f.riseCtrl, i, (sx + ex) / 2, Math.max(sy, ey) + 0.35 + random() * 0.2, (sz + ez) / 2 + 0.1);
    }
  }

  // ---- Surplus heap (the listing), on the business plate; and the same portion re-plated on the recipient plate.
  const SURPLUS_MOUND = MOUNDS.surplus;
  const sSlots = placeOnMound(surplusIds, (rho) => plateTopY(rho), SURPLUS_MOUND, 0.04 * scale);
  const { x: px, z: pz } = layout.recipientPlate;
  surplusIds.forEach((id, k) => {
    const s = sSlots[k];
    const lx = Math.cos(s.phi) * s.rho;
    const lz = Math.sin(s.phi) * s.rho;
    write3(f.surplus, id, lx, s.y, lz);
    write3(f.received, id, px + lx, s.y, pz + lz);
    moundNormal(s.rho, s.phi, SURPLUS_MOUND.radius, SURPLUS_MOUND.height, SURPLUS_MOUND.power, n);
    writeQ(f.surplusQ, id, lyingQ(n, random));
    f.surplusPeak = Math.max(f.surplusPeak, s.y);
    // Settle: from its chart band down onto the plate, arcing over the rim.
    const cx = f.chart[id * 3];
    const cy = f.chart[id * 3 + 1];
    const cz = f.chart[id * 3 + 2];
    write3(f.settleCtrl, id, (cx + lx) / 2, Math.max(cy, s.y) + 0.3, (cz + lz) / 2 + 0.25);
    // Stream: a shared arc between the plates, loosely bundled.
    const apexX = px / 2 + (random() - 0.5) * 0.18;
    const apexY = 1.25 + (random() - 0.5) * 0.16;
    const apexZ = pz / 2 + (random() - 0.5) * 0.18;
    write3(f.streamCtrl, id, 2 * apexX - (lx + px + lx) / 2, 2 * apexY - s.y, 2 * apexZ - (lz + pz + lz) / 2);
    f.streamDelay[id] = random();
  });

  return f;
}
