/**
 * Phase 8 — nightly cohort BKT param fit.
 *
 * Lives in `src/lib/services/` so both the cron route
 * (`/api/cron/bkt-fit`) and the ad-hoc CLI wrapper
 * (`scripts/jobs/nightly-bkt-fit.ts`) can import it. The pure math is in
 * `./bkt.ts`; this file is the DB orchestration layer around it.
 *
 * Per concept: load every AttemptResponse touching the concept, group by
 * student into chronologically-ordered correctness sequences, run EM. If
 * the cohort has fewer than COHORT_FIT_MIN_RESPONSES total responses we
 * skip — the fit would be unreliable and the defaults are a better
 * prior. Errors at the per-concept level are logged and swallowed so one
 * misconfigured concept can't block the rest.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  COHORT_FIT_MIN_RESPONSES,
  fitCohortParams,
  type BKTParams,
} from "./bkt";

export type NightlyBKTFitSummary = {
  cohortsConsidered: number;
  cohortsFit: number;
  cohortsBelowFloor: number;
  totalResponses: number;
  failed: number;
  durationMs: number;
};

export async function runNightlyBKTFit(): Promise<NightlyBKTFitSummary> {
  const started = Date.now();
  const concepts = await db.concept.findMany({
    select: { id: true, courseId: true },
  });

  let cohortsFit = 0;
  let cohortsBelowFloor = 0;
  let totalResponses = 0;
  let failed = 0;

  for (const concept of concepts) {
    try {
      const responses = await db.attemptResponse.findMany({
        where: {
          isCorrect: { not: null },
          question: { concepts: { some: { conceptId: concept.id } } },
        },
        select: {
          isCorrect: true,
          attempt: {
            select: { studentId: true, submittedAt: true },
          },
        },
        orderBy: { attempt: { submittedAt: "asc" } },
      });

      if (responses.length < COHORT_FIT_MIN_RESPONSES) {
        cohortsBelowFloor++;
        continue;
      }

      const byStudent = new Map<string, boolean[]>();
      for (const r of responses) {
        const sid = r.attempt.studentId;
        const seq = byStudent.get(sid) ?? [];
        seq.push(r.isCorrect!);
        byStudent.set(sid, seq);
      }
      const sequences = Array.from(byStudent.values()).filter(
        (s) => s.length > 0,
      );
      const fit = fitCohortParams(sequences);
      totalResponses += fit.responseCount;

      await persistFit(concept.courseId, concept.id, fit.params, fit.responseCount);
      cohortsFit++;
    } catch (err) {
      failed++;
      logger.warn("[bkt-fit] concept failed", {
        conceptId: concept.id,
        courseId: concept.courseId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    cohortsConsidered: concepts.length,
    cohortsFit,
    cohortsBelowFloor,
    totalResponses,
    failed,
    durationMs: Date.now() - started,
  };
}

async function persistFit(
  courseId: string,
  conceptId: string,
  params: BKTParams,
  fitN: number,
): Promise<void> {
  await db.cohortBKTParams.upsert({
    where: { courseId_conceptId: { courseId, conceptId } },
    update: {
      pInit: params.pInit,
      pSlip: params.pSlip,
      pGuess: params.pGuess,
      pTransit: params.pTransit,
      fittedAt: new Date(),
      fitN,
    },
    create: {
      courseId,
      conceptId,
      pInit: params.pInit,
      pSlip: params.pSlip,
      pGuess: params.pGuess,
      pTransit: params.pTransit,
      fittedAt: new Date(),
      fitN,
    },
  });
}
