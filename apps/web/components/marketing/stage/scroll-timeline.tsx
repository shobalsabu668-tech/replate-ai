"use client";

import { useEffect } from "react";
import { stageStore } from "./stage-store";

/**
 * Maps document scroll to the story timeline. Chapters are ordinary sections
 * marked `data-stage-chapter="n"`, and the page scrolls natively (no
 * hijacking, no smooth-scroll library). A chapter's progress runs while its
 * box passes the middle of the viewport. `data-stage-range="enter"` runs from
 * its top entering at the bottom to its top reaching the top instead (the
 * closing reveal). Rendering pauses while a `data-stage-cover` element (the
 * opaque paper chapters) fills the viewport.
 */
export function ScrollTimeline() {
  useEffect(() => {
    const chapters = Array.from(document.querySelectorAll<HTMLElement>("[data-stage-chapter]"));
    const covers = Array.from(document.querySelectorAll<HTMLElement>("[data-stage-cover]"));
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    let raf = 0;

    const update = () => {
      raf = 0;
      const vh = window.innerHeight;
      const focus = vh / 2;
      let t = 0;
      for (const el of chapters) {
        const index = Number(el.dataset.stageChapter);
        const rect = el.getBoundingClientRect();
        let progress: number;
        if (el.dataset.stageRange === "enter") progress = (vh - rect.top) / vh;
        else if (index === 0) progress = -rect.top / Math.max(1, rect.height - focus);
        else progress = (focus - rect.top) / rect.height;
        if (progress > 0) t = index + Math.min(1, progress);
      }
      const covered = covers.some((el) => {
        const rect = el.getBoundingClientRect();
        return rect.top <= 0 && rect.bottom >= vh;
      });
      stageStore.set({ t, visible: !covered });
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    const onPointer = (event: PointerEvent) => {
      stageStore.set({
        pointerX: (event.clientX / window.innerWidth) * 2 - 1,
        pointerY: (event.clientY / window.innerHeight) * 2 - 1,
      });
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    if (finePointer) window.addEventListener("pointermove", onPointer, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("pointermove", onPointer);
      stageStore.set({ t: 0, visible: true, pointerX: 0, pointerY: 0, handover: null });
    };
  }, []);
  return null;
}
