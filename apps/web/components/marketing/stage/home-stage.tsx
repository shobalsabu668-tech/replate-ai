"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { prefersSavingData, probeWebGL } from "./quality";
import { stageStore } from "./stage-store";

const StageCanvas = dynamic(() => import("./stage-canvas"), { ssr: false });

/** WebGL2 available and the visitor isn't saving data (probed once, see probeWebGL). */
const canRender3D = () => probeWebGL().supported && !prefersSavingData();
const noSubscribe = () => () => {};
/** Between hero and finale, phones read from solid sheets, so the bottom scrim can lift. */
const inStoryChapters = () => {
  const { t } = stageStore.get();
  return t > 0.72 && t < 5.25;
};

/**
 * The fixed night-kitchen stage behind the home page's cinematic chapters.
 * The static poster is server-rendered, so it shows before JavaScript and
 * stays as the fallback when WebGL is missing, fails or the context is lost.
 */
export function HomeStage({ poster }: { poster: ReactNode }) {
  const supported = useSyncExternalStore(noSubscribe, canRender3D, () => false);
  const story = useSyncExternalStore(stageStore.subscribe, inStoryChapters, () => false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const live = supported && !failed;

  return (
    <div aria-hidden className="stage-backdrop pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className={cn("absolute inset-0 transition-opacity duration-700 ease-out", live && ready ? "opacity-0" : "opacity-100")}>{poster}</div>
      {live && (
        <div className={cn("absolute inset-0 transition-opacity duration-1000 ease-out", ready ? "opacity-100" : "opacity-0")}>
          <StageCanvas onReady={() => setReady(true)} onFail={() => setFailed(true)} />
        </div>
      )}
      <div data-story={story || undefined} className="stage-scrim absolute inset-0 transition-opacity duration-700" />
      <div className="stage-grain absolute inset-0" />
    </div>
  );
}
