/**
 * concept-graph.ts
 *
 * Builds a visual concept graph from the course taxonomy and student mastery.
 * Uses topological sort (Kahn's algorithm) to order concepts by prerequisites.
 * Falls back to flat sortOrder when no prerequisite edges exist.
 */

import { db } from "@/lib/db";

// ─── Types ─────────────────────────────────────────────────────────────────

export type ConceptNodeState =
  | "locked"
  | "available"
  | "learning"
  | "mastered"
  | "needs_review"
  | "overconfident";

export interface ConceptNode {
  id: string;
  name: string;
  mastery: number;
  level: string;
  state: ConceptNodeState;
  hasMisconceptions: boolean;
  isUnstable: boolean;
  estimatedMinutes: number;
  sortPosition: number;
}

export interface ConceptEdge {
  from: string;
  to: string;
  strength: number;
}

export interface ConceptGraphView {
  nodes: ConceptNode[];
  edges: ConceptEdge[];
  currentPosition: string | null;
  checkpoints: string[];
  masteredCount: number;
  totalCount: number;
}

// ─── Builder ───────────────────────────────────────────────────────────────

export async function buildConceptGraph(
  studentId: string,
  courseId: string,
): Promise<ConceptGraphView> {
  // Fetch concepts with their prerequisites
  const concepts = await db.concept.findMany({
    where: { courseId },
    orderBy: { sortOrder: "asc" },
    include: {
      prerequisites: { include: { prerequisite: true } },
      dependents: true,
    },
  });

  // Fetch student mastery
  const masteryRecords = await db.conceptMastery.findMany({
    where: { studentId, courseId },
  });
  const masteryMap = new Map(masteryRecords.map((m) => [m.conceptId, m]));

  // Build adjacency list for topological sort
  const edges: ConceptEdge[] = [];
  const inDegree = new Map<string, number>();
  const adjacencyList = new Map<string, string[]>();

  for (const concept of concepts) {
    inDegree.set(concept.id, 0);
    adjacencyList.set(concept.id, []);
  }

  for (const concept of concepts) {
    for (const prereq of concept.prerequisites) {
      edges.push({
        from: prereq.prerequisiteId,
        to: concept.id,
        strength: prereq.strength,
      });
      inDegree.set(concept.id, (inDegree.get(concept.id) ?? 0) + 1);
      const adj = adjacencyList.get(prereq.prerequisiteId) ?? [];
      adj.push(concept.id);
      adjacencyList.set(prereq.prerequisiteId, adj);
    }
  }

  // Kahn's algorithm for topological sort
  const sorted: string[] = [];
  const queue: string[] = [];

  for (const [id, degree] of inDegree) {
    if (degree === 0) queue.push(id);
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    sorted.push(current);
    for (const neighbor of adjacencyList.get(current) ?? []) {
      const newDegree = (inDegree.get(neighbor) ?? 1) - 1;
      inDegree.set(neighbor, newDegree);
      if (newDegree === 0) queue.push(neighbor);
    }
  }

  // If topological sort didn't include all concepts (cycles or no edges),
  // fall back to original sortOrder
  const hasEdges = edges.length > 0;
  const sortedSet = new Set(sorted);
  for (const concept of concepts) {
    if (!sortedSet.has(concept.id)) sorted.push(concept.id);
  }

  const conceptById = new Map(concepts.map((c) => [c.id, c]));

  // Assign states
  const masteredSet = new Set<string>();
  const nodes: ConceptNode[] = [];
  let currentPosition: string | null = null;

  for (let i = 0; i < sorted.length; i++) {
    const id = sorted[i];
    const concept = conceptById.get(id);
    if (!concept) continue;

    const mastery = masteryMap.get(id);
    const score = mastery?.score ?? 0;
    const hasMisconceptions = mastery?.hasMisconceptions ?? false;
    const isUnstable = mastery?.isUnstable ?? false;
    const level = mastery?.level ?? "NOT_STARTED";

    // Check if prerequisites are met
    const prereqsMet = !hasEdges || concept.prerequisites.every((p) => {
      if (p.strength < 0.7) return true; // Weak prerequisites don't block
      return masteredSet.has(p.prerequisiteId);
    });

    let state: ConceptNodeState;
    if (!prereqsMet) {
      state = "locked";
    } else if (score >= 85) {
      state = "mastered";
      masteredSet.add(id);
    } else if (hasMisconceptions) {
      state = "needs_review";
    } else if (isUnstable && score >= 60) {
      state = "overconfident";
    } else if (score > 0) {
      state = "learning";
    } else {
      state = "available";
    }

    // Track current position (first available or learning concept)
    if (
      !currentPosition &&
      (state === "available" || state === "learning" || state === "needs_review")
    ) {
      currentPosition = id;
    }

    nodes.push({
      id,
      name: concept.name,
      mastery: score,
      level,
      state,
      hasMisconceptions,
      isUnstable,
      estimatedMinutes: 12, // Default estimate
      sortPosition: i,
    });
  }

  // Detect checkpoints: concepts with 3+ dependents
  const checkpoints = concepts
    .filter((c) => c.dependents.length >= 3)
    .map((c) => c.id);

  const masteredCount = nodes.filter((n) => n.state === "mastered").length;

  return {
    nodes,
    edges,
    currentPosition,
    checkpoints,
    masteredCount,
    totalCount: nodes.length,
  };
}
