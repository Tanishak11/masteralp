import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import type {
  SyllabusSourceType,
  SyllabusKeyDateType,
} from "@/generated/prisma/client";
import type {
  LinkedSyllabus,
  LinkedLesson,
  LinkedKeyDate,
  LinkedEntityRef,
} from "@/lib/types/syllabus";

/** Which SyllabusKeyDateType values represent graded deliverables. Used to
 *  set `isGraded` at materialize time — a derived field so queries don't
 *  need to re-evaluate the type set. Backfilled in the migration. */
const GRADED_TYPES: ReadonlySet<SyllabusKeyDateType> = new Set<SyllabusKeyDateType>([
  "EXAM",
  "MIDTERM",
  "FINAL",
  "ASSIGNMENT_DUE",
  "PROJECT_DUE",
]);

// Prisma's default interactive-transaction timeout is 5 seconds, which isn't
// enough to create a 15-week syllabus (weeks + lessons + junction tables +
// keydates = often 100+ inserts) over a pooled Supabase connection. Bumping
// to 60s covers even pathological cases without masking real hangs.
const TX_TIMEOUT_MS = 60_000;
const TX_MAX_WAIT_MS = 10_000;

// ───────────────────────────────────────────────────────────────────────────
//  syllabus-materializer.ts
//
//  Stage 3: persist a LinkedSyllabus into the database. Wraps every write
//  in a single transaction so the Syllabus row and its nested weeks /
//  lessons / junctions / keydates are atomic — a crash leaves no partial
//  trees behind.
// ───────────────────────────────────────────────────────────────────────────

export interface MaterializeArgs {
  courseId: string;
  linked: LinkedSyllabus;
  source: {
    type: SyllabusSourceType;
    materialId?: string | null;
    rawText: string;
  };
  title: string;
  modelUsed: string | null;
  /** Optional metadata. If present we set parseStatus=NEEDS_REVIEW so the
   *  UI pushes the professor toward the review flow. */
  needsReview?: boolean;
}

/** Creates a fresh Syllabus row (and all its children) for a course. Throws
 *  if a syllabus already exists — caller must delete/reparse through the
 *  dedicated route. */
export async function materializeSyllabus(args: MaterializeArgs): Promise<string> {
  const { courseId, linked, source, title, modelUsed, needsReview } = args;

  // Derive term dates — prefer the LLM output, fall back to the earliest
  // week startDate and latest week endDate, fall back to today + 16 weeks.
  const { termStart, termEnd } = deriveTermDates(linked);

  return db.$transaction(
    async (tx) => {
    const syllabus = await tx.syllabus.create({
      data: {
        courseId,
        title,
        termStartDate: termStart,
        termEndDate: termEnd,
        sourceType: source.type,
        sourceMaterialId: source.materialId ?? null,
        sourceRawText: source.rawText,
        parseStatus: needsReview ? "NEEDS_REVIEW" : "READY",
        parseVersion: 1,
        parseModel: modelUsed ?? null,
        isPublished: false,
        gradeBreakdown: (linked.gradeBreakdown as unknown as Prisma.InputJsonValue) ?? undefined,
      },
    });

    for (const w of linked.weeks) {
      const { startDate, endDate } = resolveWeekDates(w, termStart);
      const week = await tx.syllabusWeek.create({
        data: {
          syllabusId: syllabus.id,
          weekNumber: w.weekNumber,
          startDate,
          endDate,
          title: w.title ?? null,
          theme: w.theme ?? null,
          isBreak: w.isBreak,
          sortOrder: w.weekNumber,
        },
      });

      for (const l of w.lessons) {
        const lesson = await tx.syllabusLesson.create({
          data: {
            syllabusId: syllabus.id,
            weekId: week.id,
            lessonNumber: l.lessonNumber,
            globalLessonNumber: l.globalLessonNumber,
            kind: l.kind,
            title: l.title,
            summary: l.summary ?? null,
            scheduledAt: l.scheduledAt ? new Date(l.scheduledAt) : null,
            durationMinutes: l.durationMinutes,
            sortOrder: l.lessonNumber,
          },
        });
        await writeLessonJunctions(tx, lesson.id, l);
      }
    }

    for (const kd of linked.keyDates) {
      const row = await tx.syllabusKeyDate.create({
        data: buildKeyDateData(syllabus.id, kd),
      });
      await writeKeyDateJunctions(tx, row.id, kd);
    }

    return syllabus.id;
    },
    { timeout: TX_TIMEOUT_MS, maxWait: TX_MAX_WAIT_MS }
  );
}

/** Used by `/reparse` — wipes all children and re-creates them from the new
 *  LinkedSyllabus, preserving the Syllabus row's id, `isPublished` flag,
 *  and `sourceRawText`. */
