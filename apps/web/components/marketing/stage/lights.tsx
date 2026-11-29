"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  BackSide,
  BoxGeometry,
  Color,
  type DirectionalLight,
  type HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  type SpotLight,
  Vector3,
} from "three";
import { frame } from "./frame-state";
import type { StageLayout } from "./layout";
import { BEAT, easeInOutCubic, easeOutCubic, seg } from "./timeline";

/** Where the pass lamp points: the business plate, then the food on its way, then the recipient's plate. */
export function focusAt(t: number, layout: StageLayout, out: Vector3) {
  const k = easeInOutCubic(seg(t, BEAT.spot));
  return out.set(layout.recipientPlate.x * k, 0, layout.recipientPlate.z * k);
}

const EVENING = new Color("#ffdcb4");
const NIGHT = new Color("#ffe8d2");
const MORNING = new Color("#fff4e6");
const keyColor = new Color();
const focus = new Vector3();

/**
 * A tiny procedural studio for reflections: a warm softbox overhead (the
 * pass lamp), a cool strip behind, a dim fill. Gives the glaze believable
 * highlights without downloading an HDR (the CSP allows none).
 */
function useStudioEnvironment() {
  const gl = useThree((s) => s.gl);
  const texture = useMemo(() => {
    const scene = new Scene();
    const room = new Mesh(new BoxGeometry(14, 8, 14), new MeshBasicMaterial({ color: "#050b08", side: BackSide }));
    room.position.y = 3;
    scene.add(room);
    const panel = (w: number, h: number, color: string, intensity: number, p: [number, number, number], lookAt: [number, number, number]) => {
      const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(intensity), side: BackSide }));
      m.position.set(...p);
      m.lookAt(...lookAt);
      scene.add(m);
    };
    panel(3.2, 1.6, "#ffd6a0", 7, [0.6, 5.4, 1.2], [0, 0, 0]);
    panel(5, 0.8, "#cfe8b8", 2.2, [-4.2, 2.2, -3.6], [0, 0.5, 0]);
    panel(6, 2.5, "#2c4638", 1, [0, 1.2, 6.5], [0, 0.5, 0]);
    const pmrem = new PMREMGenerator(gl);
    const target = pmrem.fromScene(scene, 0.035);
    pmrem.dispose();
    scene.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as MeshBasicMaterial).dispose();
      }
    });
    return target;
  }, [gl]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture.texture;
}

export function Lights({ layout, shadows, shadowMapSize }: { layout: StageLayout; shadows: boolean; shadowMapSize: number }) {
  const spot = useRef<SpotLight>(null);
  const rim = useRef<DirectionalLight>(null);
  const hemi = useRef<HemisphereLight>(null);
  const spotTarget = useMemo(() => new Object3D(), []);
  const environment = useStudioEnvironment();

  useFrame(() => {
    const t = frame.t;
    focusAt(t, layout, focus);
    const ramp = easeOutCubic(Math.min(1, frame.intro * 1.4));
    const night = seg(t, [2.0, 2.4]) * (1 - seg(t, [3.0, 3.4]));
    const morning = seg(t, BEAT.final);
    keyColor.copy(EVENING).lerp(NIGHT, night).lerp(MORNING, morning);
    if (spot.current) {
      spot.current.position.set(focus.x + 1.7, 5.6, focus.z + 2.0);
      spotTarget.position.copy(focus);
      spotTarget.updateMatrixWorld();
      spot.current.color.copy(keyColor);
      spot.current.intensity = (95 + 25 * morning) * ramp;
    }
    if (rim.current) {
      rim.current.position.set(focus.x - 3.6, 2.8, focus.z - 3.4);
      rim.current.target.position.copy(focus);
      rim.current.target.updateMatrixWorld();
      rim.current.intensity = (1.25 + 0.35 * night) * ramp;
    }
    if (hemi.current) hemi.current.intensity = (0.5 + 0.45 * morning) * (0.35 + 0.65 * ramp);
  });

  return (
    <>
      <primitive object={environment} attach="environment" />
      <primitive object={spotTarget} />
      <spotLight
        ref={spot}
        target={spotTarget}
        angle={0.52}
        penumbra={0.9}
        decay={2}
        castShadow={shadows}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-near={2}
        shadow-camera-far={14}
      />
      <directionalLight ref={rim} color="#cfe6b6" />
      <directionalLight position={[3, 2, 6]} intensity={0.3} color="#fff3e6" />
      <hemisphereLight ref={hemi} args={["#6c7b72", "#050b08", 0.5]} />
    </>
  );
}
