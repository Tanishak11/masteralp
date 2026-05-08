/**
 * session-engine-v3 — Phase 10e.6 (Path 100×).
 *
 * The block-driven session engine. Replaces the phase-machine in
 * `session-engine.ts` for new sessions (`StudySession.sessionVersion === 3`).
 * The journey is the source of truth: a session walks the 6 blocks
 * (anchor → teach_back → review → rest → stretch → reflection)
 * sequentially, with adaptive difficulty re-eval inside the doing
 * blocks.
 *
 * Bridged implementation (P10e.6 first cut):
 *   The question-selection / grading / BKT internals continue to flow
 *   through the legacy `session-engine.ts` `answerQuestion` so we
 *   inherit Examiner / Critic / grading / mastery updates without
 *   reimplementing them. This file owns:
 *     - The journey lifecycle (build at start, persist to metadata,
 *       expose via `getSessionStateV3`)
 *     - Block transitions (count questions answered → advance block →
 *       run block-boundary re-baseline)
 *     - Adaptive difficulty re-eval every 3 questions
 *     - The v3-shaped state contract for the orchestrator client
 *
 *   Future phases will incrementally swap each bridge — e.g., replace
 *   the legacy phase-machine question selector with native per-block
 *   pickers — without breaking the orchestrator.
 *
 * Compat:
 *   New sessions: created with sessionVersion=3 by `startSessionV3`.
 *   Legacy sessions (version 1/2): continue using `session-engine.ts`.
 *   `/api/mastery-path/session/v3/*` endpoints reject anything that
 *   isn't a v3 session.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  buildSessionJourney,
  findNextDoingBlockIndex,
} from "@/lib/services/session-journey";
import { answerQuestion as legacyAnswerQuestion } from "@/lib/services/session-engine";
import { ensureBlockQuestionsV3 } from "@/lib/services/v3-block-questions";
import { distillSessionToNotebook } from "@/lib/services/notebook-distillation";
import type {
  AnswerFeedback,
  SessionQuestionPublic,
  SessionStateV3,
  BlockTransitionLog,
  SessionStatus,
} from "@/lib/types/session";
import type {
  HeroAction,
  JourneyBlock,
  SessionMetadata,
} from "@/lib/types/path";
import { Prisma } from "@/generated/prisma/client";

// ─── Constants ────────────────────────────────────────────────────

/** Re-eval difficulty every N questions inside a doing block. */
const ADAPTIVE_REEVAL_EVERY = 3;

/** Default journey shape when an action's estimatedMinutes/questionCount aren't persisted. */
const DEFAULT_ESTIMATED_MINUTES = 25;
const DEFAULT_QUESTION_COUNT = 9;

// ─── Typed errors ─────────────────────────────────────────────────
//
// API routes use these to map failures to the right HTTP status +
// client-readable error code. The orchestrator UI uses the `code`
// field to pick a copy variant ("Atlas couldn't prepare a question"
// vs "We couldn't load this session" vs "We can't recover this one").

export type SessionErrorCode =
  | "SESSION_GENERATION_FAILED"
  | "SESSION_NOT_FOUND"
  | "SESSION_FORBIDDEN"
  | "SESSION_VERSION_MISMATCH"
  | "SESSION_METADATA_CORRUPT";

export class SessionEngineError extends Error {
  readonly code: SessionErrorCode;
  readonly cause?: unknown;
  constructor(code: SessionErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = "SessionEngineError";
    this.code = code;
    this.cause = cause;
  }
}

export class SessionGenerationError extends SessionEngineError {
  constructor(message: string, cause?: unknown) {
    super("SESSION_GENERATION_FAILED", message, cause);
    this.name = "SessionGenerationError";
  }
}

export class SessionNotFoundError extends SessionEngineError {
  constructor(sessionId: string) {
    super("SESSION_NOT_FOUND", `session ${sessionId} not found`);
    this.name = "SessionNotFoundError";
  }
}

export class SessionForbiddenError extends SessionEngineError {
  constructor() {
    super("SESSION_FORBIDDEN", "forbidden");
    this.name = "SessionForbiddenError";
  }
}

