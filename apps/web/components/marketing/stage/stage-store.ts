/**
 * Shared state between the DOM (scroll position, demo buttons) and the WebGL
 * scene. The render loop reads it directly every frame, so scrolling never
 * re-renders React components. Components that need coarse updates subscribe
 * through useSyncExternalStore.
 */
export interface StageSnapshot {
  /** Scroll-derived story position, 0 … T_MAX (see timeline.ts). */
  t: number;
  /** False while an opaque paper chapter covers the whole viewport: rendering pauses. */
  visible: boolean;
  /** Pointer position normalised to −1 … 1 (stays 0 on touch devices). */
  pointerX: number;
  pointerY: number;
  /**
   * Confirmations made in the interactive handover demo, or null while the
   * visitor hasn't used it (the scene then follows the scroll story).
   */
  handover: { business: boolean; recipient: boolean } | null;
}

type Listener = () => void;

const state: StageSnapshot = { t: 0, visible: true, pointerX: 0, pointerY: 0, handover: null };
const listeners = new Set<Listener>();

export const stageStore = {
  get(): Readonly<StageSnapshot> {
    return state;
  },
  set(patch: Partial<StageSnapshot>) {
    const keys = Object.keys(patch) as (keyof StageSnapshot)[];
    if (!keys.some((key) => patch[key] !== state[key])) return;
    Object.assign(state, patch);
    for (const listener of listeners) listener();
  },
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
