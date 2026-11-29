"use client";

import { useEffect } from "react";
import { PlateCursorEngine } from "./plate-cursor-engine";
import "./plate-cursor.css";

/**
 * Only for a mouse-like primary pointer, and never with reduced motion or
 * forced colours. Browsers that don't know one of these features fail the
 * whole query and keep the system cursor.
 */
const QUERY = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)";

/**
 * Mounts the public site's 3D plate cursor (see plate-cursor-engine.ts).
 * Renders nothing: the engine owns one fixed canvas on <body> and removes it
 * on unmount, so the app's own routes keep the system cursor. It follows
 * the media query live, so turning on reduced motion restores the system
 * cursor straight away.
 */
export function PlateCursor() {
  useEffect(() => {
    const query = window.matchMedia(QUERY);
    let engine: PlateCursorEngine | null = null;
    const sync = () => {
      if (query.matches && !engine) {
        engine = PlateCursorEngine.start();
      } else if (!query.matches && engine) {
        engine.destroy();
        engine = null;
      }
    };
    sync();
    query.addEventListener("change", sync);
    return () => {
      query.removeEventListener("change", sync);
      engine?.destroy();
    };
  }, []);
  return null;
}
