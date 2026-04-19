import { db } from "@/lib/db";
import { similarity } from "@/lib/services/question-critic";
import type {
  ParsedSyllabus,
  ParsedKeyDate,
  LinkedSyllabus,
  LinkedWeek,
  LinkedLesson,
  LinkedKeyDate,
  LinkedEntityRef,
} from "@/lib/types/syllabus";
import type { LinkSource } from "@/generated/prisma/client";

// ───────────────────────────────────────────────────────────────────────────
//  syllabus-linker.ts
//
//  Stage 2 of the syllabus pipeline: resolve extracted entity names per
//  lesson against the course's existing Topic / Concept / LearningObjective
//  rows. Precedence: EXACT → FUZZY → UNLINKED. We deliberately do NOT
//  auto-create new taxonomy rows — syllabus is secondary to materials.
//
//  The linker NEVER calls an LLM. AI_INFERRED links only appear when the
//  parser itself emits a name that exactly matches an existing entity while
//  the prompt hint list was populated — that's captured here as EXACT.
//  (The plan reserves AI_INFERRED for a future LLM-self-report pass.)
// ───────────────────────────────────────────────────────────────────────────

const FUZZY_THRESHOLD = 0.75; // Jaccard score on tokenized names. Tuned to
// pair "Stacks and Queues" ↔ "Stacks & Queues" without pairing unrelated
// things like "Arrays" ↔ "Strings".

export interface CourseTaxonomy {
  topics: { id: string; name: string }[];
  concepts: { id: string; name: string }[];
  objectives: { id: string; code: string; description: string }[];
}

export async function loadCourseTaxonomy(courseId: string): Promise<CourseTaxonomy> {
  const [topics, concepts, objectives] = await Promise.all([
    db.topic.findMany({
      where: { courseId },
      select: { id: true, name: true },
    }),
    db.concept.findMany({
      where: { courseId },
      select: { id: true, name: true },
    }),
    db.learningObjective.findMany({
      where: { courseId },
      select: { id: true, code: true, description: true },
    }),
  ]);
  return { topics, concepts, objectives };
}

export interface LinkSyllabusArgs {
  parsed: ParsedSyllabus;
  taxonomy: CourseTaxonomy;
}

/** Resolve extracted entity names in `parsed` against `taxonomy`. Pure
 *  function — easy to unit-test with a hand-built taxonomy. */
export function linkSyllabusEntitiesToCourse(args: LinkSyllabusArgs): LinkedSyllabus {
  const { parsed, taxonomy } = args;
  const weeks: LinkedWeek[] = parsed.weeks.map((w) => ({
    ...w,
    lessons: w.lessons.map((l): LinkedLesson => ({
      ...l,
      topics: l.topics.map((name) => linkOne(name, taxonomy.topics, (t) => t.name)),
      concepts: l.concepts.map((name) => linkOne(name, taxonomy.concepts, (c) => c.name)),
      objectives: l.objectives.map((name) => {
        // Learning objectives match on description (usually a full sentence)
        // OR on the short code (e.g. "LO-3.2"). We check code first (exact
        // only — codes are specific), then fall back to description for the
        // fuzzy path, which handles the common "syllabus describes the
        // objective text inline" case.
        const trimmed = name.trim();
        const lowered = trimmed.toLowerCase();
        const byCode = taxonomy.objectives.find((o) => o.code.toLowerCase() === lowered);
        if (byCode) {
          return {
            extractedName: trimmed,
            id: byCode.id,
            linkSource: "EXACT" as const,
            linkConfidence: 1,
          };
        }
        return linkOne(name, taxonomy.objectives, (o) => o.description);
      }),
    })),
  }));

  // Link each graded deliverable's free-text `skills` list against both
  // Topic and Concept taxonomies. A skill name can legitimately correspond
  // to either (e.g. "Arrays" is a topic; "Base case" is a concept), so we
  // check both and keep the stronger match on each side. Entries that
  // didn't match anywhere are surfaced as UNLINKED under `concepts` so
  // the professor-review UI can resolve them in one place.
  const keyDates: LinkedKeyDate[] = parsed.keyDates.map((kd) =>
    linkKeyDateEntities(kd, taxonomy)
  );

  return { ...parsed, weeks, keyDates };
}

