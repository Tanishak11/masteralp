"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/**
 * UX Wave 7 — Per-concept landmark.
 *
 * Three states render as different little 3D primitives:
 *   - "unlearned" → cream chest (closed box w/ subtle gold trim)
 *   - "active"    → lit lantern (sphere w/ emissive yellow glow + pulse)
 *   - "mastered"  → planted gold flag (post + flag triangle)
 *
 * Click → calls `onClick` so the page can dolly the camera + open a
 * popover. Hover spotlight scales up subtly on a Spring curve.
 */

export type LandmarkState = "unlearned" | "active" | "mastered";

interface Props {
  position: [number, number, number];
  state: LandmarkState;
  label?: string;
  onClick?: () => void;
}

export function MountainLandmark({ position, state, label, onClick }: Props) {
  const ref = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!ref.current) return;
    if (state === "active") {
      ref.current.position.y = position[1] + 0.12 + Math.sin(performance.now() * 0.003) * 0.08;
    }
    ref.current.rotation.y += delta * 0.18;
  });

  return (
    <group ref={ref} position={position} onClick={onClick} aria-label={label}>
      {state === "unlearned" && <Chest />}
      {state === "active" && <Lantern />}
      {state === "mastered" && <Flag />}
    </group>
  );
}

function Chest() {
  return (
    <group>
      <mesh castShadow position={[0, 0.18, 0]}>
        <boxGeometry args={[0.5, 0.34, 0.36]} />
        <meshStandardMaterial color="#f1e2c7" roughness={0.7} metalness={0.05} />
      </mesh>
      <mesh position={[0, 0.34, 0.19]}>
        <boxGeometry args={[0.5, 0.04, 0.02]} />
        <meshStandardMaterial color="#c79a4d" roughness={0.4} metalness={0.6} />
      </mesh>
    </group>
  );
}

function Lantern() {
  return (
    <group>
      <mesh castShadow position={[0, 0.5, 0]}>
        <sphereGeometry args={[0.28, 24, 18]} />
        <meshStandardMaterial
          color="#fff7d6"
          emissive="#f5b84e"
          emissiveIntensity={1.4}
          roughness={0.4}
          metalness={0.1}
        />
      </mesh>
      <pointLight color="#ffcb83" intensity={1.5} distance={3} position={[0, 0.5, 0]} />
      <mesh position={[0, 0.16, 0]}>
        <cylinderGeometry args={[0.04, 0.06, 0.18, 8]} />
        <meshStandardMaterial color="#3a2f1f" roughness={0.5} />
      </mesh>
    </group>
  );
}

function Flag() {
  const flagGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0.45, 0.12);
    shape.lineTo(0, 0.24);
    shape.lineTo(0, 0);
    return new THREE.ShapeGeometry(shape);
  }, []);
  return (
    <group>
      <mesh position={[0, 0.45, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.9, 8]} />
        <meshStandardMaterial color="#3a2f1f" />
      </mesh>
      <mesh geometry={flagGeometry} position={[0.025, 0.78, 0]}>
        <meshStandardMaterial color="#f5b84e" side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
