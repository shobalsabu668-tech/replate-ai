/**
 * Device tiers (after iyO: scale particle count and pixel ratio to the device).
 * Grain size grows as the count falls, so the food keeps the same volume and
 * the story reads identically on every tier.
 */
export type Tier = "high" | "medium" | "low";

export interface TierSettings {
  grainsPerPortion: number;
  grainScale: number;
  dprMax: number;
  shadows: boolean;
  shadowMapSize: number;
  antialias: boolean;
}

export const TIERS: Record<Tier, TierSettings> = {
  // grainScale ∝ (2.5 / grainsPerPortion)^(1/3): fewer grains, bigger grains, same food.
  high: { grainsPerPortion: 2.5, grainScale: 1, dprMax: 1.75, shadows: true, shadowMapSize: 1536, antialias: true },
  medium: { grainsPerPortion: 1.5, grainScale: 1.186, dprMax: 1.5, shadows: true, shadowMapSize: 1024, antialias: true },
  low: { grainsPerPortion: 0.75, grainScale: 1.494, dprMax: 1.25, shadows: false, shadowMapSize: 512, antialias: false },
};

type NavigatorHints = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };

/** Best guess before the GPU is known; refined in onCreated from the renderer string. */
export function detectTier(): Tier {
  const nav = navigator as NavigatorHints;
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  if ((memory !== undefined && memory <= 2) || cores <= 2) return "low";
  if (coarse || small) return cores >= 8 && (memory === undefined || memory >= 6) ? "medium" : "low";
  return cores >= 6 && (memory === undefined || memory >= 8) ? "high" : "medium";
}

/** Data-saver visitors get the static illustration only. */
export function prefersSavingData(): boolean {
  return Boolean((navigator as NavigatorHints).connection?.saveData);
}

/** Software rasterisers (SwiftShader, llvmpipe) can't afford the full scene. */
export function isSoftwareRenderer(renderer: string): boolean {
  return /swiftshader|llvmpipe|software|basic render/i.test(renderer);
}

let probed: { supported: boolean; software: boolean } | null = null;

/**
 * One throw-away WebGL2 context, probed once and released: is 3D possible, and
 * is the GPU real? Knowing this before the canvas exists means the tier is
 * right first time (no remount, no second context).
 */
export function probeWebGL(): { supported: boolean; software: boolean } {
  if (probed) return probed;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) {
      probed = { supported: false, software: false };
    } else {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      probed = { supported: true, software: isSoftwareRenderer(renderer) };
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    probed = { supported: false, software: false };
  }
  return probed;
}