/** Per-keydate linker. Exposed for unit tests and direct use from the
 *  materialize path. Free-text skills are matched against Topic and
 *  Concept taxonomies independently. */
export function linkKeyDateEntities(
  kd: ParsedKeyDate,
  taxonomy: CourseTaxonomy
): LinkedKeyDate {
  const topics: LinkedEntityRef[] = [];
  const concepts: LinkedEntityRef[] = [];
  const rank: Record<LinkSource, number> = {
    EXACT: 3,
    MANUAL: 3,
    FUZZY: 2,
    AI_INFERRED: 2,
    UNLINKED: 0,
  };
  for (const name of kd.skills ?? []) {
    const tMatch = linkOne(name, taxonomy.topics, (t) => t.name);
    const cMatch = linkOne(name, taxonomy.concepts, (c) => c.name);
    const tRank = rank[tMatch.linkSource];
    const cRank = rank[cMatch.linkSource];
    if (tRank > 0 && tRank >= cRank) topics.push(tMatch);
    if (cRank > 0 && cRank >= tRank) concepts.push(cMatch);
    if (tRank === 0 && cRank === 0) {
      // Neither side matched. Park the unlinked name under concepts so the
      // unlinked-review UI has one canonical place to surface it.
      concepts.push(cMatch);
    }
  }
  return {
    type: kd.type,
    title: kd.title,
    description: kd.description,
    date: kd.date,
    endDate: kd.endDate,
    gradeWeight: kd.gradeWeight,
    weightDisplay: kd.weightDisplay,
    specText: kd.specText,
    rubricCriteria: kd.rubricCriteria,
    partnerMode: kd.partnerMode,
    estimatedHours: kd.estimatedHours,
    // Phase A: passthrough. Parser extracts coverage (week numbers the
    // deliverable tests); linker doesn't resolve these since they're
    // scalar integers, not entity names. Materializer persists as-is.
    coverage: kd.coverage,
    topics,
    concepts,
  };
}

function linkOne<T>(
  extractedName: string,
  candidates: T[],
  nameOf: (c: T) => string
): LinkedEntityRef {
  const clean = extractedName.trim();
  if (clean.length === 0) {
    return {
      extractedName: clean,
      id: null,
      linkSource: "UNLINKED" as LinkSource,
      linkConfidence: null,
    };
  }

  // 1. EXACT — case-insensitive strict equal.
  const lowered = clean.toLowerCase();
  for (const c of candidates) {
    if (nameOf(c).trim().toLowerCase() === lowered) {
      return {
        extractedName: clean,
        id: getId(c),
        linkSource: "EXACT" as LinkSource,
        linkConfidence: 1.0,
      };
    }
  }

  // 2. FUZZY — Jaccard on tokens; keep the best match above threshold.
  let best: { id: string; score: number } | null = null;
  for (const c of candidates) {
    const s = similarity(clean, nameOf(c));
    if (s >= FUZZY_THRESHOLD && (!best || s > best.score)) {
      best = { id: getId(c), score: s };
    }
  }
  if (best) {
    return {
      extractedName: clean,
      id: best.id,
      linkSource: "FUZZY" as LinkSource,
      linkConfidence: Number(best.score.toFixed(3)),
    };
  }

  // 3. UNLINKED — surface in the review UI.
  return {
    extractedName: clean,
    id: null,
    linkSource: "UNLINKED" as LinkSource,
    linkConfidence: null,
  };
}

function getId<T>(c: T): string {
  return (c as unknown as { id: string }).id;
}
