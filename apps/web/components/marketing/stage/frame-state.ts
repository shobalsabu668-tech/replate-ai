/**
 * Per-frame values shared by every scene component. Written once per frame by
 * <TimelineDriver> (which runs first), read by everything else in the same
 * frame. Mutable on purpose: it lives outside React, like the GPU state it drives.
 */
export const frame = {
  /** Smoothed story position. */
  t: 0,
  /** Seconds since the scene started. */
  time: 0,
  /** Intro pour progress, 0 … 1 (1 = finished or skipped). */
  intro: 1,
  /** Demo confirmations as a ring-closure fraction, smoothed 0 … 1 (−1 while the demo is untouched). */
  demoClosure: -1,
  reducedMotion: false,
};
