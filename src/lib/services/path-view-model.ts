/**
 * Path view-model — bridge from the Intelligence Layer (agent
 * orchestration) to the Path UI surface (server components).
 *
 * Replaces the legacy JourneyViewModel that backed the deleted Atlas
 * Mountain hub. The new shape is `PathViewModel` (defined in
 * `src/lib/types/path.ts`) — calm hub data with hero action +
 * alternatives + reasoning chain + predictive curve + feeling word +
 * ambient streak/agent surface.
 *
 * Reads only — no DB writes, no agent invocations. The orchestration
 * happens upstream in `intelligence-layer.ts`; this file shapes the
 * payload for UI consumption and adds the ambient surface (streak +
 * background-agent activity dots) the Path hero renders.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { runIntelligenceLayer } from "@/lib/services/intelligence-layer";
import type { WorkingMemoryDigest } from "@/lib/services/working-memory-builder";
import type {
  AmbientSurface,
  EmotionalTonePreference,
  FeelingWord,
  HeroAction,
  HorizonItem,
  MemoryWhisperEntry,
  PathViewModel,
} from "@/lib/types/path";

const STREAK_TYPE_DEFAULT = "DAILY_STUDY" as const;

export type BuildPathViewModelOptions = {
  studentId: string;
  courseId: string;
  universityId?: string | null;
  /// Force a fresh Tactician run, bypassing the Director's cache.
  force?: boolean;
};

/**
 * Build the PathViewModel for the calm hub.
 *
 * Latency: bounded by `runIntelligenceLayer` (~1.2s P95 cold; <50ms warm).
 * Streak read + emotional-tone read are <30ms each.
 */
export async function buildPathViewModel(
  opts: BuildPathViewModelOptions,
): Promise<PathViewModel> {
  const { studentId, courseId, universityId } = opts;

  // Read the student's emotional tone preference upfront — the
  // intelligence layer's copyMode picker takes it into account.
  const emotionalTone = await readEmotionalTone(studentId);

  // Run the intelligence layer + read the ambient surface + horizon
  // + top memory entry — all in parallel.
  const [intel, ambient, horizon, topMemoryEntry] = await Promise.all([
    runIntelligenceLayer({
      studentId,
      courseId,
      universityId,
      force: opts.force,
      emotionalTone,
    }),
    buildAmbientSurface(studentId, courseId),
    buildHorizon(courseId),
    readTopMemoryEntry(studentId, courseId),
  ]);

  // Compute the "feeling" word from the rich working memory.
  const feelingWord = pickFeelingWord(intel.workingMemory);

  return {
    studentId,
    courseId,
    generatedAt: intel.generatedAt,
    expiresAt: computeExpiresAt(intel.generatedAt),
    hero: intel.chosenAction,
    alternatives: intel.alternatives,
    reasoningChain: intel.reasoningChain,
    conductorReasoning: intel.conductorReasoning ?? null,
    plan: intel.plan ?? null,
    predictiveCurve: intel.predictiveCurve,
    counterfactual: intel.counterfactual,
    trace: intel.trace.map((t) => ({
      agentId: t.agentId,
      startedAt: t.startedAt,
      durationMs:
        new Date(t.completedAt).getTime() - new Date(t.startedAt).getTime(),
      io: { turns: t.turns, tokens: t.inputTokens + t.outputTokens },
      status: "ok" as const,
    })),
    feelingWord,
    emotionalTone,
    ambient,
    horizon,
    topMemoryEntry,
  };
}

// ─── Horizon (plan §3 Part 3) ────────────────────────────────────

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Build a 5-item Horizon strip from the syllabus's upcoming lessons +
 * key dates, merged + sorted by date. Days are formatted as relative
 * labels ("Tomorrow", "Fri", "Next week") because plan §3 says days,
 * not dates.
 *
 * Lessons (lectures, discussions, labs, exams as scheduled meetings)
 * come from `SyllabusLesson`; deadlines (project due dates, drop dates,
 * non-meeting key dates) come from `SyllabusKeyDate`. We fetch both,
 * merge by date, and take the next 5. HOLIDAY lessons are filtered
 * (not a class to anticipate).
 */
