/**
 * interleaving.ts
 *
 * Cross-topic question selection engine for the MIXED_CHALLENGE phase.
 *
 * Given a primary topic the student is currently learning, selects
 * interleaving candidates from three sources:
 *
 *   1. Same-parent siblings — topics sharing a parent in the concept graph
 *   2. Confusion pairs — concepts the student frequently confuses
 *   3. Prerequisite neighbors — immediate prerequisite/dependent concepts
 *
 * Interleaving improves comparison, retrieval, and transfer. Students
 * naturally prefer blocked practice, but research shows interleaving
 * produces better learning outcomes — the system provides it by default.
 */

import { db } from "@/lib/db";
import { computeForgettingRisk, type ConceptForgettingRisk } from "@/lib/services/forgetting-risk";

// ─── Types ────────────────────────────────────────────────────────────────

export interface InterleavingCandidate {
  conceptId: string;
  conceptName: string;
  /** Why this concept was selected for interleaving. */
  reason: "sibling" | "confusion_pair" | "prerequisite" | "dependent" | "decaying";
  /** Ranking score — higher = better interleaving candidate. */
  score: number;
  /** Current mastery level (prefer DEVELOPING-PROFICIENT). */
  masteryScore: number;
  /** Current forgetting risk. */
  forgettingRisk: number;
}

// ─── Main Function ────────────────────────────────────────────────────────

/**
 * Select interleaving candidates for a mixed challenge.
 *
 * @param studentId - The student taking the session
 * @param courseId - The course context
 * @param primaryTopicName - The main topic being studied
 * @param maxCandidates - How many interleaving topics to return (default 3)
 */
export async function selectInterleavingCandidates(
  studentId: string,
  courseId: string,
  primaryTopicName: string,
  maxCandidates: number = 3
): Promise<InterleavingCandidate[]> {
  // Fetch all concepts and their relationships in parallel
  const [concepts, masteryRecords, forgettingRisks, errorPatterns, prereqEdges] = await Promise.all([
    db.concept.findMany({
      where: { courseId },
      select: { id: true, name: true, courseId: true, sortOrder: true },
    }),
    db.conceptMastery.findMany({
      where: { studentId, concept: { courseId } },
      select: { conceptId: true, score: true, hasMisconceptions: true },
    }),
    computeForgettingRisk(studentId, courseId),
    getConfusionPairs(studentId, courseId),
    db.conceptPrerequisite.findMany({
      where: { dependent: { courseId } },
      select: { dependentId: true, prerequisiteId: true, strength: true },
    }),
  ]);

  // Build lookup maps
  const riskMap = new Map(forgettingRisks.map((r) => [r.conceptId, r]));
  const conceptMap = new Map(concepts.map((c) => [c.id, c]));
  const masteryMap = new Map(masteryRecords.map((m) => [m.conceptId, m]));

  // Build prerequisite and dependent maps
  const prerequisitesOf = new Map<string, Array<{ prerequisiteId: string; strength: number }>>();
  const dependentsOf = new Map<string, Array<{ dependentId: string; strength: number }>>();
  for (const edge of prereqEdges) {
    const prereqs = prerequisitesOf.get(edge.dependentId) ?? [];
    prereqs.push({ prerequisiteId: edge.prerequisiteId, strength: edge.strength });
    prerequisitesOf.set(edge.dependentId, prereqs);

    const deps = dependentsOf.get(edge.prerequisiteId) ?? [];
    deps.push({ dependentId: edge.dependentId, strength: edge.strength });
    dependentsOf.set(edge.prerequisiteId, deps);
  }

  // Find the primary concept
  const primaryConcept = concepts.find(
    (c) => c.name.toLowerCase() === primaryTopicName.toLowerCase()
  );

  if (!primaryConcept) {
    // Fallback: return top decaying concepts as interleaving targets
    return forgettingRisks
      .filter((r) => r.masteryScore >= 30 && r.masteryScore < 85)
      .slice(0, maxCandidates)
      .map((r) => ({
        conceptId: r.conceptId,
        conceptName: r.conceptName,
        reason: "decaying" as const,
        score: r.risk * 50,
        masteryScore: r.masteryScore,
        forgettingRisk: r.risk,
      }));
  }

  const candidates: InterleavingCandidate[] = [];
  const seen = new Set<string>([primaryConcept.id]);

  // ── 1. Prerequisite neighbors ─────────────────────────────────────
  const primaryPrereqs = prerequisitesOf.get(primaryConcept.id) ?? [];
  for (const prereq of primaryPrereqs) {
    if (seen.has(prereq.prerequisiteId)) continue;
    seen.add(prereq.prerequisiteId);

    const concept = conceptMap.get(prereq.prerequisiteId);
    if (!concept) continue;

    const mastery = masteryMap.get(concept.id)?.score ?? 0;
    const risk = riskMap.get(concept.id);

    if (mastery >= 20) {
      candidates.push({
        conceptId: concept.id,
        conceptName: concept.name,
        reason: "prerequisite",
        score: scoreCandidate(mastery, risk?.risk ?? 0, prereq.strength),
        masteryScore: mastery,
        forgettingRisk: risk?.risk ?? 0,
      });
    }
  }

  // ── 2. Dependent concepts ─────────────────────────────────────────
  const primaryDependents = dependentsOf.get(primaryConcept.id) ?? [];
  for (const dep of primaryDependents) {
    if (seen.has(dep.dependentId)) continue;
    seen.add(dep.dependentId);

    const concept = conceptMap.get(dep.dependentId);
    if (!concept) continue;

    const mastery = masteryMap.get(concept.id)?.score ?? 0;
    const risk = riskMap.get(concept.id);

    if (mastery >= 20) {
      candidates.push({
        conceptId: concept.id,
        conceptName: concept.name,
        reason: "dependent",
        score: scoreCandidate(mastery, risk?.risk ?? 0, dep.strength) * 0.8,
        masteryScore: mastery,
        forgettingRisk: risk?.risk ?? 0,
      });
    }
  }

  // ── 3. Same-parent siblings ───────────────────────────────────────
  const primaryPrereqIds = new Set(primaryPrereqs.map((p) => p.prerequisiteId));

  for (const concept of concepts) {
    if (seen.has(concept.id)) continue;

    const conceptPrereqs = prerequisitesOf.get(concept.id) ?? [];
    const sharedPrereqs = conceptPrereqs.filter((p) =>
      primaryPrereqIds.has(p.prerequisiteId)
    );

    if (sharedPrereqs.length > 0) {
      seen.add(concept.id);
      const mastery = masteryMap.get(concept.id)?.score ?? 0;
      const risk = riskMap.get(concept.id);

      if (mastery >= 20) {
        candidates.push({
          conceptId: concept.id,
          conceptName: concept.name,
          reason: "sibling",
          score: scoreCandidate(mastery, risk?.risk ?? 0, 0.5) * sharedPrereqs.length,
          masteryScore: mastery,
          forgettingRisk: risk?.risk ?? 0,
        });
      }
    }
  }

  // ── 4. Confusion pairs ────────────────────────────────────────────
  const confusedWith = errorPatterns.get(primaryConcept.id) ?? [];
  for (const confusedConceptId of confusedWith) {
    if (seen.has(confusedConceptId)) continue;
    seen.add(confusedConceptId);

    const concept = conceptMap.get(confusedConceptId);
    if (!concept) continue;

    const mastery = masteryMap.get(concept.id)?.score ?? 0;
    const risk = riskMap.get(concept.id);

    candidates.push({
      conceptId: concept.id,
      conceptName: concept.name,
      reason: "confusion_pair",
      score: scoreCandidate(mastery, risk?.risk ?? 0, 0.8) * 1.5, // Boost confusion pairs
      masteryScore: mastery,
      forgettingRisk: risk?.risk ?? 0,
    });
  }

  // Sort by score and return top candidates
  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCandidates);
}

