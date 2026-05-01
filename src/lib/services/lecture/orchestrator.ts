/**
 * Phase 14 — Lecture Copilot orchestrator.
 *
 * Public entry points:
 *   - `startLectureSession` — creates a row + emits LECTURE_SESSION_STARTED.
 *   - `endLectureSession`   — closes the row + queues post-lecture lessons.
 *   - `ingestTranscriptChunk` — called by the Zoom webhook (and the dev mock)
 *     for each chunk. Concept-matches, persists the chunk, and decides
 *     whether to invoke the Lecture Copilot agent. Returns the chunk +
 *     any whisper card that fired.
 *   - `recordPulse` — student submits a pulse rating; orchestrator
 *     updates the rolling summary on the session row.
 *
 * The frontend's SSE streams read from a per-session in-memory pub/sub
 * (this module's `subscribe` helper) so subscribers see chunks /
 * whispers / pulse-summary updates as they happen.
 */

import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { LectureSession, LectureChunk, LectureWhisperCard } from "@/generated/prisma/client";
import { councilCall } from "@/lib/agents/council/dispatch";
import {
  lectureCopilotAgent,
  type LectureCopilotOutput,
} from "@/lib/agents/definitions/council";
import type {
  LectureSseEvent,
  StudentLectureSseEvent,
  PulseSummary,
  WhisperCardKind,
} from "@/lib/types/lecture";
import { matchChunkToConcept } from "./concept-matcher";
import { aggregatePulses } from "./pulse-aggregator";
import { decideWhisperTrigger } from "./whisper-decider";

// ─── In-memory pub/sub for SSE streams ─────────────────────────────────

type ProfSub = (event: LectureSseEvent) => void;
type StudentSub = (event: StudentLectureSseEvent) => void;

interface SessionBus {
  profSubs: Set<ProfSub>;
  studentSubs: Set<StudentSub>;
  /// Last whisper-card fire timestamp; whisper-decider rate-limits.
  lastWhisperAt: Date | null;
  /// Last transcript chunk timestamp; whisper-decider uses this for silence.
  lastChunkAt: Date | null;
  /// Recent concept scores (last 60s window) for concept-drift detection.
  recentConceptScores: Array<{ ts: Date; score: number }>;
}

const buses = new Map<string, SessionBus>();

function getBus(sessionId: string): SessionBus {
  let bus = buses.get(sessionId);
  if (!bus) {
    bus = {
      profSubs: new Set(),
      studentSubs: new Set(),
      lastWhisperAt: null,
      lastChunkAt: null,
      recentConceptScores: [],
    };
    buses.set(sessionId, bus);
  }
  return bus;
}

