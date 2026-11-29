import { LatheGeometry, Vector2 } from "three";

/**
 * A restaurant plate in world units (rim radius 1): flat well, curved wall,
 * gently sloped rim, rolled lip and a foot ring. Built procedurally, with no
 * model download. The same height function places grains, rim ring and leaf on it.
 */
export const PLATE_RADIUS = 1;
/** Lime loop ring (the logo's ring) and the calibration ticks on the rim. */
export const RING_RADIUS = { inner: 0.822, outer: 0.852 };
export const TICK_RADIUS = { inner: 0.876, minor: 0.905, major: 0.93 };

const LIP_CENTER = { r: 0.983, y: 0.111 };
const LIP_RADIUS = 0.017;
const THICKNESS = 0.034;

const smooth = (x: number) => x * x * (3 - 2 * x);

/** Height of the plate's top (eating) surface at radius r. */
export function plateTopY(r: number): number {
  const x = Math.abs(r);
  if (x <= 0.5) return 0.04 + 0.006 * (x / 0.5) ** 2;
  if (x <= 0.72) return 0.046 + 0.056 * smooth((x - 0.5) / 0.22);
  if (x <= LIP_CENTER.r) return 0.102 + 0.026 * ((x - 0.72) / (LIP_CENTER.r - 0.72));
  return 0.128;
}

let cached: LatheGeometry | null = null;

/** Shared plate geometry (one instance for every plate in the scene). */
export function plateGeometry(): LatheGeometry {
  if (cached) return cached;
  const pts: Vector2[] = [];
  // Lathe normals face outward when the profile runs counter-clockwise in (r, y):
  // bottom centre → underside outward → foot ring → rim underside → lip (upward) → top surface inward.
  pts.push(new Vector2(0.0001, 0.02), new Vector2(0.3, 0.019), new Vector2(0.44, 0.017));
  pts.push(
    new Vector2(0.462, 0.012),
    new Vector2(0.47, 0.004),
    new Vector2(0.48, 0.0),
    new Vector2(0.515, 0.0),
    new Vector2(0.526, 0.005),
    new Vector2(0.54, 0.015),
  );
  for (let i = 0; i <= 24; i++) {
    const r = 0.56 + (i / 24) * (LIP_CENTER.r - 0.56);
    pts.push(new Vector2(r, plateTopY(r) - THICKNESS));
  }
  for (let i = 1; i < 18; i++) {
    const a = -Math.PI / 2 + (i / 18) * Math.PI;
    pts.push(new Vector2(LIP_CENTER.r + Math.cos(a) * LIP_RADIUS, LIP_CENTER.y + Math.sin(a) * LIP_RADIUS));
  }
  for (let i = 0; i <= 56; i++) {
    const r = LIP_CENTER.r * (1 - i / 56) + 0.0001 * (i / 56);
    pts.push(new Vector2(r, plateTopY(r)));
  }
  cached = new LatheGeometry(pts, 144);
  return cached;
}
