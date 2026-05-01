/**
 * Phase 13 — DBSCAN clustering with cosine distance.
 *
 * Pure-function implementation; no external dependencies. Designed for
 * ≤2000-point cohorts (O(n²) neighborhood lookups). Bigger cohorts can
 * swap in an ANN-backed neighbor index without changing the public API.
 *
 * Cosine *distance* = 1 − cosineSimilarity, ∈ [0, 2]. `eps=0.18` is a
 * sensible default for OpenAI text-embedding-3-small (1536-dim) on
 * student-misconception text — corresponds to ≥0.82 similarity.
 */

import { cosineSimilarity } from "@/lib/services/embeddings";

export interface DbscanPoint {
  id: string;
  vec: number[];
}

export interface DbscanCluster {
  /// Stable cluster id derived from member ids — recomputed each run,
  /// not persisted, so callers must hash members themselves if they
  /// need cross-snapshot identity.
  id: string;
  pointIds: string[];
}

export interface DbscanResult {
  clusters: DbscanCluster[];
  noisePointIds: string[];
}

const UNVISITED = 0;
const VISITED = 1;
const CLUSTERED = 2;

/**
 * @param points    points to cluster (vectors must be same dim).
 * @param eps       max cosine distance to qualify as a neighbor (0..2).
 * @param minPts    minimum density to seed a cluster (≥2 makes sense).
 */
export function dbscanCosine(
  points: DbscanPoint[],
  eps: number,
  minPts: number,
): DbscanResult {
  if (points.length === 0) {
    return { clusters: [], noisePointIds: [] };
  }
  if (eps <= 0 || eps > 2) {
    throw new Error(`dbscanCosine: eps=${eps} must be in (0, 2]`);
  }
  if (minPts < 2) {
    throw new Error(`dbscanCosine: minPts=${minPts} must be ≥ 2`);
  }

  const n = points.length;
  const states = new Uint8Array(n).fill(UNVISITED);
  const clusterAssignment = new Int32Array(n).fill(-1);

  // Pre-norm doesn't help much here since cosineSimilarity already
  // normalizes per-call; we just walk the upper triangle.
  function neighborsOf(i: number): number[] {
    const neighbors: number[] = [];
    const a = points[i].vec;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const distance = 1 - cosineSimilarity(a, points[j].vec);
      if (distance <= eps) neighbors.push(j);
    }
    return neighbors;
  }

  let clusterIdx = 0;
  for (let i = 0; i < n; i++) {
    if (states[i] !== UNVISITED) continue;
    states[i] = VISITED;

    const seeds = neighborsOf(i);
    if (seeds.length < minPts - 1) {
      // Will be re-classified as boundary if a later cluster sees it.
      continue;
    }

    clusterAssignment[i] = clusterIdx;
    states[i] = CLUSTERED;

    // Expand
    const queue = [...seeds];
    while (queue.length > 0) {
      const j = queue.shift()!;
      if (states[j] === UNVISITED) {
        states[j] = VISITED;
        const subSeeds = neighborsOf(j);
        if (subSeeds.length >= minPts - 1) {
          for (const s of subSeeds) {
            if (states[s] === UNVISITED) queue.push(s);
          }
        }
      }
      if (clusterAssignment[j] === -1) {
        clusterAssignment[j] = clusterIdx;
        states[j] = CLUSTERED;
      }
    }
    clusterIdx++;
  }

  // Materialize clusters + noise.
  const clusterMembers: Map<number, string[]> = new Map();
  const noise: string[] = [];
  for (let i = 0; i < n; i++) {
    const cid = clusterAssignment[i];
    if (cid === -1) {
      noise.push(points[i].id);
    } else {
      const arr = clusterMembers.get(cid) ?? [];
      arr.push(points[i].id);
      clusterMembers.set(cid, arr);
    }
  }

  const clusters: DbscanCluster[] = [];
  for (const [, members] of clusterMembers) {
    members.sort();
    clusters.push({
      id: hashClusterId(members),
      pointIds: members,
    });
  }
  // Largest cluster first — UI renders most prominent at top.
  clusters.sort((a, b) => b.pointIds.length - a.pointIds.length);

  return { clusters, noisePointIds: noise };
}

/**
 * Cheap stable id: prefix + first 8 chars of FNV-1a hash of the joined
 * member ids. Same members ⇒ same cluster id across reruns.
 */
function hashClusterId(memberIds: string[]): string {
  const joined = memberIds.join("|");
  let hash = 2166136261;
  for (let i = 0; i < joined.length; i++) {
    hash ^= joined.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `c-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
