import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getDueForReview } from "@/lib/services/forgetting-risk";
import type { NudgeKind, NudgeUrgency } from "@/generated/prisma/enums";

/**
 * Atlas Pings — Phase 6 service.
 *
 * Generates and persists `AtlasNudge` rows. Two write paths:
 *   - `generateNudgesForStudent` — called by the nightly cron, walks
 *     each enrollment and runs the per-kind generators.
 *   - `enqueueNudge` — called by Director ticks (mastery transitions,
 *     streak-save moments, win celebrations) and by manual flows.
 *
 * Idempotency: every nudge has a `dedupKey` of the form
 *   "<kind>:<scope>" (e.g. "forgetting:concept:abc123"). The unique
 * (studentId, dedupKey) index prevents duplicates within a window;
 * window length is enforced by the generator (e.g. forgetting fires
 * once per concept per 48h).
 */

const FORGETTING_DEDUP_WINDOW_MS = 48 * 60 * 60 * 1000;
const DEADLINE_DEDUP_WINDOW_MS = 24 * 60 * 60 * 1000;

// ─── Per-kind payload contracts ────────────────────────────────────────────

export type ForgettingPayload = {
  conceptId: string;
  conceptName: string;
  retention: number;
  estMinutes: number;
  headline: string;
  body: string;
};

export type DeadlinePayload = {
  examId?: string | null;
  examName: string;
  daysAway: number;
  weightPct: number | null;
  headline: string;
  body: string;
};

export type WinCelebrationPayload = {
  conceptId: string;
  conceptName: string;
  newLevel: string;
  prevLevel: string;
  headline: string;
  body: string;
};

export type StreakSavePayload = {
  daysActive: number;
  estMinutes: number;
  headline: string;
  body: string;
};

export type PatternAlertPayload = {
  pattern: string;
  headline: string;
  body: string;
};

export type NudgePayload =
  | ForgettingPayload
  | DeadlinePayload
  | WinCelebrationPayload
  | StreakSavePayload
  | PatternAlertPayload;

// ─── Public API ────────────────────────────────────────────────────────────

export type EnqueueNudgeArgs = {
  studentId: string;
  courseId: string | null;
  kind: NudgeKind;
  urgency: NudgeUrgency;
  payload: NudgePayload;
  dedupKey: string;
  scheduledAt?: Date;
};

/**
 * Enqueue (or refresh) a single nudge. Idempotent on (studentId,
 * dedupKey): if a row already exists and is undismissed, the call is a
 * no-op. If the existing row was dismissed but is past its dedup
 * window, this re-creates it (the unique index forces an upsert).
 */
