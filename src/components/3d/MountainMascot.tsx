"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/**
 * UX Wave 7 — 3D mascot landmark.
 *
 * Tiny stylized 3D rendition of the W1 SVG Atlas mascot: a soft cream
 * sphere head + green capsule body + tiny yellow flag in hand. Anchored
 * at the active concept on the mountain so the student can see "this
 * is where I am" at a glance.
 *
 * Animated breath via vertical bobble (matches the W1 mascot's 4s
 * mascot-breath keyframe in spirit).
 */
export function MountainMascot({
  position,
}: {
  position: [number, number, number];
}) {
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!group.current) return;
    const t = performance.now() * 0.001;
    group.current.position.y = position[1] + 0.08 + Math.sin(t * 1.4) * 0.04;
    group.current.rotation.y = Math.sin(t * 0.3) * 0.18;
  });

  return (
    <group ref={group} position={position} scale={0.5}>
      <mesh position={[0, 0.85, 0]}>
        <sphereGeometry args={[0.42, 18, 14]} />
        <meshStandardMaterial color="#fff5d6" roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <capsuleGeometry args={[0.36, 0.42, 4, 12]} />
        <meshStandardMaterial color="#5fb937" roughness={0.6} />
      </mesh>
      <mesh position={[0.32, 1.05, 0.2]}>
        <coneGeometry args={[0.08, 0.16, 6]} />
        <meshStandardMaterial color="#f5b84e" emissive="#fdd07b" emissiveIntensity={0.4} />
      </mesh>
      <mesh position={[-0.16, 0.92, 0.32]}>
        <sphereGeometry args={[0.06, 8, 6]} />
        <meshBasicMaterial color="#1f1505" />
      </mesh>
      <mesh position={[0.16, 0.92, 0.32]}>
        <sphereGeometry args={[0.06, 8, 6]} />
        <meshBasicMaterial color="#1f1505" />
      </mesh>
    </group>
  );
}
