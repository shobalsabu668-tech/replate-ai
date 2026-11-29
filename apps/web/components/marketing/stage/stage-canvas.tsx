"use client";

import { Canvas } from "@react-three/fiber";
import { Component, type ReactNode, useState, useSyncExternalStore } from "react";
import { ACESFilmicToneMapping } from "three";
import { StageLabels } from "./labels";
import { detectTier, probeWebGL, type Tier, TIERS } from "./quality";
import { Scene } from "./scene";
import { stageStore } from "./stage-store";
import { usePortrait, useReducedMotion } from "./use-media";

class StageErrorBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Development only (stripped from production builds): ?stageTier=high|medium|low for visual QA. */
function forcedTier(): Tier | null {
  if (process.env.NODE_ENV === "production") return null;
  const value = new URLSearchParams(window.location.search).get("stageTier");
  return value === "high" || value === "medium" || value === "low" ? value : null;
}

/** Decided once, before the canvas exists: a software rasteriser gets the low tier straight away. */
function initialTier(): Tier {
  return forcedTier() ?? (probeWebGL().software ? "low" : detectTier());
}

/** The WebGL stage. Loaded lazily, client-only; any failure hands back to the static poster. */
export default function StageCanvas({ onReady, onFail }: { onReady: () => void; onFail: () => void }) {
  const [tier] = useState<Tier>(initialTier);
  const reduced = useReducedMotion();
  const portrait = usePortrait();
  const visible = useSyncExternalStore(stageStore.subscribe, () => stageStore.get().visible, () => true);
  const settings = TIERS[tier];

  return (
    <StageErrorBoundary onError={onFail}>
      <Canvas
        style={{ position: "absolute", inset: 0 }}
        dpr={[1, settings.dprMax]}
        shadows={settings.shadows ? "percentage" : false}
        frameloop={visible ? "demand" : "never"}
        gl={{ antialias: settings.antialias, alpha: true, powerPreference: "high-performance", stencil: false }}
        camera={{ fov: 30, near: 0.1, far: 60, position: [3.04, 2.17, 3.84] }}
        onCreated={({ gl }) => {
          gl.setClearColor(0x000000, 0);
          gl.toneMapping = ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
          const canvas = gl.domElement;
          canvas.addEventListener("webglcontextlost", (event) => {
            // Only a live canvas losing its GPU context is a failure. R3F releases the context of a
            // canvas it has already removed from the page on unmount; that is housekeeping, not failure.
            if (!canvas.isConnected) return;
            event.preventDefault();
            onFail();
          });
          // Two frames: shaders compiled and the first image on screen before the crossfade.
          requestAnimationFrame(() => requestAnimationFrame(onReady));
        }}
      >
        <Scene tier={tier} reduced={reduced} />
      </Canvas>
      <StageLabels portrait={portrait} />
    </StageErrorBoundary>
  );
}
