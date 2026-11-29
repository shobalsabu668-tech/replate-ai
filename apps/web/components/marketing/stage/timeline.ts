/**
 * The story timeline. Scroll maps to t ∈ [0, T_MAX]; each chapter spans
 * [index, index + 1). Every scene element is a pure function of t, so
 * scrolling backwards rewinds the story exactly.
 */
export const CHAPTER = { hero: 0, problem: 1, predict: 2, rescue: 3, handover: 4, close: 5 } as const;
export const T_MAX = 6;

type Range = readonly [number, number];

export const BEAT = {
  /** Avoidable grains glow: "once when too much is made". */
  highlight: [1.04, 1.3],
  /** Surplus and avoidable grains slide through the gap in the rim and fall into the dark. */
  spill: [1.34, 1.9],
  /** All grains rise into 14 day-columns. */
  rise: [2.0, 2.46],
  /** The avoidable layer dissolves: never cooked. */
  trim: [2.56, 2.86],
  /** Served grains are eaten; the surplus buffer returns to the plate. */
  settle: [3.0, 3.3],
  /** Recipients appear on the map. */
  mapIn: [3.1, 3.36],
  /** Hard rules: ineligible recipients dim, with their reasons. */
  rules: [3.36, 3.5],
  /** Eligible recipients receive their scores. */
  scores: [3.46, 3.62],
  /** The top match comes forward. */
  select: [3.6, 3.74],
  /** The surplus travels along an arc to the top match. */
  stream: [3.66, 4.08],
  /** The pass lamp follows the food. */
  spot: [3.66, 4.12],
  /** Both confirmations close the ring (the demo can do it sooner). */
  confirm: [4.58, 4.9],
  /** The camera rises over the re-plated food: the logo. */
  final: [5.0, 6.0],
} as const satisfies Record<string, Range>;

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const seg = (t: number, [a, b]: Range) => clamp01((t - a) / (b - a));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smoothstep = (x: number) => x * x * (3 - 2 * x);
export const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
export const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
export const easeInQuad = (x: number) => x * x;

/** Local progress for an element with delay d ∈ [0, 1] that runs over a fraction `span` of u. */
export const stagger = (u: number, delay: number, span: number) => clamp01((u - delay * (1 - span)) / span);

/** Fades in over [a, b] and out over [c, d]. */
export const band = (t: number, a: number, b: number, c: number, d: number) =>
  Math.min(clamp01((t - a) / (b - a)), 1 - clamp01((t - c) / (d - c)));

/** Frame-rate-independent exponential approach (λ per second). */
export const damp = (current: number, target: number, lambda: number, dt: number) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

/**
 * prefers-reduced-motion: each chapter shows one representative still
 * (its end state), and the scene cuts between them instead of travelling.
 */
const STILLS = [0, 1.62, 2.9, 3.66, 4.95] as const;
export function reducedMotionStill(t: number): number {
  if (t > 5.02) return T_MAX;
  return STILLS[Math.max(0, Math.min(STILLS.length - 1, Math.floor(t + 0.12)))];
}