export async function enqueueNudge(
  args: EnqueueNudgeArgs,
): Promise<{ created: boolean; id: string } | null> {
  try {
    // Look up the existing row to decide whether this is a no-op or a
    // refresh. The unique index makes this a fast point lookup.
    const existing = await db.atlasNudge.findUnique({
      where: {
        studentId_dedupKey: {
          studentId: args.studentId,
          dedupKey: args.dedupKey,
        },
      },
      select: { id: true, dismissedAt: true, createdAt: true },
    });

    if (existing && !existing.dismissedAt) {
      // Live nudge already in the inbox — leave it alone.
      return { created: false, id: existing.id };
    }

    // Nothing live; create or refresh.
    const row = await db.atlasNudge.upsert({
      where: {
        studentId_dedupKey: {
          studentId: args.studentId,
          dedupKey: args.dedupKey,
        },
      },
      create: {
        studentId: args.studentId,
        courseId: args.courseId,
        kind: args.kind,
        urgency: args.urgency,
        payload: args.payload as unknown as object,
        dedupKey: args.dedupKey,
        scheduledAt: args.scheduledAt ?? new Date(),
      },
      update: {
        // Refresh: reset dismissedAt so the user sees it again, bump
        // urgency to the new value (e.g. forgotten longer = MED → HIGH).
        kind: args.kind,
        urgency: args.urgency,
        payload: args.payload as unknown as object,
        dismissedAt: null,
        actedAt: null,
        scheduledAt: args.scheduledAt ?? new Date(),
        courseId: args.courseId,
      },
      select: { id: true, createdAt: true },
    });

    return { created: !existing, id: row.id };
  } catch (err) {
    logger.warn("enqueueNudge: upsert failed", {
      studentId: args.studentId,
      kind: args.kind,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

// ─── Generators (per kind) ─────────────────────────────────────────────────

/**
 * Forgetting-due nudges. For each enrollment, walk the forgetting-risk
 * table and emit one nudge per concept whose retention dropped below
 * threshold AND whose last nudge (if any) is older than the dedup
 * window.
 */
export async function generateForgettingNudges(args: {
  studentId: string;
  courseId: string;
}): Promise<number> {
  const dueConcepts = await getDueForReview(args.studentId, args.courseId);
  if (dueConcepts.length === 0) return 0;

  let written = 0;
  for (const c of dueConcepts.slice(0, 5)) {
    const dedupKey = `forgetting:concept:${c.conceptId}`;
    const recent = await db.atlasNudge.findUnique({
      where: { studentId_dedupKey: { studentId: args.studentId, dedupKey } },
      select: { createdAt: true, dismissedAt: true },
    });
    // Honor the dedup window even on refreshes — once per 48h max.
    if (
      recent &&
      Date.now() - recent.createdAt.getTime() < FORGETTING_DEDUP_WINDOW_MS
    ) {
      continue;
    }
    const urgency: NudgeUrgency =
      c.retention < 0.4 ? "HIGH" : c.retention < 0.6 ? "MED" : "LOW";
    const estMinutes = Math.min(8, Math.max(3, Math.round(8 * (1 - c.retention))));
    const result = await enqueueNudge({
      studentId: args.studentId,
      courseId: args.courseId,
      kind: "FORGETTING_DUE",
      urgency,
      dedupKey,
      payload: {
        conceptId: c.conceptId,
        conceptName: c.conceptName,
        retention: Math.round(c.retention * 100) / 100,
        estMinutes,
        headline: `Refresh ${c.conceptName} (${estMinutes} min)`,
        body: `You haven't reviewed ${c.conceptName} in a while — a quick refresh now keeps it locked in before it slips.`,
      },
    });
    if (result?.created) written++;
  }
  return written;
}

/**
 * Deadline-pressure nudges. Scans `SyllabusKeyDate` for exams in the
 * next 14 days and emits one nudge per exam (deduped per exam per
 * 24h). Urgency steps up as the exam gets closer.
 */
export async function generateDeadlineNudges(args: {
  studentId: string;
  courseId: string;
}): Promise<number> {
  const now = new Date();
  const horizonEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const exams = await db.syllabusKeyDate.findMany({
    where: {
      syllabus: { courseId: args.courseId },
      type: { in: ["EXAM", "MIDTERM", "FINAL"] },
      date: { gte: now, lte: horizonEnd },
    },
    select: { id: true, title: true, date: true, gradeWeight: true },
    orderBy: { date: "asc" },
  });
  if (exams.length === 0) return 0;

  let written = 0;
  for (const e of exams) {
    const dedupKey = `deadline:exam:${e.id}`;
    const recent = await db.atlasNudge.findUnique({
      where: { studentId_dedupKey: { studentId: args.studentId, dedupKey } },
      select: { createdAt: true },
    });
    if (
      recent &&
      Date.now() - recent.createdAt.getTime() < DEADLINE_DEDUP_WINDOW_MS
    ) {
      continue;
    }
    const days = Math.max(
      0,
      Math.ceil((e.date.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)),
    );
    const urgency: NudgeUrgency = days <= 2 ? "HIGH" : days <= 7 ? "MED" : "LOW";
    const weightPct = e.gradeWeight ? Math.round(e.gradeWeight * 100) : null;
    const result = await enqueueNudge({
      studentId: args.studentId,
      courseId: args.courseId,
      kind: "DEADLINE_PRESSURE",
      urgency,
      dedupKey,
      payload: {
        examId: e.id,
        examName: e.title,
        daysAway: days,
        weightPct,
        headline:
          days <= 1
            ? `${e.title} — ${days === 0 ? "today" : "tomorrow"}`
            : `${e.title} in ${days} days`,
        body: weightPct
          ? `Worth ${weightPct}% of your grade. Atlas can build a focused review session — start anytime.`
          : "Atlas can build a focused review session — start anytime.",
      },
    });
    if (result?.created) written++;
  }
  return written;
}

/**
 * Master generator — runs all nightly generators for one (student,
 * course) pairing. Each generator is independent; one failing doesn't
 * block the others.
 */
export async function generateNudgesForEnrollment(args: {
  studentId: string;
  courseId: string;
}): Promise<{
  forgetting: number;
  deadline: number;
  total: number;
}> {
  const [forgetting, deadline] = await Promise.all([
    generateForgettingNudges(args).catch((err) => {
      logger.warn("generateForgettingNudges failed", {
        studentId: args.studentId,
        courseId: args.courseId,
        error: err instanceof Error ? err.message : String(err),
      });
      return 0;
    }),
    generateDeadlineNudges(args).catch((err) => {
      logger.warn("generateDeadlineNudges failed", {
        studentId: args.studentId,
        courseId: args.courseId,
        error: err instanceof Error ? err.message : String(err),
      });
      return 0;
    }),
  ]);
  return { forgetting, deadline, total: forgetting + deadline };
}

// ─── Read API ──────────────────────────────────────────────────────────────

export type InboxNudge = {
  id: string;
  kind: NudgeKind;
  urgency: NudgeUrgency;
  courseId: string | null;
  scheduledAt: string;
  payload: NudgePayload;
};

/**
 * Read the student's open inbox (undismissed, scheduledAt <= now).
 * `courseId` filter is optional — pass null to get account-wide.
 */
export async function readInbox(args: {
  studentId: string;
  courseId?: string | null;
  limit?: number;
}): Promise<InboxNudge[]> {
  const rows = await db.atlasNudge.findMany({
    where: {
      studentId: args.studentId,
      ...(args.courseId !== undefined ? { courseId: args.courseId } : {}),
      dismissedAt: null,
      scheduledAt: { lte: new Date() },
    },
    orderBy: [{ urgency: "desc" }, { scheduledAt: "desc" }],
    take: args.limit ?? 20,
  });
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    urgency: r.urgency,
    courseId: r.courseId,
    scheduledAt: r.scheduledAt.toISOString(),
    payload: r.payload as unknown as NudgePayload,
  }));
}

/**
 * Mark a nudge dismissed. The student-facing "X" / swipe interaction.
 * Idempotent.
 */
export async function dismissNudge(args: {
  studentId: string;
  id: string;
}): Promise<boolean> {
  const result = await db.atlasNudge.updateMany({
    where: { id: args.id, studentId: args.studentId, dismissedAt: null },
    data: { dismissedAt: new Date() },
  });
  return result.count > 0;
}

/**
 * Mark a nudge acted on (the student tapped "Start" or equivalent).
 * Sets actedAt; leaves the row in the inbox until the student
 * dismisses or it ages out.
 */
export async function actNudge(args: {
  studentId: string;
  id: string;
}): Promise<boolean> {
  const result = await db.atlasNudge.updateMany({
    where: { id: args.id, studentId: args.studentId, actedAt: null },
    data: { actedAt: new Date(), dismissedAt: new Date() },
  });
  return result.count > 0;
}
