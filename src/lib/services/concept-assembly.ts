/**
 * concept-assembly.ts
 *
 * Assembles a concept list from EXISTING material intelligence in the DB.
 * Zero LLM calls — pure database reads + in-memory assembly.
 *
 * Sources (in priority order):
 *   1. MaterialConceptEntry — extracted concepts with definitions
 *   2. MaterialInsight.likelyTestablePoints — testability signals
 *   3. MaterialInsight.keyTakeaways — important points
 *   4. MaterialInsight.factsAndFormulas — formulas and facts
 *   5. MaterialTopicEntry — coverage verification
 *
 * This replaces the raw-chunk extraction approach in assessable-units.ts
 * for the concept-first assessment generation path.
 */

import { db } from "@/lib/db";
import type { ProfessorGuidance } from "@/lib/services/assessment-generation";

// ─── Types ────────────────────────────────────────────────────────────────

export type ConceptCategory =
  | "definition"
  | "formula"
  | "fact"
  | "principle"
  | "process"
  | "vocabulary"
  | "framework";

export interface AssembledConcept {
  id: string;
  name: string;
  definition: string;
  category: ConceptCategory;
  importance: "HIGH" | "MEDIUM" | "LOW";
  sourceTopics: string[];
  sourceChunkIds: string[];
  sourceMaterialIds: string[];
  isTestable: boolean;
  testableRationale?: string;
  cognitiveLevel: "RECALL" | "UNDERSTAND" | "APPLY" | "ANALYZE" | "EVALUATE";
  suggestedDifficulty: "EASY" | "MEDIUM" | "HARD";
  commonMisconception?: string;
  /** Professor toggles this in the preview step. Default true. */
  included: boolean;
}

export interface ConceptAssemblyResult {
  concepts: AssembledConcept[];
  coverageReport: {
    topicsRepresented: string[];
    topicsMissing: string[];
    totalFromConceptEntries: number;
    totalFromTestablePoints: number;
    totalFromKeyTakeaways: number;
    totalFromFacts: number;
    deduplicatedTotal: number;
  };
  warnings: string[];
}

// ─── Main Function ────────────────────────────────────────────────────────