// ─── Scoring ──────────────────────────────────────────────────────────────

/**
 * Score an interleaving candidate. Prefers concepts that are:
 * - DEVELOPING to PROFICIENT mastery (30-85) — not too easy, not too hard
 * - Moderately decaying — reviewing strengthens them
 * - Strongly related to primary concept
 */
function scoreCandidate(
  mastery: number,
  forgettingRisk: number,
  relationStrength: number
): number {
  // Mastery sweet spot: peak at ~55 (DEVELOPING), drops off at extremes
  const masteryFit =
    mastery < 20
      ? 0.2
      : mastery < 40
        ? 0.6
        : mastery < 70
          ? 1.0
          : mastery < 85
            ? 0.7
            : 0.3;

  // Moderate forgetting risk is ideal — not totally forgotten, not fresh
  const riskFit =
    forgettingRisk < 0.2
      ? 0.3  // too fresh, not useful to interleave
      : forgettingRisk < 0.5
        ? 0.8
        : forgettingRisk < 0.8
          ? 1.0  // sweet spot: needs reinforcement
          : 0.6; // too forgotten, may frustrate

  return masteryFit * 40 + riskFit * 35 + relationStrength * 25;
}

// ─── Confusion Pair Detection ─────────────────────────────────────────────

/**
 * Detect confusion pairs from error patterns.
 *
 * Looks at recent practice responses where the student answered incorrectly
 * on questions tagged to concept A but selected answers that match concept B.
 * Returns a map of conceptId → [confused concept IDs].
 */
async function getConfusionPairs(
  studentId: string,
  courseId: string
): Promise<Map<string, string[]>> {
  // Find recent incorrect responses with error tags suggesting confusion
  const recentErrors = await db.practiceResponse.findMany({
    where: {
      studentId,
      courseId,
      isCorrect: false,
      errorType: { in: ["CONCEPTUAL", "TERMINOLOGY"] },
      createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
    },
    select: {
      conceptName: true,
      errorTag: true,
    },
    take: 100,
    orderBy: { createdAt: "desc" },
  });

  // Build concept name → ID lookup
  const conceptNameToId = new Map(
    (await db.concept.findMany({
      where: { courseId },
      select: { id: true, name: true },
    })).map((c) => [c.name.toLowerCase(), c.id])
  );

  const confusionMap = new Map<string, string[]>();

  for (const error of recentErrors) {
    if (!error.conceptName || !error.errorTag) continue;
    const conceptId = conceptNameToId.get(error.conceptName.toLowerCase());
    if (!conceptId) continue;

    // errorTag format: "confused_with:<conceptName>" or similar
    const match = error.errorTag.match(/confused_with:(.+)/);
    if (match) {
      const confusedId = conceptNameToId.get(match[1].toLowerCase());
      if (confusedId) {
        const existing = confusionMap.get(conceptId) ?? [];
        if (!existing.includes(confusedId)) {
          existing.push(confusedId);
          confusionMap.set(conceptId, existing);
        }
      }
    }
  }

  return confusionMap;
}
