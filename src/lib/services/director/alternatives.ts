import { db } from "@/lib/db";

/**
 * UX Wave 2 — alternative actions surfaced when a student clicks "Skip"
 * on the Today hero.
 *
 * Atlas's planner returns a single best-next-action; the Tactician
 * sometimes records up to 2 alternatives in the most recent
 * `DirectorTick.trace` (when the council deliberated between options).
 * This helper returns those, falling back to a small heuristic set
 * derived from the planner's mountain (next-2-lowest-mastery concepts)
 * when no Tactician alternatives are available.
 */

export type AlternativeAction = {
  id: string;
  kind: "review" | "session" | "mission";
  title: string;
  why: string;
  estimatedMinutes: number;
  conceptId: string | null;
};

export async function getAlternatives(args: {
  studentId: string;
  courseId: string;
  /** When supplied, alternatives that match this id are filtered out. */
  excludeConceptId?: string | null;
}): Promise<AlternativeAction[]> {
  const tactical = await readTactician(args.studentId, args.courseId);
  if (tactical.length > 0) {
    return tactical
      .filter((a) => !args.excludeConceptId || a.conceptId !== args.excludeConceptId)
      .slice(0, 2);
  }
  return mountainHeuristic(args);
}

async function readTactician(
  studentId: string,
  courseId: string,
): Promise<AlternativeAction[]> {
  let row;
  try {
    row = await db.directorTick.findFirst({
      where: { studentId, courseId },
      orderBy: { createdAt: "desc" },
      select: { trace: true },
    });
  } catch {
    return [];
  }
  if (!row?.trace || typeof row.trace !== "object") return [];
  const t = row.trace as Record<string, unknown>;

  // The trace shape is loose; we accept either `alternatives` at the top
  // level or nested under `tactician`.
  const candidates =
    (Array.isArray(t.alternatives) ? t.alternatives : null) ??
    (t.tactician && typeof t.tactician === "object"
      ? (t.tactician as Record<string, unknown>).alternatives
      : null);
  if (!Array.isArray(candidates)) return [];

  return (candidates as unknown[])
    .map((c, i) => coerceAlternative(c, `tactician-${i}`))
    .filter((a): a is AlternativeAction => a !== null);
}

async function mountainHeuristic(args: {
  studentId: string;
  courseId: string;
  excludeConceptId?: string | null;
}): Promise<AlternativeAction[]> {
  // Pull the two lowest-mastery non-mastered concepts from the student's
  // BKT KnowledgeState. Cheap, deterministic, no LLM call.
  let states;
  try {
    states = await db.knowledgeState.findMany({
      where: {
        studentId: args.studentId,
        courseId: args.courseId,
        ...(args.excludeConceptId ? { conceptId: { not: args.excludeConceptId } } : {}),
      },
      orderBy: { pKnown: "asc" },
      take: 4,
      include: { concept: { select: { id: true, name: true } } },
    });
  } catch {
    return [];
  }
  return states.slice(0, 2).map((s, i) => ({
    id: `heuristic-${s.conceptId}-${i}`,
    kind: "session",
    title: `Practice ${s.concept?.name ?? "this concept"}`,
    why: `Atlas estimates you're at ${(Number(s.pKnown) * 100).toFixed(0)}% on this concept.`,
    estimatedMinutes: 15,
    conceptId: s.conceptId,
  }));
}

function coerceAlternative(v: unknown, id: string): AlternativeAction | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const kindStr = typeof r.kind === "string" ? r.kind : "session";
  const kind: AlternativeAction["kind"] =
    kindStr === "review" || kindStr === "mission" ? kindStr : "session";
  if (typeof r.title !== "string") return null;
  return {
    id: typeof r.id === "string" ? r.id : id,
    kind,
    title: r.title,
    why: typeof r.why === "string" ? r.why : "",
    estimatedMinutes:
      typeof r.estimatedMinutes === "number" ? Math.max(1, r.estimatedMinutes) : 15,
    conceptId: typeof r.conceptId === "string" ? r.conceptId : null,
  };
}
