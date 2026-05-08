/**
 * Phase 24 — Bootstrap Council runner.
 *
 * Orchestrates the cold-start trio (Curriculum Architect → Misconception
 * Hypothesizer → Question Composer) plus the existing Critic, returning
 * a structured proposal for the professor's review queue. Nothing is
 * persisted to the live `Concept`/`Question` tables; the proposal lives
 * in a `LearningEvent` (`BOOTSTRAP_PROPOSED`) until the professor
 * approves it.
 *
 * Trigger surfaces:
 *   - POST /api/professor/courses/[courseId]/bootstrap (manual)
 *   - LearningEvent.SYLLABUS_PARSE_COMPLETED (auto, after first material)
 *   - Phase 25 coverage-gap cron (top-off thin difficulty cells)
 *
 * Cost guard: the per-concept fan-out is heavy (Hypothesizer + Composer
 * + Critic-per-candidate). MAX_CONCEPTS_FLESHED caps the run; the
 * remaining proposed concepts are returned as concept-only (no
 * misconceptions, no questions) and the cron picks them up later.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import {
  curriculumArchitectAgent,
  misconceptionHypothesizerAgent,
  questionComposerColdstartAgent,
  criticAgent,
  type CurriculumArchitectOutput,
  type MisconceptionHypothesizerOutput,
  type QuestionComposerColdstartOutput,
} from "@/lib/agents/definitions/council";
import { logEvent } from "@/lib/services/events";

const MAX_CONCEPTS_FLESHED = 8;
const QUESTIONS_PER_CONCEPT_TARGET = 3;
const SYLLABUS_TEXT_CAP = 20_000;

export type BootstrapProposal = {
  courseId: string;
  proposedConcepts: CurriculumArchitectOutput["proposedConcepts"];
  newPrerequisiteEdges: CurriculumArchitectOutput["newPrerequisiteEdges"];
  perConceptDetails: Array<{
    conceptName: string;
    misconceptions: MisconceptionHypothesizerOutput["seedMisconceptions"];
    /// Each candidate carries a Critic verdict so the review UI can
    /// surface "auto-approved", "needs eyes", "rejected" without
    /// re-running the model.
    questionCandidates: Array<
      QuestionComposerColdstartOutput["candidates"][number] & {
        criticVerdict: "approve" | "revise" | "reject";
        criticConfidence: number;
        criticSummary: string;
      }
    >;
  }>;
  rationale: string;
  warnings: string[];
  generatedAt: string;
};

export async function runBootstrapForCourse(args: {
  courseId: string;
  /// User initiating the bootstrap (professor or system). Used as the
  /// agent context's studentId for AgentTrace attribution.
  triggerUserId: string;
}): Promise<BootstrapProposal> {
  const course = await db.course.findUnique({
    where: { id: args.courseId },
    select: {
      id: true,
      title: true,
      code: true,
      universityId: true,
      syllabus: { select: { sourceRawText: true } },
      concepts: { select: { name: true } },
    },
  });
  if (!course) throw new Error(`Course not found: ${args.courseId}`);

  const warnings: string[] = [];
  const level = inferLevelFromCode(course.code);

  let syllabusText = course.syllabus?.sourceRawText ?? "";
  if (!syllabusText) {
    // Fall back to the first uploaded material's extracted text.
    const firstMaterial = await db.material.findFirst({
      where: { courseId: args.courseId, processingStatus: "READY" },
      select: { extractedText: true, originalFileName: true },
      orderBy: { createdAt: "asc" },
    });
    syllabusText = (firstMaterial?.extractedText ?? "").slice(0, SYLLABUS_TEXT_CAP);
    if (firstMaterial) {
      warnings.push(
        `No syllabus parsed; using first material '${firstMaterial.originalFileName}' as the architect's source.`,
      );
    }
  } else {
    syllabusText = syllabusText.slice(0, SYLLABUS_TEXT_CAP);
  }

  if (!syllabusText) {
    throw new Error(
      "Bootstrap requires a syllabus or at least one ready material on the course.",
    );
  }

  const ctx = {
    studentId: args.triggerUserId,
    courseId: args.courseId,
    universityId: course.universityId,
  };

  // 1. Curriculum Architect — proposed concepts + prereq edges.
  const archResult = await councilCall({
    agent: curriculumArchitectAgent,
    ctx,
    input: {
      courseId: args.courseId,
      courseTitle: course.title,
      level,
      syllabusText,
      existingConceptNames: course.concepts.map((c) => c.name),
    },
  });

  // 2. Per-concept fan-out (capped). Surviving concepts are flagged for
  //    review; failures are downgraded to concept-only with a warning.
  const fleshOut = archResult.output.proposedConcepts.slice(0, MAX_CONCEPTS_FLESHED);
  if (archResult.output.proposedConcepts.length > MAX_CONCEPTS_FLESHED) {
    warnings.push(
      `Architect proposed ${archResult.output.proposedConcepts.length} concepts; only the first ${MAX_CONCEPTS_FLESHED} were fleshed out with misconceptions and questions.`,
    );
  }

  const perConceptDetails: BootstrapProposal["perConceptDetails"] = [];
  for (const concept of fleshOut) {
    try {
      const targetDifficulties = pickDifficultySpread(
        concept.estDifficulty,
        QUESTIONS_PER_CONCEPT_TARGET,
      );

      const [hypoResult, composerResult] = await Promise.all([
        councilCall({
          agent: misconceptionHypothesizerAgent,
          ctx,
          input: {
            // Use the proposed name as the conceptId stand-in; the runner
            // re-keys these to real ids once the professor approves.
            conceptId: `proposed:${concept.name}`,
            conceptName: concept.name,
            conceptDefinition: concept.derivedFromHeader,
            level,
          },
        }),
        councilCall({
          agent: questionComposerColdstartAgent,
          ctx,
          input: {
            conceptId: `proposed:${concept.name}`,
            conceptName: concept.name,
            conceptDefinition: concept.derivedFromHeader,
            prereqNames: concept.prereqNames,
            targetDifficulties,
            sparseMaterials: !course.syllabus?.sourceRawText,
          },
        }),
      ]);

      // 3. Critic pass on every composer candidate.
      const reviewed = await Promise.all(
        composerResult.output.candidates.map(async (cand) => {
          try {
            const verdict = await councilCall({
              agent: criticAgent,
              ctx,
              input: {
                artifact: {
                  kind: "question" as const,
                  questionText: cand.questionText,
                  questionType: "MULTIPLE_CHOICE" as const,
                  options: cand.options,
                  answerKey: {
                    kind: "index" as const,
                    value: cand.answerIndex,
                  },
                  rubric: cand.rubric,
                },
                conceptId: null,
                conceptName: concept.name,
              },
            });
            return {
              ...cand,
              criticVerdict: verdict.output.verdict,
              criticConfidence: verdict.output.confidence,
              criticSummary: verdict.output.summary,
            };
          } catch (err) {
            logger.warn("[bootstrap] Critic failed; passing candidate as un-reviewed", {
              conceptName: concept.name,
              error: err instanceof Error ? err.message : String(err),
            });
            return {
              ...cand,
              criticVerdict: "revise" as const,
              criticConfidence: 0,
              criticSummary: "Critic call failed; needs human review.",
            };
          }
        }),
      );

      perConceptDetails.push({
        conceptName: concept.name,
        misconceptions: hypoResult.output.seedMisconceptions,
        questionCandidates: reviewed,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      warnings.push(
        `Failed to flesh out concept '${concept.name}': ${message}. Concept skeleton is preserved.`,
      );
      logger.warn("[bootstrap] per-concept fan-out failed", {
        conceptName: concept.name,
        error: message,
      });
    }
  }

  const proposal: BootstrapProposal = {
    courseId: args.courseId,
    proposedConcepts: archResult.output.proposedConcepts,
    newPrerequisiteEdges: archResult.output.newPrerequisiteEdges,
    perConceptDetails,
    rationale: archResult.output.rationale,
    warnings,
    generatedAt: new Date().toISOString(),
  };

  // Surface for /ops + the eventual review queue (Phase 25). Best-effort.
  await logEvent({
    type: "BOOTSTRAP_PROPOSED",
    userId: args.triggerUserId,
    courseId: args.courseId,
    payload: {
      proposedConceptCount: proposal.proposedConcepts.length,
      fleshedConceptCount: perConceptDetails.length,
      questionCandidateCount: perConceptDetails.reduce(
        (sum, d) => sum + d.questionCandidates.length,
        0,
      ),
      misconceptionCount: perConceptDetails.reduce(
        (sum, d) => sum + d.misconceptions.length,
        0,
      ),
      warnings,
    },
  });

  return proposal;
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function inferLevelFromCode(code: string): "introductory" | "intermediate" | "advanced" {
  // SJSU/Stanford-style course codes: CS 47 → 47 → introductory.
  // Treat 100s+ as intermediate, 300s+ as advanced.
  const num = parseInt(code.replace(/\D/g, ""), 10);
  if (Number.isFinite(num)) {
    if (num >= 300) return "advanced";
    if (num >= 100) return "intermediate";
  }
  return "introductory";
}

function pickDifficultySpread(center: number, count: number): number[] {
  if (count <= 1) return [center];
  if (count === 2) return [center - 0.5, center + 0.5];
  return [center - 0.7, center, center + 0.7];
}
