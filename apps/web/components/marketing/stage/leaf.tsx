"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CapsuleGeometry, DoubleSide, type Group, MeshPhysicalMaterial, Shape, ShapeGeometry } from "three";
import { frame } from "./frame-state";

/**
 * The garnish is the logo's own leaf (same Bézier path as components/brand/logo.tsx),
 * laid flat with a gentle curl. SVG x/y map to world x/z, so from the final
 * overhead camera it reads exactly like the mark.
 */
const S = 0.034;
const CX = 16.25;
const CY = 15.5;
const p = (x: number, y: number): [number, number] => [(x - CX) * S, (y - CY) * S];

function leafGeometry() {
  const shape = new Shape();
  shape.moveTo(...p(12.2, 19.6));
  shape.bezierCurveTo(...p(12.2, 14.9), ...p(15.6, 11.8), ...p(20.3, 11.4));
  shape.bezierCurveTo(...p(20.1, 16.2), ...p(17.0, 19.6), ...p(12.2, 19.6));
  const g = new ShapeGeometry(shape, 28);
  g.rotateX(Math.PI / 2); // shape y → world z
  // Curl: lift the tips, keeping the midrib low.
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const along = (x - z) / Math.SQRT2;
    const across = (x + z) / Math.SQRT2;
    pos.setY(i, 0.9 * along * along + 1.6 * across * across);
  }
  g.computeVertexNormals();
  return g;
}

export function Leaf({
  position,
  visible,
  rotation = [0, 0, 0],
}: {
  position: [number, number, number];
  /** Opacity/scale for the current frame (0 hides it). */
  visible: (t: number) => number;
  /** Euler tilt; the default keeps the logo orientation for the overhead shot. */
  rotation?: [number, number, number];
}) {
  const ref = useRef<Group>(null);
  const geometry = useMemo(() => leafGeometry(), []);
  const midrib = useMemo(() => {
    const g = new CapsuleGeometry(0.0042, 0.2, 2, 6);
    g.rotateZ(Math.PI / 2);
    g.rotateY(Math.PI / 4);
    return g;
  }, []);
  const material = useMemo(
    () =>
      new MeshPhysicalMaterial({ color: "#3f9a4e", roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4, side: DoubleSide }),
    [],
  );
  const ribMaterial = useMemo(() => new MeshPhysicalMaterial({ color: "#a7d17f", roughness: 0.5 }), []);
  useEffect(
    () => () => {
      geometry.dispose();
      midrib.dispose();
      material.dispose();
      ribMaterial.dispose();
    },
    [geometry, midrib, material, ribMaterial],
  );

  useFrame(() => {
    const group = ref.current;
    if (!group) return;
    const v = visible(frame.t);
    group.visible = v > 0.001;
    group.scale.setScalar(0.6 + 0.4 * v);
  });

  return (
    <group ref={ref} position={position} rotation={rotation}>
      <mesh geometry={geometry} material={material} castShadow />
      <mesh geometry={midrib} material={ribMaterial} position={[p(14.8, 17)[0], 0.007, p(14.8, 17)[1]]} />
    </group>
  );
}
