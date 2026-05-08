"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/**
 * UX Wave 7 — Constellation star.
 *
 * Luminous sphere rendered with a base color + emissive glow. Size
 * follows pKnown (mastery), color follows recencyDays. Subtle pulse
 * when focused (hovered or selected) gives "I see you" feedback.
 */

export interface StarVM3D {
  id: string;
  name: string;
  position: [number, number, number];
  size: number;
  color: string;
  emissive: string;
  selected?: boolean;
  hovered?: boolean;
  onSelect?: () => void;
}

export function ConstellationStar({
  position,
  size,
  color,
  emissive,
  selected,
  hovered,
  onSelect,
  name,
}: StarVM3D) {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame(() => {
    if (!meshRef.current) return;
    const t = performance.now() * 0.002;
    const focus = selected || hovered;
    const pulse = focus ? 1 + Math.sin(t * 2) * 0.06 : 1;
    meshRef.current.scale.set(pulse, pulse, pulse);
  });

  return (
    <mesh
      ref={meshRef}
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.();
      }}
      aria-label={name}
    >
      <sphereGeometry args={[size, 18, 14]} />
      <meshStandardMaterial
        color={color}
        emissive={emissive}
        emissiveIntensity={selected ? 1.6 : hovered ? 1.3 : 1.0}
        roughness={0.3}
        metalness={0.05}
      />
    </mesh>
  );
}
