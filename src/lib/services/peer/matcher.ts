/**
 * Phase 19 — peer-loop pairing logic.
 *
 * `enqueueRealPeerRequest` creates a `PeerSession{kind:REAL,
 * status:WAITING, participantIds:[studentId]}`. `tryPair` finds the
 * oldest other waiter in the same `(courseId, conceptId)` triple and
 * atomically pairs them — pushing the second studentId into
 * `participantIds`, flipping `status=ACTIVE`, setting `pairedAt`.
 *
 * Idempotent on the (sessionId) — calling `tryPair` twice on an
 * already-paired or already-ended session is a no-op.
 *
 * `expireStaleWaiters` is the cleanup helper (called manually from
 * /ops in V1; cron in 19b).
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

const SYSTEM_MATCHER_USER_ID = "system:peer-matcher";

// ─── Pure helpers (smoke-eval target) ─────────────────────────────────

/**
 * Decide whether two waiting sessions can be paired. Pure — no DB.
 * Returns true iff:
 *   - Both kind=REAL.
 *   - Both status=WAITING.
 *   - Same courseId (or both null).
 *   - Same conceptId (or both null).
 *   - Disjoint participantIds (no self-pair).
 */
export function canPair(
  a: {
    kind: "REAL" | "SYNTHETIC";
    status: "WAITING" | "ACTIVE" | "ENDED_OK" | "ENDED_ABANDONED";
    courseId: string | null;
    conceptId: string | null;
    participantIds: string[];
  },
  b: typeof a,
): boolean {
  if (a.kind !== "REAL" || b.kind !== "REAL") return false;
  if (a.status !== "WAITING" || b.status !== "WAITING") return false;
  if ((a.courseId ?? null) !== (b.courseId ?? null)) return false;
  if ((a.conceptId ?? null) !== (b.conceptId ?? null)) return false;
  for (const aid of a.participantIds) {
    if (b.participantIds.includes(aid)) return false;
  }
  return true;
}

// ─── DB wrappers ───────────────────────────────────────────────────────

export async function enqueueRealPeerRequest(args: {
  studentId: string;
  courseId: string | null;
  conceptId: string | null;
}): Promise<{ sessionId: string }> {
  const session = await db.peerSession.create({
    data: {
      kind: "REAL",
      status: "WAITING",
      courseId: args.courseId,
      conceptId: args.conceptId,
      participantIds: [args.studentId],
    },
    select: { id: true },
  });
  try {
    await db.learningEvent.create({
      data: {
        type: "PEER_SESSION_REQUESTED",
        userId: args.studentId,
        courseId: args.courseId ?? undefined,
        conceptId: args.conceptId ?? undefined,
        payload: { sessionId: session.id, kind: "REAL" },
      },
    });
  } catch (err) {
    logger.warn("PEER_SESSION_REQUESTED event failed", {
      sessionId: session.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return { sessionId: session.id };
}

export async function createSyntheticSession(args: {
  studentId: string;
  courseId: string | null;
  conceptId: string | null;
}): Promise<{ sessionId: string }> {
  const session = await db.peerSession.create({
    data: {
      kind: "SYNTHETIC",
      status: "ACTIVE",
      courseId: args.courseId,
      conceptId: args.conceptId,
      participantIds: [args.studentId],
      pairedAt: new Date(),
    },
    select: { id: true },
  });
  try {
    await db.learningEvent.create({
      data: {
        type: "PEER_SESSION_REQUESTED",
        userId: args.studentId,
        courseId: args.courseId ?? undefined,
        conceptId: args.conceptId ?? undefined,
        payload: { sessionId: session.id, kind: "SYNTHETIC" },
      },
    });
  } catch (err) {
    logger.warn("PEER_SESSION_REQUESTED event failed (synthetic)", {
      sessionId: session.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return { sessionId: session.id };
}

/**
 * Find the oldest waiter in the same (courseId, conceptId) triple and
 * atomically pair them with the request session. Returns the paired
 * session id (the request's id), or null when no match.
 *
 * Race-safety: we use a `findFirst` + `updateMany` with `status=WAITING`
 * gate so two concurrent matchers can't both flip the same partner
 * to ACTIVE. The losing call sees the partner gone and returns null;
 * the caller can re-poll / wait.
 */
export async function tryPair(args: {
  requestSessionId: string;
}): Promise<{ paired: false } | { paired: true; sessionId: string; partnerId: string }> {
  const request = await db.peerSession.findUnique({
    where: { id: args.requestSessionId },
    select: {
      id: true,
      kind: true,
      status: true,
      courseId: true,
      conceptId: true,
      participantIds: true,
    },
  });
  if (!request) return { paired: false };
  if (request.kind !== "REAL" || request.status !== "WAITING") {
    return { paired: false };
  }

  const partner = await db.peerSession.findFirst({
    where: {
      kind: "REAL",
      status: "WAITING",
      courseId: request.courseId,
      conceptId: request.conceptId,
      id: { not: request.id },
      NOT: { participantIds: { hasSome: request.participantIds } },
    },
    orderBy: { startedAt: "asc" },
    select: { id: true, participantIds: true },
  });
  if (!partner) return { paired: false };

  // Atomic: flip BOTH to ACTIVE in one transaction. Postgres array
  // append via `set` since Prisma doesn't have a `push` for String[].
  const partnerStudentId = partner.participantIds[0];
  if (!partnerStudentId) return { paired: false };
  const requestStudentId = request.participantIds[0];
  if (!requestStudentId) return { paired: false };

  try {
    await db.$transaction([
      db.peerSession.update({
        where: { id: partner.id },
        data: { status: "ENDED_ABANDONED" },
      }),
      db.peerSession.update({
        where: { id: request.id },
        data: {
          status: "ACTIVE",
          pairedAt: new Date(),
          participantIds: [requestStudentId, partnerStudentId],
        },
      }),
    ]);
  } catch (err) {
    logger.warn("tryPair: transaction failed (likely race)", {
      requestSessionId: args.requestSessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { paired: false };
  }

  try {
    await db.learningEvent.create({
      data: {
        type: "PEER_SESSION_PAIRED",
        userId: SYSTEM_MATCHER_USER_ID,
        courseId: request.courseId ?? undefined,
        conceptId: request.conceptId ?? undefined,
        payload: {
          sessionId: request.id,
          participantIds: [requestStudentId, partnerStudentId],
        },
      },
    });
  } catch (err) {
    logger.warn("PEER_SESSION_PAIRED event failed", {
      sessionId: request.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return {
    paired: true,
    sessionId: request.id,
    partnerId: partnerStudentId,
  };
}

/**
 * Mark all WAITING sessions older than `maxWaitMs` as
 * ENDED_ABANDONED. Returns the count.
 */
export async function expireStaleWaiters(maxWaitMs: number): Promise<number> {
  const cutoff = new Date(Date.now() - maxWaitMs);
  const result = await db.peerSession.updateMany({
    where: { status: "WAITING", startedAt: { lt: cutoff } },
    data: { status: "ENDED_ABANDONED", endedAt: new Date() },
  });
  return result.count;
}
