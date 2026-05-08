"use client";

import { useMemo } from "react";
import * as THREE from "three";

/**
 * UX Wave 7 — Spatial domain clusters.
 *
 * Maps a `domain` string (math, biology, history, …) onto a stable
 * 3D cluster center via deterministic hashing. Stars in the same
 * domain share a center; the per-star jitter angle + radius then
 * offsets them within the cluster.
 *
 * Pure helpers — no React state.
 */

const RADIUS = 16; // outer radius the clusters orbit on

export function clusterCenter(domain: string): THREE.Vector3 {
  const seed = hash(domain || "general");
  const phi = ((seed % 360) / 360) * Math.PI * 2;
  const theta = (((seed >> 6) % 180) / 180 - 0.5) * Math.PI;
  const r = RADIUS;
  return new THREE.Vector3(
    Math.cos(phi) * Math.cos(theta) * r,
    Math.sin(theta) * r * 0.6,
    Math.sin(phi) * Math.cos(theta) * r,
  );
}

export function placeStarInCluster(
  starId: string,
  domain: string,
): [number, number, number] {
  const center = clusterCenter(domain);
  const seed = hash(`${domain}::${starId}`);
  const angle = ((seed % 360) / 360) * Math.PI * 2;
  const elev = (((seed >> 8) % 180) / 180 - 0.5) * Math.PI * 0.8;
  const r = 1.6 + ((seed >> 16) % 400) / 100;
  return [
    center.x + Math.cos(angle) * Math.cos(elev) * r,
    center.y + Math.sin(elev) * r,
    center.z + Math.sin(angle) * Math.cos(elev) * r,
  ];
}

export function recencyHue(recencyDays: number): { color: string; emissive: string } {
  // Recent = warm (orange/yellow), stale = cool (blue)
  const t = Math.max(0, Math.min(1, recencyDays / 90));
  if (t < 0.33) {
    return { color: "#fde7a0", emissive: "#f5b84e" };
  }
  if (t < 0.66) {
    return { color: "#cdd9ec", emissive: "#7caee8" };
  }
  return { color: "#6f80ad", emissive: "#3b4b8a" };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function useClusterPositions(
  stars: Array<{ id: string; domain?: string | null }>,
): Map<string, [number, number, number]> {
  return useMemo(() => {
    const map = new Map<string, [number, number, number]>();
    for (const s of stars) {
      map.set(s.id, placeStarInCluster(s.id, s.domain ?? "general"));
    }
    return map;
  }, [stars]);
}