export class SessionVersionMismatchError extends SessionEngineError {
  readonly actualVersion: number;
  constructor(sessionId: string, actualVersion: number) {
    super(
      "SESSION_VERSION_MISMATCH",
      `session ${sessionId} is version ${actualVersion}, not 3 — use the legacy endpoints`,
    );
    this.name = "SessionVersionMismatchError";
    this.actualVersion = actualVersion;
  }
}

/**
 * Run an async operation with bounded retries + linear backoff.
 * Used to absorb transient generation flakes (LLM rate limits, brief
 * DB write conflicts) before surfacing a user-visible error.
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  opts: { attempts: number; delayMs: number; label: string },
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= opts.attempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < opts.attempts) {
        logger.warn(`session-engine-v3: ${opts.label} attempt ${attempt} failed, retrying`, {
          error: err instanceof Error ? err.message : String(err),
        });
        await new Promise((r) => setTimeout(r, opts.delayMs * attempt));
      }
    }
  }
  throw lastErr;
}

// ─── Public entry points ──────────────────────────────────────────

/**
 * Start a new v3 session. Native: creates the StudySession directly
 * (no `legacyStartSession` bridge), assembles the 6-block journey,
 * persists it to `metadata.blockSequence`, and lazy-generates *only*
 * the first block (anchor) questions. Review + stretch generate at
 * block-advance time — this keeps `startSessionV3` fast (one
 * question-generation call instead of the legacy 4+).
 *
 * Idempotent: if the student already has an ACTIVE v3 session for
 * this course + topic + mission, returns the existing state.
 */
export async function startSessionV3(
  studentId: string,
  courseId: string,
  args: {
    /** The chosen action from `/path` Hero — gives us focus concept +
     *  estimated minutes + question count. */
    action: Pick<HeroAction, "conceptId" | "estimatedMinutes" | "questionCount" | "topicName">;
    /** Concepts the student previously mastered (for review block). */
    reviewConceptIds?: string[];
    /** Optional mission ID for the legacy engine's idempotency check. */
    missionId?: string;
  },
): Promise<SessionStateV3> {
  // Resolve a human-readable topicName. Earlier versions fell back to
  // args.action.conceptId, which is a CUID — that ended up rendered
  // verbatim in the warmup prompt ("What do you remember about
  // cmoc4qi…?"). When the action carries a conceptId but no
  // topicName, look up the Concept's display name instead.
  let topicName = (args.action.topicName ?? "")
    .replace(/^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i, "")
    .trim();
  if (!topicName && args.action.conceptId) {
    const concept = await db.concept
      .findUnique({
        where: { id: args.action.conceptId },
        select: { name: true },
      })
      .catch(() => null);
    if (concept?.name) topicName = concept.name;
  }
  if (!topicName) topicName = "Today's session";

  // Idempotency: resume an existing ACTIVE v3 session if one matches.
  const existing = await db.studySession.findFirst({
    where: {
      studentId,
      courseId,
      topicName,
      status: "ACTIVE",
      sessionVersion: 3,
      ...(args.missionId ? { missionId: args.missionId } : {}),
    },
    select: { id: true },
  });
  if (existing) return getSessionStateV3(existing.id, studentId);

  const blocks = buildSessionJourney({
    action: {
      conceptId: args.action.conceptId,
      estimatedMinutes: args.action.estimatedMinutes,
      questionCount: args.action.questionCount,
    },
    reviewConceptIds: args.reviewConceptIds ?? [],
  });

  // Persist the action params so getSessionStateV3 rebuilds the
  // journey with the same shape on every read. Previously these were
  // dropped on the floor and reads fell back to fixed defaults
  // (25min / 9 questions), causing the orchestrator's block indices
  // to mismatch the question rows that were actually generated.
  const metadata: SessionMetadata = {
    blockSequence: blocks.map((b) => b.kind),
    estimatedMinutes: args.action.estimatedMinutes,
    questionCount: args.action.questionCount,
    reviewConceptIds: args.reviewConceptIds ?? [],
  };

  // The `metadata` column was added by the path_100x_foundation
  // migration. On environments where that migration hasn't been
  // applied yet (dev DB drift), creating a row WITH metadata throws.
  // Try with metadata first; on failure, fall back to a metadata-less
  // create so v3 sessions still work — the journey is re-derived from
  // the action on every `getSessionStateV3` read, so persistence is
  // a nice-to-have, not a must-have.
  let session: { id: string; topicName: string; status: string };
  try {
    session = await db.studySession.create({
      data: {
        studentId,
        courseId,
        topicName,
        conceptId: args.action.conceptId ?? null,
        missionId: args.missionId ?? null,
        status: "ACTIVE",
        currentDifficulty: "EASY",
        sessionVersion: 3,
        metadata: metadata as unknown as Prisma.InputJsonValue,
      },
      select: { id: true, topicName: true, status: true },
    });
  } catch (err) {
    logger.warn(
      "startSessionV3: metadata write failed (falling back without metadata — migration likely pending)",
      {
        studentId,
        courseId,
        error: err instanceof Error ? err.message : String(err),
      },
    );
    session = await db.studySession.create({
      data: {
        studentId,
        courseId,
        topicName,
        conceptId: args.action.conceptId ?? null,
        missionId: args.missionId ?? null,
        status: "ACTIVE",
        currentDifficulty: "EASY",
        sessionVersion: 3,
      },
      select: { id: true, topicName: true, status: true },
    });
  }

  // Lazy generation: only populate the first doing block (anchor)
  // synchronously. Review + stretch fire at block-advance time so
  // `/v3/start` returns in roughly the time of one question-gen call.
  // Failures must propagate — previously a silent .catch hid generation
  // errors and the session returned with currentQuestion: undefined,
  // landing the student on an infinite spinner. Retry once on
  // transient errors before surfacing as SessionGenerationError so the
  // caller can mark the row failed and the UI can prompt a retry.
  try {
    await withRetry(
      () =>
        ensureBlockQuestionsV3({
          sessionId: session.id,
          block: blocks[0],
          blockIndex: 0,
          studentId,
          courseId,
          focusConceptId: args.action.conceptId ?? null,
          focusTopicName: topicName,
        }),
      { attempts: 2, delayMs: 1_000, label: "startSessionV3 anchor generation" },
    );
  } catch (err) {
    // Mark the empty session ABANDONED so a retry from /v3/start
    // spawns a fresh row (idempotency check above only matches ACTIVE).
    // No FAILED status exists in the SessionStatus enum, and ABANDONED
    // is the correct semantic for a session that never produced any
    // questions.
    await db.studySession
      .update({ where: { id: session.id }, data: { status: "ABANDONED" } })
      .catch((updateErr) => {
        logger.warn("startSessionV3: failed to mark session ABANDONED after generation error", {
          sessionId: session.id,
          error: updateErr instanceof Error ? updateErr.message : String(updateErr),
        });
      });
    throw new SessionGenerationError(
      "Anchor block question generation failed after retries",
      err,
    );
  }

  return getSessionStateV3(session.id, studentId);
}

