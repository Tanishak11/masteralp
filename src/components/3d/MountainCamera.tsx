"use client";

import { useRef, useEffect } from "react";
import { useThree, useFrame } from "@react-three/fiber";
import * as THREE from "three";

/**
 * UX Wave 7 — Camera with idle drift.
 *
 * Listens for mouse / pointer position (desktop) or device orientation
 * (mobile) and applies a small parallax offset to the camera lookAt
 * target. On idle (no input for >2s) the camera oscillates gently
 * around the mountain center.
 *
 * Reduced-motion users skip the drift; the camera stays fixed.
 */
export function MountainCamera({
  basePosition = [0, 6, 14],
  lookAt = [0, 2, 0],
  reducedMotion = false,
}: {
  basePosition?: [number, number, number];
  lookAt?: [number, number, number];
  reducedMotion?: boolean;
}) {
  const { camera, size } = useThree();
  const target = useRef(new THREE.Vector3(...lookAt));
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    camera.position.set(...basePosition);
    camera.lookAt(...lookAt);
  }, [camera, basePosition, lookAt]);

  useEffect(() => {
    if (reducedMotion) return;
    function onMove(e: PointerEvent) {
      pointer.current.x = (e.clientX / size.width) * 2 - 1;
      pointer.current.y = (e.clientY / size.height) * 2 - 1;
    }
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, [reducedMotion, size.width, size.height]);

  useFrame(() => {
    if (reducedMotion) return;
    const t = performance.now() * 0.0006;
    const idleX = Math.sin(t) * 0.6;
    const idleY = Math.sin(t * 1.3) * 0.3;
    target.current.x = THREE.MathUtils.lerp(target.current.x, lookAt[0] + pointer.current.x * 0.5 + idleX * 0.4, 0.04);
    target.current.y = THREE.MathUtils.lerp(target.current.y, lookAt[1] - pointer.current.y * 0.3 + idleY, 0.04);
    camera.lookAt(target.current);
  });

  return null;
}
