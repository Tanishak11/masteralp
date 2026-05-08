import type { KnowledgeMapData, MapNode } from "@/lib/types/path";

/**
 * Transitive prereq chain — BFS backward from `node` through
 * `data.edges` (which point prerequisite → dependent), collecting
 * every concept that this concept depends on.
 *
 * Sorted foundation-first (lowest `prereqDepth` first); ties broken
 * by label so the rendering is stable across re-builds.
 *
 * Excludes `node` itself. Defensive against cycles via a visited
 * set so a malformed graph won't hang the UI.
 */
export function buildPrereqChain(
  node: MapNode,
  data: KnowledgeMapData,
): MapNode[] {
  const nodeById = new Map(data.nodes.map((n) => [n.id, n]));
  const incomingByTarget = new Map<string, string[]>();
  for (const e of data.edges) {
    const list = incomingByTarget.get(e.targetId) ?? [];
    list.push(e.sourceId);
    incomingByTarget.set(e.targetId, list);
  }

  const visited = new Set<string>([node.id]);
  const queue: string[] = [node.id];
  const chain: MapNode[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const upstream = incomingByTarget.get(id) ?? [];
    for (const u of upstream) {
      if (visited.has(u)) continue;
      visited.add(u);
      const upNode = nodeById.get(u);
      if (upNode) chain.push(upNode);
      queue.push(u);
    }
  }
  chain.sort((a, b) => {
    if (a.prereqDepth !== b.prereqDepth) return a.prereqDepth - b.prereqDepth;
    return a.label.localeCompare(b.label);
  });
  return chain;
}