export async function assembleConceptsFromIntelligence(
  materialIds: string[],
  courseId: string,
  guidance: ProfessorGuidance,
): Promise<ConceptAssemblyResult> {
  if (materialIds.length === 0) {
    return {
      concepts: [],
      coverageReport: {
        topicsRepresented: [],
        topicsMissing: [],
        totalFromConceptEntries: 0,
        totalFromTestablePoints: 0,
        totalFromKeyTakeaways: 0,
        totalFromFacts: 0,
        deduplicatedTotal: 0,
      },
      warnings: ["No materials provided."],
    };
  }

  // Fetch all intelligence sources in parallel
  const [conceptEntries, insights, topicEntries] = await Promise.all([
    db.materialConceptEntry.findMany({
      where: { materialId: { in: materialIds } },
      select: {
        name: true,
        definition: true,
        category: true,
        relatedTopics: true,
        sourceChunks: true,
        materialId: true,
      },
    }),
    db.materialInsight.findMany({
      where: { materialId: { in: materialIds } },
      select: {
        materialId: true,
        keyTakeaways: true,
        likelyTestablePoints: true,
        factsAndFormulas: true,
      },
    }),
    db.materialTopicEntry.findMany({
      where: { materialId: { in: materialIds } },
      select: {
        name: true,
        importance: true,
        materialId: true,
      },
    }),
  ]);

  const warnings: string[] = [];
  const conceptMap = new Map<string, AssembledConcept>();
  let nextId = 0;

  let countFromEntries = 0;
  let countFromTestable = 0;
  let countFromTakeaways = 0;
  let countFromFacts = 0;

  // ── Source 1: MaterialConceptEntry ──────────────────────────────────
  for (const entry of conceptEntries) {
    if (!entry.name || !entry.definition) continue;

    const key = normalize(entry.name);
    if (conceptMap.has(key)) {
      // Merge: keep longer definition, union sources
      const existing = conceptMap.get(key)!;
      if (entry.definition.length > existing.definition.length) {
        existing.definition = entry.definition;
      }
      if (!existing.sourceMaterialIds.includes(entry.materialId)) {
        existing.sourceMaterialIds.push(entry.materialId);
      }
      const chunks = parseJsonArray(entry.sourceChunks).map(String);
      for (const c of chunks) {
        if (!existing.sourceChunkIds.includes(c)) existing.sourceChunkIds.push(c);
      }
      continue;
    }

    const category = parseCategory(entry.category);
    const topics = parseJsonArray(entry.relatedTopics).map(String);
    const chunks = parseJsonArray(entry.sourceChunks).map(String);

    conceptMap.set(key, {
      id: `c${nextId++}`,
      name: entry.name,
      definition: entry.definition,
      category,
      importance: "MEDIUM",
      sourceTopics: topics,
      sourceChunkIds: chunks,
      sourceMaterialIds: [entry.materialId],
      isTestable: false,
      cognitiveLevel: defaultCognitive(category),
      suggestedDifficulty: defaultDifficulty(category),
      included: true,
    });
    countFromEntries++;
  }

  // ── Source 2: likelyTestablePoints ──────────────────────────────────
  for (const insight of insights) {
    const points = parseJsonArray(insight.likelyTestablePoints).map(String);
    for (const point of points) {
      if (point.length < 10) continue;

      // Try to match to existing concept
      const matched = fuzzyMatch(point, conceptMap);
      if (matched) {
        matched.isTestable = true;
        matched.testableRationale = point;
        if (matched.importance !== "HIGH") matched.importance = "HIGH";
        continue;
      }

      // Create new concept from testable point
      const key = normalize(point.slice(0, 60));
      if (conceptMap.has(key)) continue;

      conceptMap.set(key, {
        id: `c${nextId++}`,
        name: extractConceptName(point),
        definition: point,
        category: "fact",
        importance: "HIGH",
        sourceTopics: [],
        sourceChunkIds: [],
        sourceMaterialIds: [insight.materialId],
        isTestable: true,
        testableRationale: point,
        cognitiveLevel: "UNDERSTAND",
        suggestedDifficulty: "MEDIUM",
        included: true,
      });
      countFromTestable++;
    }
  }

  // ── Source 3: keyTakeaways ──────────────────────────────────────────
  for (const insight of insights) {
    const takeaways = parseJsonArray(insight.keyTakeaways).map(String);
    for (const takeaway of takeaways) {
      if (takeaway.length < 10) continue;

      const matched = fuzzyMatch(takeaway, conceptMap);
      if (matched) continue; // Already covered

      const key = normalize(takeaway.slice(0, 60));
      if (conceptMap.has(key)) continue;

      conceptMap.set(key, {
        id: `c${nextId++}`,
        name: extractConceptName(takeaway),
        definition: takeaway,
        category: "principle",
        importance: "MEDIUM",
        sourceTopics: [],
        sourceChunkIds: [],
        sourceMaterialIds: [insight.materialId],
        isTestable: false,
        cognitiveLevel: "ANALYZE",
        suggestedDifficulty: "MEDIUM",
        included: true,
      });
      countFromTakeaways++;
    }
  }

  // ── Source 4: factsAndFormulas ──────────────────────────────────────
  for (const insight of insights) {
    const facts = parseJsonArray(insight.factsAndFormulas).map(String);
    for (const fact of facts) {
      if (fact.length < 10) continue;

      const matched = fuzzyMatch(fact, conceptMap);
      if (matched) continue;

      const key = normalize(fact.slice(0, 60));
      if (conceptMap.has(key)) continue;

      const isFormula = /[=+\-*/^∑∫√]/.test(fact);

      conceptMap.set(key, {
        id: `c${nextId++}`,
        name: extractConceptName(fact),
        definition: fact,
        category: isFormula ? "formula" : "fact",
        importance: "MEDIUM",
        sourceTopics: [],
        sourceChunkIds: [],
        sourceMaterialIds: [insight.materialId],
        isTestable: false,
        cognitiveLevel: isFormula ? "APPLY" : "UNDERSTAND",
        suggestedDifficulty: isFormula ? "MEDIUM" : "EASY",
        included: true,
      });
      countFromFacts++;
    }
  }

  // ── Source 5: Topic coverage verification ───────────────────────────
  const allTopicNames = [...new Set(topicEntries.map((t) => t.name))];
  const highMedTopics = topicEntries
    .filter((t) => t.importance === "HIGH" || t.importance === "MEDIUM")
    .map((t) => t.name);
  const coveredTopics = new Set<string>();

  for (const concept of conceptMap.values()) {
    for (const topic of concept.sourceTopics) {
      coveredTopics.add(topic.toLowerCase());
    }
    // Also check if concept name overlaps with a topic name
    for (const topicName of allTopicNames) {
      if (concept.name.toLowerCase().includes(topicName.toLowerCase()) ||
          topicName.toLowerCase().includes(concept.name.toLowerCase())) {
        coveredTopics.add(topicName.toLowerCase());
      }
    }
  }

  const topicsRepresented = allTopicNames.filter((t) =>
    coveredTopics.has(t.toLowerCase()),
  );
  const topicsMissing = highMedTopics.filter(
    (t) => !coveredTopics.has(t.toLowerCase()),
  );

  if (topicsMissing.length > 0) {
    warnings.push(
      `${topicsMissing.length} important topic(s) have no matching concepts: ${topicsMissing.join(", ")}`,
    );
  }

  // ── Apply excluded topics ──────────────────────────────────────────
  if (guidance.excludedTopics) {
    const excluded = guidance.excludedTopics
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    for (const [key, concept] of conceptMap) {
      const nameLC = concept.name.toLowerCase();
      const topicsLC = concept.sourceTopics.map((t) => t.toLowerCase());
      if (
        excluded.some(
          (ex) =>
            nameLC.includes(ex) || topicsLC.some((t) => t.includes(ex)),
        )
      ) {
        conceptMap.delete(key);
      }
    }
  }

  // ── Boost testable + HIGH importance concepts ──────────────────────
  for (const concept of conceptMap.values()) {
    if (concept.isTestable && concept.importance === "HIGH") {
      // Bump difficulty one level
      if (concept.suggestedDifficulty === "EASY") {
        concept.suggestedDifficulty = "MEDIUM";
        concept.cognitiveLevel = "APPLY";
      } else if (concept.suggestedDifficulty === "MEDIUM") {
        concept.suggestedDifficulty = "HARD";
        concept.cognitiveLevel = "EVALUATE";
      }
    }
  }

  // ── Sort: HIGH testable first, then HIGH, then MEDIUM, then LOW ────
  const concepts = [...conceptMap.values()].sort((a, b) => {
    const scoreA = (a.isTestable ? 100 : 0) + importanceScore(a.importance);
    const scoreB = (b.isTestable ? 100 : 0) + importanceScore(b.importance);
    return scoreB - scoreA;
  });

  if (concepts.length === 0) {
    warnings.push(
      "No concepts found in material intelligence. The system will fall back to chunk-based extraction.",
    );
  }

  return {
    concepts,
    coverageReport: {
      topicsRepresented,
      topicsMissing,
      totalFromConceptEntries: countFromEntries,
      totalFromTestablePoints: countFromTestable,
      totalFromKeyTakeaways: countFromTakeaways,
      totalFromFacts: countFromFacts,
      deduplicatedTotal: concepts.length,
    },
    warnings,
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function parseJsonArray(json: unknown): unknown[] {
  if (Array.isArray(json)) return json;
  if (typeof json === "string") {
    try {
      const parsed = JSON.parse(json);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseCategory(raw: string | null | undefined): ConceptCategory {
  if (!raw) return "definition";
  const lc = raw.toLowerCase();
  if (lc.includes("formula")) return "formula";
  if (lc.includes("process")) return "process";
  if (lc.includes("principle")) return "principle";
  if (lc.includes("framework")) return "framework";
  if (lc.includes("vocabulary") || lc.includes("vocab")) return "vocabulary";
  if (lc.includes("fact")) return "fact";
  return "definition";
}

function defaultCognitive(
  category: ConceptCategory,
): "RECALL" | "UNDERSTAND" | "APPLY" | "ANALYZE" | "EVALUATE" {
  switch (category) {
    case "definition":
    case "vocabulary":
      return "RECALL";
    case "fact":
    case "formula":
      return "UNDERSTAND";
    case "principle":
    case "framework":
      return "ANALYZE";
    case "process":
      return "APPLY";
  }
}

function defaultDifficulty(
  category: ConceptCategory,
): "EASY" | "MEDIUM" | "HARD" {
  switch (category) {
    case "definition":
    case "vocabulary":
      return "EASY";
    case "fact":
    case "formula":
    case "process":
    case "principle":
    case "framework":
      return "MEDIUM";
  }
}

function importanceScore(imp: string): number {
  return imp === "HIGH" ? 30 : imp === "MEDIUM" ? 20 : 10;
}

/** Extract a short concept name from a longer sentence. */
function extractConceptName(text: string): string {
  // Take first clause or first 60 chars
  const firstClause = text.split(/[.;:—–]/).find((s) => s.trim().length > 5);
  const raw = (firstClause ?? text).trim();
  return raw.length > 60 ? raw.slice(0, 57) + "..." : raw;
}

/** Fuzzy-match a text against existing concept names/definitions. */
function fuzzyMatch(
  text: string,
  map: Map<string, AssembledConcept>,
): AssembledConcept | null {
  const textLC = text.toLowerCase();
  for (const concept of map.values()) {
    const nameLC = concept.name.toLowerCase();
    // Direct substring match (either direction)
    if (
      textLC.includes(nameLC) ||
      (nameLC.length > 8 && nameLC.includes(textLC.slice(0, 30)))
    ) {
      return concept;
    }
  }
  return null;
}