export async function replaceSyllabusChildren(args: {
  syllabusId: string;
  linked: LinkedSyllabus;
  modelUsed: string | null;
  needsReview?: boolean;
}): Promise<void> {
  const { syllabusId, linked, modelUsed, needsReview } = args;

  await db.$transaction(
    async (tx) => {
    // Cascade deletes handle lesson junctions + keydates + weeks.
    await tx.syllabusWeek.deleteMany({ where: { syllabusId } });
    await tx.syllabusKeyDate.deleteMany({ where: { syllabusId } });

    const existing = await tx.syllabus.findUnique({
      where: { id: syllabusId },
      select: { termStartDate: true, termEndDate: true, parseVersion: true },
    });
    const { termStart, termEnd } = deriveTermDates(linked, existing);

    await tx.syllabus.update({
      where: { id: syllabusId },
      data: {
        termStartDate: termStart,
        termEndDate: termEnd,
        parseStatus: needsReview ? "NEEDS_REVIEW" : "READY",
        parseVersion: { increment: 1 },
        parseModel: modelUsed ?? null,
        parseError: null,
        // Always replace: if the reparse didn't emit a gradeBreakdown, clear
        // the old one so it doesn't linger out of sync with the new parse.
        gradeBreakdown: linked.gradeBreakdown
          ? (linked.gradeBreakdown as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });

    for (const w of linked.weeks) {
      const { startDate, endDate } = resolveWeekDates(w, termStart);
      const week = await tx.syllabusWeek.create({
        data: {
          syllabusId,
          weekNumber: w.weekNumber,
          startDate,
          endDate,
          title: w.title ?? null,
          theme: w.theme ?? null,
          isBreak: w.isBreak,
          sortOrder: w.weekNumber,
        },
      });

      for (const l of w.lessons) {
        const lesson = await tx.syllabusLesson.create({
          data: {
            syllabusId,
            weekId: week.id,
            lessonNumber: l.lessonNumber,
            globalLessonNumber: l.globalLessonNumber,
            kind: l.kind,
            title: l.title,
            summary: l.summary ?? null,
            scheduledAt: l.scheduledAt ? new Date(l.scheduledAt) : null,
            durationMinutes: l.durationMinutes,
            sortOrder: l.lessonNumber,
          },
        });
        await writeLessonJunctions(tx, lesson.id, l);
      }
    }

    for (const kd of linked.keyDates) {
      const row = await tx.syllabusKeyDate.create({
        data: buildKeyDateData(syllabusId, kd),
      });
      await writeKeyDateJunctions(tx, row.id, kd);
    }
    },
    { timeout: TX_TIMEOUT_MS, maxWait: TX_MAX_WAIT_MS }
  );
}

async function writeLessonJunctions(
  tx: Prisma.TransactionClient,
  lessonId: string,
  lesson: LinkedLesson
) {
  // Dedupe extracted names per-lesson so the unique constraint doesn't trip.
  const dedupedTopics = dedupeRefs(lesson.topics);
  for (const r of dedupedTopics) {
    await tx.syllabusLessonTopic.create({
      data: {
        lessonId,
        topicId: r.id,
        extractedName: r.extractedName,
        linkSource: r.linkSource,
        linkConfidence: r.linkConfidence,
      },
    });
  }
  const dedupedConcepts = dedupeRefs(lesson.concepts);
  for (const r of dedupedConcepts) {
    await tx.syllabusLessonConcept.create({
      data: {
        lessonId,
        conceptId: r.id,
        extractedName: r.extractedName,
        linkSource: r.linkSource,
        linkConfidence: r.linkConfidence,
      },
    });
  }
  const dedupedObjectives = dedupeRefs(lesson.objectives);
  for (const r of dedupedObjectives) {
    await tx.syllabusLessonObjective.create({
      data: {
        lessonId,
        objectiveId: r.id,
        extractedName: r.extractedName,
        linkSource: r.linkSource,
        linkConfidence: r.linkConfidence,
      },
    });
  }
}

/** Build the `data` payload for a SyllabusKeyDate row from a LinkedKeyDate.
 *  Extracted so the initial-create and reparse paths stay in lockstep —
 *  add a field once here and both paths pick it up. */
function buildKeyDateData(
  syllabusId: string,
  kd: LinkedKeyDate
): Prisma.SyllabusKeyDateUncheckedCreateInput {
  return {
    syllabusId,
    type: kd.type,
    title: kd.title,
    description: kd.description ?? null,
    date: new Date(kd.date),
    endDate: kd.endDate ? new Date(kd.endDate) : null,
    gradeWeight: kd.gradeWeight ?? null,
    weightDisplay: kd.weightDisplay ?? null,
    specText: kd.specText ?? null,
    rubricCriteria: kd.rubricCriteria
      ? (kd.rubricCriteria as unknown as Prisma.InputJsonValue)
      : Prisma.JsonNull,
    // Preserve the pre-link free-text skills list so the UI can render the
    // professor's original names alongside the resolved junction rows.
    skillsRequired: kd.topics.concat(kd.concepts).length > 0
      ? ([
          ...kd.topics.map((t) => t.extractedName),
          ...kd.concepts.map((c) => c.extractedName),
        ] as unknown as Prisma.InputJsonValue)
      : Prisma.JsonNull,
    partnerMode: kd.partnerMode ?? null,
    estimatedHours: kd.estimatedHours ?? null,
    isGraded: GRADED_TYPES.has(kd.type),
  };
}

async function writeKeyDateJunctions(
  tx: Prisma.TransactionClient,
  keyDateId: string,
  kd: LinkedKeyDate
): Promise<void> {
  const seenTopics = new Set<string>();
  for (const ref of kd.topics) {
    const key = ref.extractedName.trim().toLowerCase();
    if (!key || seenTopics.has(key)) continue;
    seenTopics.add(key);
    await tx.syllabusKeyDateTopic.create({
      data: {
        keyDateId,
        topicId: ref.id,
        extractedName: ref.extractedName,
        linkSource: ref.linkSource,
        linkConfidence: ref.linkConfidence,
      },
    });
  }
  const seenConcepts = new Set<string>();
  for (const ref of kd.concepts) {
    const key = ref.extractedName.trim().toLowerCase();
    if (!key || seenConcepts.has(key)) continue;
    seenConcepts.add(key);
    await tx.syllabusKeyDateConcept.create({
      data: {
        keyDateId,
        conceptId: ref.id,
        extractedName: ref.extractedName,
        linkSource: ref.linkSource,
        linkConfidence: ref.linkConfidence,
      },
    });
  }
}

function dedupeRefs(refs: LinkedEntityRef[]): LinkedEntityRef[] {
  const seen = new Set<string>();
  const out: LinkedEntityRef[] = [];
  for (const r of refs) {
    const key = r.extractedName.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

/** Resolve a week's startDate/endDate.
 *
 *  Prior behavior was to default missing startDate → `termStart` for EVERY
 *  missing-date week, which cloned Week 1's range onto every null-date week
 *  (the pre-repair SCS47 bug). Fix: when the LLM omits dates, compute them
 *  from `termStart + (weekNumber-1)*7 days`. This makes a missing-date parse
 *  produce a reasonable evenly-distributed calendar instead of piling every
 *  week on top of Week 1.
 *
 *  If only one of startDate/endDate is present we respect the provided one
 *  and fill the other at +/- 6 days.
 */
function resolveWeekDates(
  w: { weekNumber: number; startDate: string | null; endDate: string | null },
  termStart: Date
): { startDate: Date; endDate: Date } {
  const DAY_MS = 86400_000;
  const explicitStart = w.startDate ? new Date(w.startDate) : null;
  const explicitEnd = w.endDate ? new Date(w.endDate) : null;

  // Happy path: both dates present and valid.
  if (
    explicitStart && Number.isFinite(explicitStart.getTime()) &&
    explicitEnd && Number.isFinite(explicitEnd.getTime())
  ) {
    return { startDate: explicitStart, endDate: explicitEnd };
  }

  // Compute an evenly-distributed default from termStart + weekNumber so a
  // series of missing-date weeks doesn't collapse to the same day.
  const defaultStart = new Date(termStart.getTime() + (w.weekNumber - 1) * 7 * DAY_MS);
  const defaultEnd = new Date(defaultStart.getTime() + 6 * DAY_MS);

  if (explicitStart && Number.isFinite(explicitStart.getTime())) {
    return {
      startDate: explicitStart,
      endDate: explicitEnd && Number.isFinite(explicitEnd.getTime())
        ? explicitEnd
        : new Date(explicitStart.getTime() + 6 * DAY_MS),
    };
  }
  if (explicitEnd && Number.isFinite(explicitEnd.getTime())) {
    return {
      startDate: new Date(explicitEnd.getTime() - 6 * DAY_MS),
      endDate: explicitEnd,
    };
  }
  return { startDate: defaultStart, endDate: defaultEnd };
}

function deriveTermDates(
  linked: LinkedSyllabus,
  fallback?: { termStartDate: Date; termEndDate: Date } | null
): { termStart: Date; termEnd: Date } {
  let start: Date | null = null;
  let end: Date | null = null;

  if (linked.termStartDate) start = new Date(linked.termStartDate);
  if (linked.termEndDate) end = new Date(linked.termEndDate);

  if (!start || !Number.isFinite(start.getTime())) {
    for (const w of linked.weeks) {
      if (w.startDate) {
        const d = new Date(w.startDate);
        if (Number.isFinite(d.getTime())) {
          start = d;
          break;
        }
      }
    }
  }

  if (!end || !Number.isFinite(end.getTime())) {
    for (let i = linked.weeks.length - 1; i >= 0; i--) {
      const w = linked.weeks[i];
      if (w.endDate) {
        const d = new Date(w.endDate);
        if (Number.isFinite(d.getTime())) {
          end = d;
          break;
        }
      }
    }
  }

  if ((!start || !end) && fallback) {
    start ??= fallback.termStartDate;
    end ??= fallback.termEndDate;
  }

  // Last-resort defaults — today + a 16-week term. Caller shows warnings.
  if (!start) start = new Date();
  if (!end) end = new Date(start.getTime() + 16 * 7 * 86400_000);

  return { termStart: start, termEnd: end };
}