/**
 * Read the current v3 state for a session. Owner-checked.
 */
export async function getSessionStateV3(
  sessionId: string,
  studentId: string,
): Promise<SessionStateV3> {
  // Try the full select including the `metadata` column. If the
  // column doesn't exist (migration pending), retry without it.
  let row: {
    id: string;
    studentId: string;
    courseId: string;
    topicName: string;
    status: string;
    sessionVersion: number;
    metadata: unknown;
    conceptId: string | null;
    consecutiveWrong: number;
    questions: { id: string; sortOrder: number }[];
  } | null;
  try {
    row = (await db.studySession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        studentId: true,
        courseId: true,
        topicName: true,
        status: true,
        sessionVersion: true,
        metadata: true,
        conceptId: true,
        consecutiveWrong: true,
        questions: {
          where: { isCorrect: { not: null } },
          select: { id: true, sortOrder: true },
          orderBy: { sortOrder: "asc" },
        },
      },
    })) as typeof row;
  } catch (err) {
    logger.warn(
      "getSessionStateV3: metadata-aware select failed; retrying without metadata",
      {
        sessionId,
        error: err instanceof Error ? err.message : String(err),
      },
    );
    const fallback = await db.studySession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        studentId: true,
        courseId: true,
        topicName: true,
        status: true,
        sessionVersion: true,
        conceptId: true,
        consecutiveWrong: true,
        questions: {
          where: { isCorrect: { not: null } },
          select: { id: true, sortOrder: true },
          orderBy: { sortOrder: "asc" },
        },
      },
    });
    row = fallback ? { ...fallback, metadata: null } : null;
  }
  if (!row) throw new SessionNotFoundError(sessionId);
  if (row.studentId !== studentId) throw new SessionForbiddenError();
  if (row.sessionVersion !== 3) {
    throw new SessionVersionMismatchError(sessionId, row.sessionVersion);
  }

  // Rebuild journey from metadata when present so the block shape
  // matches what was originally requested. Falls back to defaults
  // when the row predates the metadata-persisting fix or when the
  // metadata column doesn't exist (migration pending).
  const md = (row.metadata ?? null) as SessionMetadata | null;
  const blocks: JourneyBlock[] = buildSessionJourney({
    action: {
      conceptId: row.conceptId ?? undefined,
      estimatedMinutes: md?.estimatedMinutes ?? DEFAULT_ESTIMATED_MINUTES,
      questionCount: md?.questionCount ?? DEFAULT_QUESTION_COUNT,
    },
    reviewConceptIds: md?.reviewConceptIds ?? [],
  });

  // Derive currentBlockIndex from the total questions answered.
  // Each "doing" block (anchor / review / stretch) consumes its
  // questionCount; teach_back / rest / reflection are advanced by the
  // orchestrator via `advanceBlockV3`.
  const answered = row.questions.length;
  const { blockIndex, questionsInBlock } = derivePositionFromAnswered(
    blocks,
    answered,
  );

  // The legacy engine's `currentQuestion` lookup is heavy; we'll do a
  // lightweight read here.
  let currentQuestion = await readCurrentQuestionV3(sessionId);

  // Self-heal: if the derived block is a doing block but no question
  // is staged, the original advance-block trigger never fired (or its
  // generation failed silently). Re-run ensureBlockQuestionsV3 on the
  // current block and re-read. Idempotent — no-op when questions are
  // already populated. Failures retry once then throw so the API
  // returns a typed error and the orchestrator shows a retry card
  // instead of an indefinite spinner.
  const currentBlock = blocks[blockIndex];
  if (
    !currentQuestion &&
    currentBlock &&
    currentBlock.questionCount > 0 &&
    (currentBlock.kind === "anchor" ||
      currentBlock.kind === "review" ||
      currentBlock.kind === "stretch")
  ) {
    try {
      await withRetry(
        () =>
          ensureBlockQuestionsV3({
            sessionId,
            block: currentBlock,
            blockIndex,
            studentId: row.studentId,
            courseId: row.courseId,
            focusConceptId: row.conceptId,
            focusTopicName: row.topicName,
          }),
        { attempts: 2, delayMs: 1_000, label: `self-heal ${currentBlock.kind} block` },
      );
    } catch (err) {
      throw new SessionGenerationError(
        `Self-heal generation failed for ${currentBlock.kind} block`,
        err,
      );
    }
    currentQuestion = await readCurrentQuestionV3(sessionId);
  }

  // Phase 11 P11/4 — RescueCard trigger. Active when the student has
  // missed 2+ in a row. The trigger question is the *most recently
  // answered wrong* SessionQuestion — we look it up so the RescueCard
  // can ask the worked-example endpoint about that specific question.
  let rescueState: import("@/lib/types/session").RescueState | null = null;
  if (row.consecutiveWrong >= 2) {
    const lastWrong = await db.sessionQuestion
      .findFirst({
        where: { sessionId, isCorrect: false },
        orderBy: { answeredAt: "desc" },
        select: { id: true, sourceTopicName: true },
      })
      .catch(() => null);
    if (lastWrong) {
      rescueState = {
        active: true,
        triggerQuestionId: lastWrong.id,
        triggerTopicName: lastWrong.sourceTopicName ?? row.topicName,
        consecutiveWrong: row.consecutiveWrong,
      };
    }
  }

  return assembleStateV3({
    sessionId: row.id,
    studentId: row.studentId,
    blocks,
    currentBlockIndex: blockIndex,
    questionsAnsweredInCurrentBlock: questionsInBlock,
    totalQuestionsAnswered: answered,
    currentQuestion,
    metadata: md,
    blockTransitions: [],
    complete: row.status === "COMPLETED",
    courseId: row.courseId,
    topicName: await resolveTopicNameOnRead(row.topicName, row.conceptId),
    status: row.status as SessionStatus,
    rescueState,
  });
}