async function buildHorizon(courseId: string): Promise<HorizonItem[]> {
  try {
    const now = new Date();
    const horizonEnd = new Date(now.getTime() + 14 * MS_PER_DAY);

    const [lessons, keyDates] = await Promise.all([
      db.syllabusLesson.findMany({
        where: {
          syllabus: { courseId },
          scheduledAt: { gt: now, lte: horizonEnd },
          kind: { not: "HOLIDAY" },
        },
        orderBy: { scheduledAt: "asc" },
        take: 10,
        select: {
          id: true,
          kind: true,
          title: true,
          scheduledAt: true,
          durationMinutes: true,
        },
      }),
      db.syllabusKeyDate.findMany({
        where: {
          syllabus: { courseId },
          date: { gte: now, lte: horizonEnd },
        },
        orderBy: { date: "asc" },
        take: 10,
        select: {
          id: true,
          type: true,
          title: true,
          date: true,
        },
      }),
    ]);

    const lessonItems: Array<HorizonItem & { _ts: number }> = lessons
      .filter(
        (l): l is typeof l & { scheduledAt: Date } => l.scheduledAt != null,
      )
      .map((l) => ({
        whenLabel: relativeDayLabel(l.scheduledAt),
        kind: mapLessonKindToHorizonKind(l.kind),
        title: l.title,
        estimatedMinutes: l.durationMinutes ?? undefined,
        _ts: l.scheduledAt.getTime(),
      }));

    const keyDateItems: Array<HorizonItem & { _ts: number }> = keyDates.map(
      (k) => ({
        whenLabel: relativeDayLabel(k.date),
        kind: mapKeyDateKindToHorizonKind(k.type),
        title: k.title,
        _ts: k.date.getTime(),
      }),
    );

    return [...lessonItems, ...keyDateItems]
      .sort((a, b) => a._ts - b._ts)
      .slice(0, 5)
      .map(({ _ts: _ignored, ...item }) => item);
  } catch (err) {
    logger.warn("path-view-model: horizon read failed", {
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}

function mapKeyDateKindToHorizonKind(
  type: string,
): HorizonItem["kind"] {
  switch (type) {
    case "EXAM":
    case "MIDTERM":
    case "FINAL":
      return "exam";
    case "QUIZ":
      return "quiz";
    default:
      return "review_window";
  }
}

function mapLessonKindToHorizonKind(
  kind: string,
): HorizonItem["kind"] {
  switch (kind) {
    case "EXAM":
      return "exam";
    case "REVIEW":
      return "review_window";
    case "LECTURE":
    case "DISCUSSION":
    case "LAB":
    case "RECITATION":
    default:
      return "lecture";
  }
}

function relativeDayLabel(d: Date): string {
  const today = startOfTodayUTC();
  const target = startOfDayUTC(d);
  const diffDays = Math.round(
    (target.getTime() - today.getTime()) / MS_PER_DAY,
  );
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  if (diffDays < 7) {
    return d.toLocaleDateString(undefined, { weekday: "short" });
  }
  if (diffDays < 14) return "Next week";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// ─── Memory whisper (plan §3 Part 4) ─────────────────────────────

/**
 * Pick the single highest-confidence non-deleted AgentMemory entry to
 * surface as the "What Atlas knows" whisper card. Confidence ties are
 * broken by recency. Returns null when nothing's worth whispering yet.
 */
async function readTopMemoryEntry(
  studentId: string,
  courseId: string,
): Promise<MemoryWhisperEntry | null> {
  try {
    const row = await db.agentMemory.findFirst({
      where: {
        studentId,
        OR: [{ courseId }, { courseId: null }],
        deletedAt: null,
        type: { in: ["MISCONCEPTION", "BEHAVIOR", "PREFERENCE"] },
      },
      orderBy: [{ confidence: "desc" }, { updatedAt: "desc" }],
      select: { id: true, type: true, content: true, confidence: true },
    });
    if (!row) return null;
    return {
      id: row.id,
      type: row.type as MemoryWhisperEntry["type"],
      shortText: truncate(row.content, 140),
      confidence: row.confidence,
    };
  } catch (err) {
    logger.warn("path-view-model: memory whisper read failed", {
      studentId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1).trimEnd() + "…";
}

// ─── Ambient surface (streak + active agents) ────────────────────

async function buildAmbientSurface(
  studentId: string,
  courseId: string,
): Promise<AmbientSurface> {
  const streak = await readPrimaryStreak(studentId, courseId);
  return {
    streak,
    // Off-stage agent activity is fed by the pre-session warmer (P14).
    // Until then the dot stays dormant.
    activeAgents: [],
  };
}

async function readPrimaryStreak(
  studentId: string,
  courseId: string,
): Promise<AmbientSurface["streak"]> {
  // The StudentStreak model in this schema is a single per-(student,course)
  // row (no `type` discriminator). We map its fields onto the AmbientSurface
  // contract here.
  try {
    const row = await db.studentStreak.findFirst({
      where: { studentId, courseId },
      select: {
        currentStreak: true,
        longestStreak: true,
        lastActivityDate: true,
      },
    });
    if (!row) {
      return {
        current: 0,
        longest: 0,
        type: STREAK_TYPE_DEFAULT,
        state: "active",
      };
    }
    const today = startOfTodayUTC();
    const lastDay = row.lastActivityDate
      ? startOfDayUTC(row.lastActivityDate)
      : null;
    const state: AmbientSurface["streak"]["state"] =
      lastDay && lastDay.getTime() === today.getTime()
        ? "active"
        : row.currentStreak > 0
          ? "broken_today"
          : "active";
    return {
      current: row.currentStreak,
      longest: row.longestStreak,
      type: STREAK_TYPE_DEFAULT,
      state,
    };
  } catch (err) {
    logger.warn("path-view-model: streak read failed; defaulting to zeroes", {
      studentId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return {
      current: 0,
      longest: 0,
      type: STREAK_TYPE_DEFAULT,
      state: "active",
    };
  }
}

// ─── Emotional tone preference (Pillar 8) ────────────────────────

async function readEmotionalTone(
  studentId: string,
): Promise<EmotionalTonePreference> {
  try {
    const row = await db.emotionalToneSetting.findUnique({
      where: { studentId },
      select: { preference: true },
    });
    if (!row) return "warm";
    // Prisma enum is uppercase; our path types use lowercase.
    return row.preference.toLowerCase() as EmotionalTonePreference;
  } catch {
    // Table may not be migrated yet — degrade silently to the default.
    return "warm";
  }
}

// ─── Feeling word (single greyed word at end of action sentence) ─

/**
 * Pick the one-word "feeling" Coach surfaces. Heuristic but
 * intentional — kept here so it can evolve without touching the
 * intelligence layer (which produces structural decisions, not vibes).
 *
 * Priority order:
 * - 5+ consecutive correct → "stretching"
 * - 3+ consecutive wrong → "warming up"
 * - last session < 1h ago → "stretched"
 * - last session < 24h ago → "rested"
 * - recentAccuracy ≥ 0.85 → "ready"
 * - default → "focused"
 */
function pickFeelingWord(wm: WorkingMemoryDigest): FeelingWord | null {
  if (wm.consecutiveCorrect >= 5) return "stretching";
  if (wm.consecutiveWrong >= 3) return "warming up";

  if (wm.lastSessionAt) {
    const sinceMs = Date.now() - new Date(wm.lastSessionAt).getTime();
    if (sinceMs < 60 * 60 * 1000) return "stretched"; // <1h
    if (sinceMs < 24 * 60 * 60 * 1000) return "rested"; // <24h
  }

  if (wm.recentAccuracy != null && wm.recentAccuracy >= 0.85) return "ready";

  return "focused";
}

// ─── Helpers ─────────────────────────────────────────────────────

const HOT_TTL_MINUTES = 30;

function computeExpiresAt(generatedAtIso: string): string {
  const t = new Date(generatedAtIso).getTime();
  return new Date(t + HOT_TTL_MINUTES * 60 * 1000).toISOString();
}

function startOfTodayUTC(): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function startOfDayUTC(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

// Re-export shared types for convenience — components import from this
// module rather than reaching into `path.ts` directly when consuming
// the view-model.
export type { HeroAction, PathViewModel };
