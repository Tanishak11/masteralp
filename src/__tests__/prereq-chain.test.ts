import { describe, expect, it } from "vitest";

import { buildPrereqChain } from "@/components/knowledge-map/prereq-chain";
import type { KnowledgeMapData, MapNode } from "@/lib/types/path";

function node(
  id: string,
  label: string,
  prereqDepth: number,
  overrides: Partial<MapNode> = {},
): MapNode {
  return {
    id,
    conceptId: id,
    label,
    weekIndex: 0,
    prereqDepth,
    masteryState: "unstarted",
    masteryScore: 0,
    examCoverage: [],
    timeSpentMs: 0,
    ...overrides,
  };
}

function edge(sourceId: string, targetId: string) {
  return { id: `${sourceId}->${targetId}`, sourceId, targetId, kind: "prereq" as const };
}

function mapData(
  nodes: MapNode[],
  edges: Array<{ id: string; sourceId: string; targetId: string; kind: "prereq" }>,
): KnowledgeMapData {
  return {
    nodes,
    edges,
    generatedAt: "2026-05-03T00:00:00.000Z",
    studentMastery: {},
    currentWeekNumber: null,
  };
}

describe("buildPrereqChain", () => {
  it("returns an empty array for a node with no incoming edges", () => {
    const a = node("A", "Foundations", 0);
    const data = mapData([a], []);
    expect(buildPrereqChain(a, data)).toEqual([]);
  });

  it("walks a linear chain backward, foundation-first, excluding the node itself", () => {
    // A -> B -> C -> D; called on D.
    const a = node("A", "A", 0);
    const b = node("B", "B", 1);
    const c = node("C", "C", 2);
    const d = node("D", "D", 3);
    const data = mapData(
      [a, b, c, d],
      [edge("A", "B"), edge("B", "C"), edge("C", "D")],
    );
    const chain = buildPrereqChain(d, data);
    expect(chain.map((n) => n.id)).toEqual(["A", "B", "C"]);
  });

  it("collects multiple direct prereqs and sorts by depth then label", () => {
    // Two foundations (A, B) feed into C; one mid-level (M, depth 1).
    // D depends on C and M.
    const a = node("A", "A foundation", 0);
    const b = node("B", "B foundation", 0);
    const m = node("M", "Mid", 1);
    const c = node("C", "C", 2);
    const d = node("D", "D", 3);
    const data = mapData(
      [a, b, m, c, d],
      [
        edge("A", "C"),
        edge("B", "C"),
        edge("M", "D"),
        edge("C", "D"),
      ],
    );
    const chain = buildPrereqChain(d, data);
    // Sorted: depth 0 first (A, B alphabetical), then depth 1 (M),
    // then depth 2 (C).
    expect(chain.map((n) => n.id)).toEqual(["A", "B", "M", "C"]);
  });

  it("does not infinitely loop on a graph that contains a cycle", () => {
    // A -> B -> C -> A (cycle). Calling on B should still terminate.
    const a = node("A", "A", 0);
    const b = node("B", "B", 1);
    const c = node("C", "C", 2);
    const data = mapData(
      [a, b, c],
      [edge("A", "B"), edge("B", "C"), edge("C", "A")],
    );
    const chain = buildPrereqChain(b, data);
    // B's upstream is A (depth 0); A's upstream is C (depth 2);
    // C's upstream is B (already visited). Order: A, C.
    expect(chain.map((n) => n.id).sort()).toEqual(["A", "C"]);
  });

  it("ignores edges that reference unknown node ids", () => {
    const a = node("A", "A", 0);
    const b = node("B", "B", 1);
    const data = mapData(
      [a, b],
      [edge("A", "B"), edge("ghost", "B"), edge("A", "missing")],
    );
    const chain = buildPrereqChain(b, data);
    expect(chain.map((n) => n.id)).toEqual(["A"]);
  });
});