function broadcastProf(sessionId: string, event: LectureSseEvent) {
  const bus = buses.get(sessionId);
  if (!bus) return;
  for (const sub of bus.profSubs) {
    try {
      sub(event);
    } catch (err) {
      logger.warn("prof SSE sub threw", {
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

function broadcastStudents(sessionId: string, event: StudentLectureSseEvent) {
  const bus = buses.get(sessionId);
  if (!bus) return;
  for (const sub of bus.studentSubs) {
    try {
      sub(event);
    } catch (err) {
      logger.warn("student SSE sub threw", {
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

export function subscribeProf(sessionId: string, cb: ProfSub): () => void {
  const bus = getBus(sessionId);
  bus.profSubs.add(cb);
  return () => {
    bus.profSubs.delete(cb);
  };
}

export function subscribeStudents(sessionId: string, cb: StudentSub): () => void {
  const bus = getBus(sessionId);
  bus.studentSubs.add(cb);
  return () => {
    bus.studentSubs.delete(cb);
  };
}

// ─── Lifecycle ─────────────────────────────────────────────────────────

export async function startLectureSession(args: {
  courseId: string;
  professorId: string;
  zoomMeetingId: string | null;
}): Promise<LectureSession> {
  const session = await db.lectureSession.create({
    data: {
      courseId: args.courseId,
      professorId: args.professorId,
      zoomMeetingId: args.zoomMeetingId,
    },
  });
  try {
    await db.learningEvent.create({
      data: {
        type: "LECTURE_SESSION_STARTED",
        userId: args.professorId,
        courseId: args.courseId,
        payload: {
          sessionId: session.id,
          zoomMeetingId: args.zoomMeetingId,
        } as unknown as object,
      },
    });
  } catch {
    // audit failure must not block start
  }
  return session;
}

export async function endLectureSession(args: {
  sessionId: string;
  professorId: string;
}): Promise<{ session: LectureSession; lessonsQueued: number }> {
  const session = await db.lectureSession.update({
    where: { id: args.sessionId },
    data: { endedAt: new Date() },
  });

  // Run the post-lecture micro-lesson queue (best-effort).
  let lessonsQueued = 0;
  try {
    const { queuePostLectureLessons } = await import("./post-lecture");
    lessonsQueued = await queuePostLectureLessons({
      sessionId: args.sessionId,
      courseId: session.courseId,
    });
    if (lessonsQueued > 0) {
      await db.lectureSession.update({
        where: { id: args.sessionId },
        data: { postLessonsQueued: lessonsQueued },
      });
    }
  } catch (err) {
    logger.warn("post-lecture queue failed", {
      err: err instanceof Error ? err.message : String(err),
    });
  }

  try {
    await db.learningEvent.create({
      data: {
        type: "LECTURE_SESSION_ENDED",
        userId: args.professorId,
        courseId: session.courseId,
        payload: {
          sessionId: args.sessionId,
          lessonsQueued,
        } as unknown as object,
      },
    });
  } catch {
    // audit failure must not block end
  }

  broadcastProf(args.sessionId, {
    type: "session_ended",
    sessionId: args.sessionId,
  });
  broadcastStudents(args.sessionId, {
    type: "session_ended",
    sessionId: args.sessionId,
  });

  // Tear down the in-memory bus.
  buses.delete(args.sessionId);

  return { session, lessonsQueued };
}

// ─── Transcript ingestion ──────────────────────────────────────────────

export async function ingestTranscriptChunk(args: {
  sessionId: string;
  speaker: string | null;
  text: string;
  ts?: Date;
}): Promise<{
  chunk: LectureChunk;
  whisperCard: LectureWhisperCard | null;
}> {
  const session = await db.lectureSession.findUniqueOrThrow({
    where: { id: args.sessionId },
    select: { id: true, courseId: true, currentTopicConceptId: true, endedAt: true },
  });
  if (session.endedAt) {
    throw new Error("Session has ended; cannot ingest more chunks");
  }

  const match = await matchChunkToConcept({
    courseId: session.courseId,
    text: args.text,
  });

  const chunk = await db.lectureChunk.create({
    data: {
      sessionId: args.sessionId,
      ts: args.ts ?? new Date(),
      speaker: args.speaker,
      text: args.text,
      conceptMatchId: match.conceptId,
      conceptScore: match.conceptScore,
    },
  });

  const bus = getBus(args.sessionId);
  bus.lastChunkAt = chunk.ts;
  if (match.conceptScore !== null) {
    bus.recentConceptScores.push({ ts: chunk.ts, score: match.conceptScore });
    // Drop entries older than 60s.
    const cutoff = chunk.ts.getTime() - 60_000;
    bus.recentConceptScores = bus.recentConceptScores.filter(
      (r) => r.ts.getTime() >= cutoff,
    );
  }

  // Emit chunk to prof stream.
  broadcastProf(args.sessionId, {
    type: "chunk",
    chunk: {
      id: chunk.id,
      ts: chunk.ts.toISOString(),
      speaker: chunk.speaker,
      text: chunk.text,
      conceptMatchId: chunk.conceptMatchId,
      conceptScore: chunk.conceptScore,
    },
  });

  // Update topic if score is high enough and the concept changed.
  if (
    match.conceptId &&
    match.conceptScore !== null &&
    match.conceptScore >= 0.55 &&
    match.conceptId !== session.currentTopicConceptId
  ) {
    await db.lectureSession.update({
      where: { id: args.sessionId },
      data: { currentTopicConceptId: match.conceptId },
    });
    const concept = await db.concept.findUnique({
      where: { id: match.conceptId },
      select: { name: true },
    });
    broadcastProf(args.sessionId, {
      type: "topic",
      conceptId: match.conceptId,
      conceptName: concept?.name ?? null,
    });
  }

  // Decide if the agent should be invoked.
  const whisperCard = await maybeFireWhisper({
    sessionId: args.sessionId,
    courseId: session.courseId,
    bus,
    candidateConceptId: match.conceptId,
    candidateConceptScore: match.conceptScore,
  });

  return { chunk, whisperCard };
}

// ─── Whisper decision + agent invocation ───────────────────────────────

async function maybeFireWhisper(args: {
  sessionId: string;
  courseId: string;
  bus: SessionBus;
  candidateConceptId: string | null;
  candidateConceptScore: number | null;
}): Promise<LectureWhisperCard | null> {
  const session = await db.lectureSession.findUniqueOrThrow({
    where: { id: args.sessionId },
    select: { startedAt: true, currentTopicConceptId: true, professorId: true },
  });

  // Pull pulses for this session and compute trailing summary.
  const pulses = await db.lecturePulse.findMany({
    where: { sessionId: args.sessionId },
    select: { ts: true, rating: true },
  });
  const summary = aggregatePulses({
    pulses,
    startedAt: session.startedAt,
  });

  const now = Date.now();
  const recentConceptScores = args.bus.recentConceptScores.map((r) => r.score);
  const recentConceptScoreAvg =
    recentConceptScores.length === 0
      ? null
      : recentConceptScores.reduce((a, b) => a + b, 0) /
        recentConceptScores.length;

  const triggerKind = decideWhisperTrigger({
    pulseSummary: summary,
    secondsSinceLastChunk:
      args.bus.lastChunkAt === null
        ? null
        : Math.floor((now - args.bus.lastChunkAt.getTime()) / 1000),
    recentConceptScoreAvg,
    secondsSinceLastFire:
      args.bus.lastWhisperAt === null
        ? null
        : Math.floor((now - args.bus.lastWhisperAt.getTime()) / 1000),
  });

  if (!triggerKind) return null;

  // Pull recent transcript chunks (last 120s) for the agent.
  const transcriptWindow = await db.lectureChunk.findMany({
    where: {
      sessionId: args.sessionId,
      ts: { gte: new Date(now - 120_000) },
    },
    orderBy: { ts: "asc" },
    take: 20,
    select: {
      ts: true,
      speaker: true,
      text: true,
      conceptMatchId: true,
      conceptScore: true,
    },
  });

  // Pull material snippets for the candidate concept (and one neighbor).
  const conceptId = args.candidateConceptId ?? session.currentTopicConceptId;
  const conceptMaterials: Array<{
    conceptId: string;
    conceptName: string;
    chunks: string[];
  }> = [];
  if (conceptId) {
    const concept = await db.concept.findUnique({
      where: { id: conceptId },
      select: { id: true, name: true },
    });
    const chunks = await db.materialChunk.findMany({
      where: { material: { courseId: args.courseId } },
      select: { text: true },
      take: 3,
    });
    if (concept) {
      conceptMaterials.push({
        conceptId: concept.id,
        conceptName: concept.name,
        chunks: chunks.map((c) => c.text.slice(0, 480)),
      });
    }
  }

  let agentOutput: LectureCopilotOutput;
  try {
    const result = await councilCall({
      agent: lectureCopilotAgent,
      ctx: {
        studentId: session.professorId,
        courseId: args.courseId,
        universityId: null,
      },
      input: {
        sessionId: args.sessionId,
        courseId: args.courseId,
        courseName: "(course)",
        triggerKind,
        transcriptWindow: transcriptWindow.map((c) => ({
          ts: c.ts.toISOString(),
          speaker: c.speaker,
          text: c.text,
          conceptMatchId: c.conceptMatchId,
          conceptScore: c.conceptScore,
        })),
        candidateConcept: conceptId
          ? {
              conceptId,
              conceptName:
                conceptMaterials.find((cm) => cm.conceptId === conceptId)
                  ?.conceptName ?? "concept",
              score: args.candidateConceptScore ?? 0,
            }
          : null,
        pulseSummary: summary.trailing6m,
        conceptMaterials,
      },
    });
    agentOutput = result.output;
  } catch (err) {
    logger.warn("lecture-copilot call failed", {
      err: err instanceof Error ? err.message : String(err),
    });
    return null;
  }

  if (!agentOutput.shouldFire || !agentOutput.card) {
    return null;
  }

  const card = await db.lectureWhisperCard.create({
    data: {
      sessionId: args.sessionId,
      headline: agentOutput.card.headline,
      body: agentOutput.card.body,
      conceptId: agentOutput.card.conceptId,
      kind: agentOutput.card.kind,
    },
  });
  args.bus.lastWhisperAt = card.ts;

  broadcastProf(args.sessionId, {
    type: "whisper",
    card: {
      id: card.id,
      ts: card.ts.toISOString(),
      headline: card.headline,
      body: card.body,
      conceptId: card.conceptId,
      kind: card.kind as WhisperCardKind,
      accepted: null,
    },
  });

  try {
    await db.learningEvent.create({
      data: {
        type: "LECTURE_WHISPER_FIRED",
        userId: session.professorId,
        courseId: args.courseId,
        payload: {
          sessionId: args.sessionId,
          cardId: card.id,
          kind: card.kind,
          urgency: agentOutput.card.urgency,
        } as unknown as object,
      },
    });
  } catch {
    // audit failure must not block fire
  }

  return card;
}

// ─── Pulse ─────────────────────────────────────────────────────────────

export async function firePulsePrompt(args: {
  sessionId: string;
}): Promise<void> {
  const session = await db.lectureSession.findUniqueOrThrow({
    where: { id: args.sessionId },
    select: {
      currentTopicConceptId: true,
    },
  });
  let conceptName: string | null = null;
  if (session.currentTopicConceptId) {
    const concept = await db.concept.findUnique({
      where: { id: session.currentTopicConceptId },
      select: { name: true },
    });
    conceptName = concept?.name ?? null;
  }
  broadcastStudents(args.sessionId, {
    type: "pulse_prompt",
    promptTs: new Date().toISOString(),
    conceptId: session.currentTopicConceptId,
    conceptName,
  });
}

export async function recordPulse(args: {
  sessionId: string;
  studentId: string;
  rating: number;
  conceptId: string | null;
}): Promise<void> {
  await db.lecturePulse.create({
    data: {
      sessionId: args.sessionId,
      studentId: args.studentId,
      rating: args.rating,
      conceptId: args.conceptId,
    },
  });

  // Update the session's pulseSummary blob.
  const session = await db.lectureSession.findUniqueOrThrow({
    where: { id: args.sessionId },
    select: { startedAt: true, courseId: true },
  });
  const pulses = await db.lecturePulse.findMany({
    where: { sessionId: args.sessionId },
    select: { ts: true, rating: true },
  });
  const summary = aggregatePulses({ pulses, startedAt: session.startedAt });
  await db.lectureSession.update({
    where: { id: args.sessionId },
    data: { pulseSummary: summary as unknown as object },
  });

  broadcastProf(args.sessionId, { type: "pulse", summary });

  try {
    await db.learningEvent.create({
      data: {
        type: "LECTURE_PULSE_RECEIVED",
        userId: args.studentId,
        courseId: session.courseId,
        payload: {
          sessionId: args.sessionId,
          rating: args.rating,
          conceptId: args.conceptId,
        } as unknown as object,
      },
    });
  } catch {
    // audit failure must not block pulse
  }

  // Pulse arrival might newly trigger a whisper — give the orchestrator
  // a chance to evaluate.
  const bus = getBus(args.sessionId);
  await maybeFireWhisper({
    sessionId: args.sessionId,
    courseId: session.courseId,
    bus,
    candidateConceptId: args.conceptId,
    candidateConceptScore: null,
  });
}

// ─── Whisper card actions ──────────────────────────────────────────────

export async function acceptWhisperCard(args: {
  cardId: string;
  professorId: string;
}): Promise<LectureWhisperCard> {
  return db.lectureWhisperCard.update({
    where: { id: args.cardId },
    data: { accepted: true },
  });
}

export async function dismissWhisperCard(args: {
  cardId: string;
  professorId: string;
}): Promise<LectureWhisperCard> {
  return db.lectureWhisperCard.update({
    where: { id: args.cardId },
    data: { accepted: false, dismissedAt: new Date() },
  });
}

// ─── Public helpers ────────────────────────────────────────────────────

export async function getActiveSessionForCourse(
  courseId: string,
): Promise<LectureSession | null> {
  return db.lectureSession.findFirst({
    where: { courseId, endedAt: null },
    orderBy: { startedAt: "desc" },
  });
}

export async function getActiveSessionForZoomMeeting(
  zoomMeetingId: string,
): Promise<LectureSession | null> {
  return db.lectureSession.findFirst({
    where: { zoomMeetingId, endedAt: null },
    orderBy: { startedAt: "desc" },
  });
}