/**
 * Old sessions that were created before the topicName-resolution fix
 * may have the row's `topicName` set to the raw concept CUID. When we
 * detect that on read, swap in the Concept's display name so the
 * warmup prompt stops rendering "What do you remember about cmoc4qi…?"
 * The DB row stays as-is (cheap indexed lookup, no migration needed).
 */
async function resolveTopicNameOnRead(
  raw: string,
  conceptId: string | null,
): Promise<string> {
  if (!conceptId || raw !== conceptId) return raw;
  const concept = await db.concept
    .findUnique({ where: { id: conceptId }, select: { name: true } })
    .catch(() => null);
  return concept?.name ?? "this concept";
}

/**
 * Submit an answer to the current question. Bridges to the legacy
 * `answerQuestion` for grading + BKT updates, then computes the new
 * v3 state on top.
 */
export async function answerQuestionV3(
  sessionId: string,
  studentId: string,
  questionId: string,
  answer: {
    selectedIndex?: number;
    text?: string;
    confidence: number;
    timeMs: number;
  },
): Promise<{ state: SessionStateV3; feedback: AnswerFeedback }> {
  // Delegate grading to the legacy engine (handles BKT, ConceptMastery
  // updates, scoring, error-pattern logging).
  const feedback = await legacyAnswerQuestion(sessionId, studentId, questionId, {
    selectedIndex: answer.selectedIndex,
    text: answer.text,
    confidence: answer.confidence,
    timeMs: answer.timeMs,
  });

  // Adaptive difficulty re-eval every Nth question
  const total = await db.sessionQuestion.count({
    where: { sessionId, isCorrect: { not: null } },
  });
  if (total > 0 && total % ADAPTIVE_REEVAL_EVERY === 0) {
    await reEvaluateDifficulty(sessionId, studentId).catch((err) => {
      logger.warn("session-engine-v3: reEvaluateDifficulty failed", {
        sessionId,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  const state = await getSessionStateV3(sessionId, studentId);
  return { state, feedback };
}

/**
 * Advance from the current block to the next. Used by the orchestrator
 * after a teach_back / rest / reflection screen completes (no
 * questions in those blocks). Also called automatically when a doing
 * block exhausts its question quota.
 */
export async function advanceBlockV3(
  sessionId: string,
  studentId: string,
): Promise<SessionStateV3> {
  const state = await getSessionStateV3(sessionId, studentId);

  if (state.complete) return state;

  const nextIndex = state.currentBlockIndex + 1;
  if (nextIndex >= state.blocks.length) {
    // Mark complete
    await db.studySession.update({
      where: { id: sessionId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
    // Phase 19 — fire-and-forget Notebook distillation. Idempotent
    // inside the service, so re-completing the same session is safe.
    distillSessionToNotebook(sessionId).catch((err) => {
      logger.warn("session-engine-v3: notebook distillation failed", {
        sessionId,
        error: err instanceof Error ? err.message : String(err),
      });
    });
    return getSessionStateV3(sessionId, studentId);
  }

  // Block-boundary re-baseline
  const nextBlock = state.blocks[nextIndex];
  await rebaselineDifficultyForBlock(sessionId, nextBlock.kind).catch((err) => {
    logger.warn("session-engine-v3: rebaselineDifficultyForBlock failed", {
      sessionId,
      blockKind: nextBlock.kind,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  // Phase 10e Step 2 — lazy generate questions for the next block.
  // Idempotent (no-op if already populated), and skipped for non-doing
  // blocks (teach_back / rest / reflection have questionCount = 0).
  // Failures must propagate: previously a silent .catch hid generation
  // errors and the orchestrator landed on the "preparing your next
  // question" loader forever. Re-throw so the mutation surfaces a
  // retry card to the student.
  if (nextBlock.questionCount > 0) {
    const sessionRow = await db.studySession.findUnique({
      where: { id: sessionId },
      select: { conceptId: true, courseId: true, topicName: true },
    });
    if (sessionRow) {
      try {
        await ensureBlockQuestionsV3({
          sessionId,
          block: nextBlock,
          blockIndex: nextIndex,
          studentId,
          courseId: sessionRow.courseId,
          focusConceptId: sessionRow.conceptId,
          focusTopicName: sessionRow.topicName,
        });
      } catch (err) {
        logger.warn("session-engine-v3: ensureBlockQuestionsV3 failed", {
          sessionId,
          nextBlockIndex: nextIndex,
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    }
  }

  // Persist the transition log onto metadata (append-only)
  const md = state.metadata ?? {};
  const transitions = (
    (md as SessionMetadata & { transitions?: BlockTransitionLog[] }).transitions ??
    []
  ) as BlockTransitionLog[];
  transitions.push({
    fromBlockIndex: state.currentBlockIndex,
    toBlockIndex: nextIndex,
    atQuestionId: state.currentQuestion?.id ?? null,
    timestamp: new Date().toISOString(),
  });
  const updatedMd: SessionMetadata & { transitions: BlockTransitionLog[] } = {
    ...(md as SessionMetadata),
    transitions,
  };
  // Best-effort metadata persistence — graceful no-op when the
  // column doesn't exist (migration pending).
  await db.studySession
    .update({
      where: { id: sessionId },
      data: { metadata: updatedMd as unknown as Prisma.InputJsonValue },
    })
    .catch((err) => {
      logger.warn(
        "advanceBlockV3: metadata write failed (ok if migration pending)",
        {
          sessionId,
          error: err instanceof Error ? err.message : String(err),
        },
      );
    });

  return getSessionStateV3(sessionId, studentId);
}

/**
 * Persist the student's mood + warmup recall (intro beats) onto
 * `StudySession.metadata`. Called by the orchestrator after the
 * MoodPicker / WarmupPrompt screens complete.
 */
export async function saveIntroBeatsV3(
  sessionId: string,
  studentId: string,
  patch: Partial<Pick<SessionMetadata, "mood" | "warmupRetrievalText" | "goalPreviewText">>,
): Promise<SessionStateV3> {
  // Owner check — keep `studentId` only; skip metadata read if the
  // column doesn't exist.
  const ownerCheck = await db.studySession.findUnique({
    where: { id: sessionId },
    select: { studentId: true },
  });
  if (!ownerCheck) throw new Error(`session ${sessionId} not found`);
  if (ownerCheck.studentId !== studentId) throw new Error("forbidden");

  // Try to read existing metadata to merge. Falls back to {} when the
  // column is missing.
  let md: SessionMetadata = {};
  try {
    const mdRow = await db.studySession.findUnique({
      where: { id: sessionId },
      select: { metadata: true },
    });
    md = ((mdRow?.metadata ?? {}) as SessionMetadata) ?? {};
  } catch {
    md = {};
  }

  const merged: SessionMetadata = { ...md, ...patch };
  await db.studySession
    .update({
      where: { id: sessionId },
      data: { metadata: merged as unknown as Prisma.InputJsonValue },
    })
    .catch((err) => {
      logger.warn(
        "saveIntroBeatsV3: metadata write failed (ok if migration pending)",
        {
          sessionId,
          error: err instanceof Error ? err.message : String(err),
        },
      );
    });

  return getSessionStateV3(sessionId, studentId);
}

// ─── Internals ────────────────────────────────────────────────────

function derivePositionFromAnswered(
  blocks: JourneyBlock[],
  totalAnswered: number,
): { blockIndex: number; questionsInBlock: number } {
  // Calm blocks (teach_back / rest / reflection) never accumulate
  // SessionQuestion rows even when `buildSessionJourney` reserves a
  // `questionCount` slot for them (teach_back today has cap=1 as a
  // placeholder). Skip by kind so the answered-count walk doesn't
  // consume a phantom slot that's never filled — otherwise a 7-Q
  // walk lands on review qInBlock=2 instead of stretch qInBlock=0.
  const SKIP: ReadonlySet<JourneyBlock["kind"]> = new Set([
    "teach_back",
    "rest",
    "reflection",
  ]);
  let remaining = totalAnswered;
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    if (SKIP.has(block.kind)) continue;
    const cap = block.questionCount;
    if (cap === 0) continue;
    if (remaining < cap) {
      return { blockIndex: i, questionsInBlock: remaining };
    }
    remaining -= cap;
  }
  // Past the last block — pin to last
  return {
    blockIndex: blocks.length - 1,
    questionsInBlock: blocks[blocks.length - 1]?.questionCount ?? 0,
  };
}

async function readCurrentQuestionV3(
  sessionId: string,
): Promise<SessionQuestionPublic | undefined> {
  const row = await db.sessionQuestion.findFirst({
    where: { sessionId, isCorrect: null },
    orderBy: { sortOrder: "asc" },
    select: {
      id: true,
      questionText: true,
      questionType: true,
      options: true,
      difficulty: true,
      sortOrder: true,
      hint: true,
      sourceTopicName: true,
      phase: true,
      extendedType: true,
    },
  });
  if (!row) return undefined;
  return {
    id: row.id,
    phase: row.phase as SessionQuestionPublic["phase"],
    questionText: row.questionText,
    questionType: row.questionType ?? undefined,
    options: Array.isArray(row.options)
      ? (row.options as string[])
      : undefined,
    difficulty: row.difficulty,
    sortOrder: row.sortOrder,
    hint: row.hint ?? undefined,
    sourceTopicName: row.sourceTopicName ?? undefined,
    extendedType: row.extendedType ?? null,
  };
}

function assembleStateV3(args: {
  sessionId: string;
  studentId: string;
  courseId: string;
  topicName: string;
  status: SessionStatus;
  blocks: JourneyBlock[];
  currentBlockIndex: number;
  questionsAnsweredInCurrentBlock: number;
  totalQuestionsAnswered: number;
  currentQuestion?: SessionQuestionPublic;
  metadata: SessionMetadata | null;
  blockTransitions: BlockTransitionLog[];
  complete: boolean;
  rescueState?: import("@/lib/types/session").RescueState | null;
}): SessionStateV3 {
  return {
    sessionId: args.sessionId,
    studentId: args.studentId,
    courseId: args.courseId,
    topicName: args.topicName,
    status: args.status,
    metadata: args.metadata,
    blocks: args.blocks,
    currentBlockIndex: args.currentBlockIndex,
    questionsAnsweredInCurrentBlock: args.questionsAnsweredInCurrentBlock,
    totalQuestionsAnswered: args.totalQuestionsAnswered,
    currentQuestion: args.currentQuestion,
    lastFeedback: null,
    blockTransitions: args.blockTransitions,
    complete: args.complete,
    rescueState: args.rescueState ?? null,
  };
}

// ─── Adaptive difficulty (Phase 10e.6 §C) ─────────────────────────

async function reEvaluateDifficulty(
  sessionId: string,
  studentId: string,
): Promise<void> {
  const session = await db.studySession.findUnique({
    where: { id: sessionId },
    select: { conceptId: true, currentDifficulty: true },
  });
  if (!session?.conceptId) return;

  const cm = await db.conceptMastery
    .findUnique({
      where: {
        studentId_conceptId: { studentId, conceptId: session.conceptId },
      },
      select: { score: true },
    })
    .catch(() => null);
  const pKnown = cm?.score ?? 0.5;

  let next = session.currentDifficulty;
  if (pKnown >= 0.85 && session.currentDifficulty === "MEDIUM") next = "HARD";
  else if (pKnown <= 0.35 && session.currentDifficulty === "HARD") next = "MEDIUM";

  if (next !== session.currentDifficulty) {
    await db.studySession.update({
      where: { id: sessionId },
      data: { currentDifficulty: next },
    });
    logger.info("session-engine-v3: difficulty re-eval", {
      sessionId,
      from: session.currentDifficulty,
      to: next,
      pKnown,
    });
  }
}

async function rebaselineDifficultyForBlock(
  sessionId: string,
  blockKind: JourneyBlock["kind"],
): Promise<void> {
  const target =
    blockKind === "anchor" || blockKind === "teach_back"
      ? "EASY"
      : blockKind === "review"
        ? "MEDIUM"
        : blockKind === "stretch"
          ? "HARD"
          : null;
  if (!target) return;
  await db.studySession.update({
    where: { id: sessionId },
    data: { currentDifficulty: target },
  });
}

// Re-export so endpoint handlers can read the journey helper without
// pulling in the full session-journey module surface.
export { findNextDoingBlockIndex };
