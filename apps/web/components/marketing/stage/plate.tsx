"use client";

import { useEffect, useMemo } from "react";
import { MeshPhysicalMaterial } from "three";
import { plateGeometry } from "./plate-geometry";

/** Glazed porcelain: a clear-coat over a warm, slightly rough body. */
export function createPorcelain() {
  return new MeshPhysicalMaterial({
    color: "#f2ede2",
    roughness: 0.36,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.7,
  });
}

export function Plate({ position = [0, 0, 0] as [number, number, number] }: { position?: [number, number, number] }) {
  const material = useMemo(() => createPorcelain(), []);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={plateGeometry()} material={material} position={position} castShadow receiveShadow />;
}
