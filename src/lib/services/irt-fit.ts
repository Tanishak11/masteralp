/**
 * Phase 9 — nightly per-item IRT calibration.
 *
 * For every Question that has accumulated at least
 * IRT_MIN_RESPONSES_FOR_CALIBRATION usable responses, fits (a, b) via
 * `mle2pl` over (θ_student, isCorrect) pairs. The student's θ for a
 * given response is recovered from `KnowledgeState.history` when
 * possible (the BKT pBefore at the time of that response); falls back
 * to the student's current pKnown for the concept when the history
 * window has rolled past the response.
 *
 * The lookup degrades gracefully — items below the floor stay
 * un-calibrated, callers fall back to canned priors keyed off
 * `difficulty`. See `irtParamsForQuestionRow` in adaptive-test.ts.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  IRT_MIN_RESPONSES_FOR_CALIBRATION,
  mle2pl,
  pKnownToTheta,
  type CalibrationDatum,
} from "./irt";

export type NightlyIRTSummary = {
  questionsConsidered: number;
  questionsCalibrated: number;
  questionsBelowFloor: number;
  failed: number;
  durationMs: number;
};

type HistoryEntry = { responseId: string | null; pBefore: number };

export async function runNightlyIRTCalibrate(): Promise<NightlyIRTSummary> {
  const started = Date.now();
  const questions = await db.question.findMany({
    select: { id: true },
    // No filter — we re-fit every eligible question every night. The
    // sample-floor check happens after we count usable responses.
  });

  let questionsCalibrated = 0;
  let questionsBelowFloor = 0;
  let failed = 0;

  for (const q of questions) {
    try {
      const data = await gatherCalibrationData(q.id);
      if (data.length < IRT_MIN_RESPONSES_FOR_CALIBRATION) {
        questionsBelowFloor++;
        // Keep the response count fresh for the floor-check on read,
        // but don't disturb the (a, b) — they remain null until the
        // floor is crossed.
        await db.question.update({
          where: { id: q.id },
          data: { irtCalibrationN: data.length },
        });
        continue;
      }
      const fit = mle2pl(data);
      await db.question.update({
        where: { id: q.id },
        data: {
          irtDifficulty: fit.b,
          irtDiscrimination: fit.a,
          irtCalibrationN: data.length,
          lastCalibratedAt: new Date(),
        },
      });
      questionsCalibrated++;
    } catch (err) {
      failed++;
      logger.warn("[irt-fit] question failed", {
        questionId: q.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    questionsConsidered: questions.length,
    questionsCalibrated,
    questionsBelowFloor,
    failed,
    durationMs: Date.now() - started,
  };
}

async function gatherCalibrationData(
  questionId: string,
): Promise<CalibrationDatum[]> {
  const conceptLinks = await db.questionConcept.findMany({
    where: { questionId },
    select: { conceptId: true },
  });
  if (conceptLinks.length === 0) return [];
  const conceptIds = conceptLinks.map((c) => c.conceptId);

  const responses = await db.attemptResponse.findMany({
    where: { questionId, isCorrect: { not: null } },
    select: {
      id: true,
      isCorrect: true,
      attempt: { select: { studentId: true } },
    },
  });
  if (responses.length === 0) return [];

  const studentIds = Array.from(
    new Set(responses.map((r) => r.attempt.studentId)),
  );
  const ksRows = await db.knowledgeState.findMany({
    where: {
      studentId: { in: studentIds },
      conceptId: { in: conceptIds },
    },
    select: {
      studentId: true,
      conceptId: true,
      pKnown: true,
      history: true,
    },
  });

  const ksByKey = new Map<
    string,
    { pKnown: number; history: HistoryEntry[] }
  >();
  for (const ks of ksRows) {
    const history = Array.isArray(ks.history)
      ? (ks.history as unknown as HistoryEntry[])
      : [];
    ksByKey.set(`${ks.studentId}|${ks.conceptId}`, {
      pKnown: ks.pKnown,
      history,
    });
  }

  const data: CalibrationDatum[] = [];
  for (const r of responses) {
    let theta: number | null = null;
    for (const cid of conceptIds) {
      const ks = ksByKey.get(`${r.attempt.studentId}|${cid}`);
      if (!ks) continue;
      const entry = ks.history.find((h) => h.responseId === r.id);
      const p = entry ? entry.pBefore : ks.pKnown;
      theta = pKnownToTheta(p);
      break;
    }
    if (theta !== null) {
      data.push({ theta, isCorrect: r.isCorrect! });
    }
  }
  return data;
}
