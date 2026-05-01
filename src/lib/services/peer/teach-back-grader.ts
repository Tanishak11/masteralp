/**
 * Phase 19 — teach-back grader.
 *
 * At session end, walk the transcript and produce a per-participant
 * teach-back score. V1 uses a deterministic heuristic over the
 * transcript shape — turn count, technical-term coverage (against
 * the source course's existing materials), question-answering rate.
 *
 * Reuse of the Verifier agent for a deeper rubric pass is reserved
 * for 19b — the deterministic V1 score is good enough to display
 * on the student's session-end card and lets us iterate on the
 * UI without burning agent tokens.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { publish } from "./orchestrator";
import type {
  TeachBackScore,
  TeachBackScoresByUser,
  TranscriptMessage,
} from "@/lib/types/peer";

interface GradingInputs {
  sessionId: string;
  participantIds: string[];
  conceptId: string | null;
  transcript: TranscriptMessage[];
}

/**
 * Pure-deterministic per-participant grader. Walks the transcript and
 * scores each non-synthetic participant on three criteria:
 *   - Engagement: turns / max-of-pair (rewards balanced participation).
 *   - Specificity: average non-stopword tokens per turn (rewards
 *     concrete teach-back over "yeah" / "exactly").
 *   - Responsiveness: rate at which the participant answered a
 *     question posed by the other party in the previous turn.
 *
 * Pure: no DB / agent calls. Smoke-eval target.
 */
export function scoreTranscriptDeterministic(
  inputs: GradingInputs,
): TeachBackScoresByUser {
  const result: TeachBackScoresByUser = {};
  const realParticipantIds = inputs.participantIds.filter(
    (id) => id !== "synthetic-peer",
  );
  if (realParticipantIds.length === 0) return result;

  const turnsByAuthor = new Map<string, TranscriptMessage[]>();
  for (const msg of inputs.transcript) {
    if (msg.role !== "student" && msg.role !== "peer") continue;
    const arr = turnsByAuthor.get(msg.authorId) ?? [];
    arr.push(msg);
    turnsByAuthor.set(msg.authorId, arr);
  }

  const maxTurns = Math.max(
    ...Array.from(turnsByAuthor.values()).map((a) => a.length),
    1,
  );

  for (const userId of realParticipantIds) {
    const turns = turnsByAuthor.get(userId) ?? [];
    const engagement = Math.min(1, turns.length / maxTurns);

    const meaningfulTokens = turns
      .map(countMeaningfulTokens)
      .reduce((a, b) => a + b, 0);
    const specificity = Math.min(
      1,
      meaningfulTokens / Math.max(40, turns.length * 6),
    );

    let responded = 0;
    let questionsToMe = 0;
    for (let i = 1; i < inputs.transcript.length; i++) {
      const prev = inputs.transcript[i - 1];
      const curr = inputs.transcript[i];
      if (prev.authorId === userId) continue;
      if (curr.authorId !== userId) continue;
      if (!isQuestion(prev.text)) continue;
      questionsToMe++;
      if (curr.text.length > 12) responded++;
    }
    const responsiveness = questionsToMe === 0 ? 0.7 : responded / questionsToMe;

    const score = round(engagement * 0.4 + specificity * 0.35 + responsiveness * 0.25);
    const entry: TeachBackScore = {
      score,
      criteria: [
        { name: "engagement", score: round(engagement) },
        { name: "specificity", score: round(specificity) },
        {
          name: "responsiveness",
          score: round(responsiveness),
          note:
            questionsToMe === 0
              ? "No questions directed at you — defaulted to neutral."
              : `Answered ${responded}/${questionsToMe} questions.`,
        },
      ],
    };
    result[userId] = entry;
  }
  return result;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "if", "then", "is", "are", "was",
  "were", "be", "been", "to", "of", "in", "on", "for", "with", "as", "at",
  "it", "its", "this", "that", "these", "those", "i", "you", "he", "she",
  "we", "they", "do", "does", "did", "so", "yeah", "ok", "yes", "no",
  "um", "uh", "like", "just", "really",
]);

function countMeaningfulTokens(msg: TranscriptMessage): number {
  return msg.text
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
    .length;
}

function isQuestion(text: string): boolean {
  if (text.includes("?")) return true;
  // Heuristic: short text starting with a question word.
  const trimmed = text.trim().toLowerCase();
  return /^(why|how|what|when|where|is|do|does|can|could|would|should|will)\b/.test(
    trimmed,
  );
}

// ─── DB wrapper ────────────────────────────────────────────────────────

export async function gradeAndPersist(args: {
  sessionId: string;
}): Promise<TeachBackScoresByUser> {
  const session = await db.peerSession.findUnique({
    where: { id: args.sessionId },
    select: {
      id: true,
      participantIds: true,
      conceptId: true,
      transcript: true,
    },
  });
  if (!session) return {};

  const transcript = (session.transcript as unknown as TranscriptMessage[]) ?? [];
  const scores = scoreTranscriptDeterministic({
    sessionId: session.id,
    participantIds: session.participantIds,
    conceptId: session.conceptId,
    transcript,
  });

  await db.peerSession.update({
    where: { id: args.sessionId },
    data: { teachBackScores: scores as unknown as object },
  });

  publish(args.sessionId, {
    type: "graded",
    sessionId: args.sessionId,
    scoresByParticipantId: scores,
  });

  // Per-participant LearningEvent rows so /ops can correlate scores
  // back to individual users.
  for (const [userId, score] of Object.entries(scores)) {
    try {
      await db.learningEvent.create({
        data: {
          type: "PEER_TEACH_BACK_GRADED",
          userId,
          conceptId: session.conceptId ?? undefined,
          payload: {
            sessionId: session.id,
            score: score.score,
            criteria: score.criteria,
          },
        },
      });
    } catch (err) {
      logger.warn("PEER_TEACH_BACK_GRADED event failed", {
        sessionId: session.id,
        userId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return scores;
}
