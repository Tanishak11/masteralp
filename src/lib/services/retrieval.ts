import { db } from "@/lib/db";

export interface RetrievedChunk {
  id: string;
  materialId: string;
  materialTitle: string;
  text: string;
  chunkIndex: number;
  pageNumber: number | null;
  sectionTitle: string | null;
  relevanceScore: number;
}

export interface RetrievalOptions {
  materialIds: string[];
  query?: string;
  topK?: number;
  userId: string;
  allowedUserIds?: string[];
}

export async function retrieveChunks(options: RetrievalOptions): Promise<RetrievedChunk[]> {
  const { materialIds, query, topK = 20, userId, allowedUserIds } = options;

  if (materialIds.length === 0) return [];

  const userFilter = allowedUserIds && allowedUserIds.length > 0
    ? { userId: { in: allowedUserIds } }
    : { userId };

  const materials = await db.material.findMany({
    where: {
      id: { in: materialIds },
      ...userFilter,
      processingStatus: "READY",
    },
    select: { id: true, title: true, userId: true },
  });

  const validIds = materials.map((m) => m.id);
  if (validIds.length === 0) return [];

  const titleMap = new Map(materials.map((m) => [m.id, m.title]));

  const chunks = await db.materialChunk.findMany({
    where: { materialId: { in: validIds } },
    orderBy: [{ materialId: "asc" }, { chunkIndex: "asc" }],
  });

  if (!query) {
    return chunks.slice(0, topK).map((chunk) => ({
      id: chunk.id,
      materialId: chunk.materialId,
      materialTitle: titleMap.get(chunk.materialId) ?? "Unknown",
      text: chunk.text,
      chunkIndex: chunk.chunkIndex,
      pageNumber: chunk.pageNumber,
      sectionTitle: chunk.sectionTitle,
      relevanceScore: 1,
    }));
  }

  const queryTerms = query.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
  if (queryTerms.length === 0) {
    return chunks.slice(0, topK).map((chunk) => ({
      id: chunk.id,
      materialId: chunk.materialId,
      materialTitle: titleMap.get(chunk.materialId) ?? "Unknown",
      text: chunk.text,
      chunkIndex: chunk.chunkIndex,
      pageNumber: chunk.pageNumber,
      sectionTitle: chunk.sectionTitle,
      relevanceScore: 1,
    }));
  }

  const docFrequency = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const chunk of chunks) {
      if (chunk.text.toLowerCase().includes(term)) count++;
    }
    docFrequency.set(term, count);
  }

  const scored = chunks.map((chunk) => {
    const lowerText = chunk.text.toLowerCase();
    const lowerSection = (chunk.sectionTitle ?? "").toLowerCase();
    const textLen = lowerText.length;

    let score = 0;
    for (const term of queryTerms) {
      const escapedTerm = escapeRegex(term);
      const textMatches = (lowerText.match(new RegExp(escapedTerm, "g")) ?? []).length;

      const df = docFrequency.get(term) ?? 1;
      const idf = Math.log(1 + chunks.length / (df + 1));
      const tf = textMatches / (textLen / 100 + 1);

      score += tf * idf;

      if (lowerSection.includes(term)) score += 3 * idf;
    }

    const fullPhrase = query.toLowerCase();
    if (lowerText.includes(fullPhrase)) {
      score += queryTerms.length * 5;
    }

    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score);

  return scored
    .filter((s) => s.score > 0)
    .slice(0, topK)
    .map((s) => ({
      id: s.chunk.id,
      materialId: s.chunk.materialId,
      materialTitle: titleMap.get(s.chunk.materialId) ?? "Unknown",
      text: s.chunk.text,
      chunkIndex: s.chunk.chunkIndex,
      pageNumber: s.chunk.pageNumber,
      sectionTitle: s.chunk.sectionTitle,
      relevanceScore: s.score,
    }));
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildSourceContext(chunks: RetrievedChunk[], maxTokens = 12000): string {
  const parts: string[] = [];
  let tokenCount = 0;

  const byMaterial = new Map<string, RetrievedChunk[]>();
  for (const chunk of chunks) {
    const list = byMaterial.get(chunk.materialId) ?? [];
    list.push(chunk);
    byMaterial.set(chunk.materialId, list);
  }

  for (const [, materialChunks] of byMaterial) {
    const title = materialChunks[0].materialTitle;
    let materialSection = `\n--- SOURCE: ${title} ---\n`;

    for (const chunk of materialChunks) {
      const prefix = chunk.sectionTitle ? `[${chunk.sectionTitle}] ` : "";
      const pageRef = chunk.pageNumber ? ` (page ${chunk.pageNumber})` : "";
      const entry = `${prefix}${chunk.text}${pageRef}\n`;

      const entryTokens = Math.ceil(entry.length / 4);
      if (tokenCount + entryTokens > maxTokens) break;

      materialSection += entry;
      tokenCount += entryTokens;
    }

    parts.push(materialSection);
    if (tokenCount >= maxTokens) break;
  }

  return parts.join("\n");
}

export function analyzeCoverage(
  chunks: RetrievedChunk[],
  topics: string[]
): { level: "HIGH" | "MEDIUM" | "LOW"; coveredTopics: string[]; uncoveredTopics: string[] } {
  if (chunks.length === 0) {
    return { level: "LOW", coveredTopics: [], uncoveredTopics: topics };
  }

  const allText = chunks.map((c) => c.text.toLowerCase()).join(" ");
  const coveredTopics: string[] = [];
  const uncoveredTopics: string[] = [];

  for (const topic of topics) {
    const terms = topic.toLowerCase().split(/\s+/);
    const found = terms.some((t) => t.length > 3 && allText.includes(t));
    if (found) {
      coveredTopics.push(topic);
    } else {
      uncoveredTopics.push(topic);
    }
  }

  const ratio = topics.length > 0 ? coveredTopics.length / topics.length : 0;
  const level = ratio >= 0.8 ? "HIGH" : ratio >= 0.5 ? "MEDIUM" : "LOW";

  return { level, coveredTopics, uncoveredTopics };
}
