"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, CanvasTexture, type Mesh, MeshBasicMaterial, PlaneGeometry, ShadowMaterial, SRGBColorSpace, Vector3 } from "three";
import { frame } from "./frame-state";
import type { StageLayout } from "./layout";
import { focusAt } from "./lights";

function radialTexture(stops: [number, string][]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [o, c] of stops) g.addColorStop(o, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

let blobTexture: CanvasTexture | null = null;
let blobGeometry: PlaneGeometry | null = null;

/** Soft contact shadow under a plate; also the only shadow on the low tier. */
export function ContactBlob({ size = 2.5, opacity = 0.62 }: { size?: number; opacity?: number }) {
  const material = useMemo(() => {
    blobTexture ??= radialTexture([
      [0, "rgba(0,0,0,1)"],
      [0.38, "rgba(0,0,0,0.78)"],
      [0.62, "rgba(0,0,0,0.22)"],
      [1, "rgba(0,0,0,0)"],
    ]);
    return new MeshBasicMaterial({ map: blobTexture, color: "#ffffff", transparent: true, opacity, depthWrite: false });
  }, [opacity]);
  const geometry = useMemo(() => (blobGeometry ??= new PlaneGeometry(1, 1)), []);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]} scale={[size, size, 1]} renderOrder={-1} />;
}

const focus = new Vector3();

export function Table({ layout }: { layout: StageLayout }) {
  const pool = useRef<Mesh>(null);
  const shadowMaterial = useMemo(() => new ShadowMaterial({ color: "#010503", opacity: 0.5 }), []);
  const poolMaterial = useMemo(
    () =>
      new MeshBasicMaterial({
        map: radialTexture([
          [0, "rgba(255,214,170,0.5)"],
          [0.42, "rgba(255,196,140,0.12)"],
          [1, "rgba(255,196,140,0)"],
        ]),
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        opacity: 0.4,
      }),
    [],
  );
  useEffect(
    () => () => {
      shadowMaterial.dispose();
      poolMaterial.map?.dispose();
      poolMaterial.dispose();
    },
    [shadowMaterial, poolMaterial],
  );

  useFrame(() => {
    focusAt(frame.t, layout, focus);
    pool.current?.position.set(focus.x + 0.15, 0.0005, focus.z + 0.2);
  });

  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={shadowMaterial}>
        <planeGeometry args={[40, 40]} />
      </mesh>
      <mesh ref={pool} rotation={[-Math.PI / 2, 0, 0]} material={poolMaterial} renderOrder={-2}>
        <planeGeometry args={[6.5, 6.5]} />
      </mesh>
    </>
  );
}
