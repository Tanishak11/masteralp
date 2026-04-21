import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";
import { retrieveChunks, buildSourceContext } from "@/lib/services/retrieval";
import {
  resolveAnchorsForTopics,
  type MaterialAnchor,
} from "@/lib/services/material-grounding";
import {
  repairBias,
  splitPublicAndKey,
  type AnswerKeyEntry,
} from "@/lib/services/question-hygiene";
import {
  createPracticeSession,
  validatePracticeQuestions,
  type StoredPracticeQuestion,
} from "@/lib/services/practice-session";
import type {
  PracticeQuestion,
  SourceReference,
} from "@/lib/types/study-plan";

// ───────────────────────────────────────────────────────────────────────────
//  Cold-start study plan generator.
//
//  Problem this solves:
//
//  The existing `generateStudyPlan` requires assessment data — it loads
//  ConceptMastery + TopicMastery, filters to score < 80, and bails if there
//  are no entries. That means a student who has never taken an assessment
//  sees the empty state forever, even though we already have rich content
//  to work with: their professor's uploaded materials, the analyzed topics,
//  and the extracted concepts.
//
//  This service builds a "day 1" study plan from those signals alone:
//
//    1. Discover the most foundational topics in the course materials
//    2. Ground each topic in real material chunks via the existing
//       resolveAnchorsForTopics + retrieval pipeline
//    3. Generate friendly, curiosity-driven explanations + 2 practice
//       questions per topic via the AI provider — framed as "learn this,
//       it's interesting" rather than "you got this wrong"
//    4. Add a final warm-up quiz mission that pulls 8 mixed questions
//       across all the topics so the student has an obvious "test what
//       you know" entry point
//    5. Persist as a normal StudyPlan so the existing UI renders it
//       identically to an assessment-grounded plan
//
//  When the student later submits an assessment, the existing
//  generateStudyPlan() upserts on (studentId, courseId) and naturally
//  replaces the cold-start plan with a sharper one — no special handoff.
//
//  We mark the plan with materialContext.kind = "cold_start" so the UI
//  can subtly show "Plan ready · take an assessment to dial it in" if
//  we ever want that affordance, and so analytics can distinguish
//  cold-start engagement from assessment-driven engagement.
// ───────────────────────────────────────────────────────────────────────────

export interface ColdStartResult {
  status:
    | "created"
    | "skipped_already_has_plan"
    | "skipped_no_materials"
    | "skipped_no_topics"
    | "failed";
  planId?: string;
  missionCount?: number;
  reason?: string;
}

interface DiscoveredTopic {
  name: string;
  importance: "HIGH" | "MEDIUM" | "LOW";
  description?: string;
  source: "course_topic" | "material_topic" | "material_takeaway";
}

const TARGET_TOPIC_COUNT = 5; // sweet spot — enough to feel meaningful, not overwhelming
const MAX_QUESTIONS_PER_TOPIC = 2;
const WARMUP_QUESTION_COUNT = 8;

/**
 * Generate a day-1 study plan for a single (student, course) pair.
 * Idempotent: if an active plan already exists, returns
 * `skipped_already_has_plan` unless `force: true` is passed.
 */
export async function generateColdStartPlan(
  studentId: string,
  courseId: string,
  options: { force?: boolean } = {}
): Promise<ColdStartResult> {
  // 1. Bail fast if there's already an active plan (assessment-driven or
  //    a previous cold-start). The whole point of cold-start is "fill in
  //    when nothing else has".
  if (!options.force) {
    const existing = await db.studyPlan.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
      select: { id: true, status: true },
    });
    if (existing && existing.status === "ACTIVE") {
      return { status: "skipped_already_has_plan", planId: existing.id };
    }
  }

  // 2. Find the materials we can ground the plan in. We need at least
  //    one READY material (student or professor) to do anything useful.
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId } },
    include: {
      course: { select: { id: true, title: true, code: true, professorId: true } },
    },
  });

  if (!enrollment) {
    return { status: "skipped_no_materials", reason: "Not enrolled" };
  }

  const professorIds = enrollment.course.professorId
    ? [enrollment.course.professorId]
    : [];

  const [studentMaterials, professorMaterials] = await Promise.all([
    db.material.findMany({
      where: { userId: studentId, courseId, processingStatus: "READY" },
      select: { id: true, title: true, userId: true },
    }),
    professorIds.length > 0
      ? db.material.findMany({
          where: {
            userId: { in: professorIds },
            courseId,
            processingStatus: "READY",
          },
          select: { id: true, title: true, userId: true },
        })
      : Promise.resolve([]),
  ]);

  const allMaterials = [...studentMaterials, ...professorMaterials];
  const allMaterialIds = allMaterials.map((m) => m.id);

  if (allMaterialIds.length === 0) {
    return { status: "skipped_no_materials", reason: "No READY materials" };
  }

  // 3. Discover candidate topics — three signals, in order of trust:
  //    a) Topics defined directly on the Course (Topic table) — these are
  //       the canonical curriculum, set by the professor or extracted
  //       during course setup.
  //    b) Per-material extracted topics ranked by importance.
  //    c) Material insight key takeaways as a final fallback (only used
  //       if a) and b) are empty).
  const discovered = await discoverTopics(courseId, allMaterialIds);

  if (discovered.length === 0) {
    return {
      status: "skipped_no_topics",
      reason: "Materials are READY but no topics or takeaways extracted yet",
    };
  }

  const topTopics = discovered.slice(0, TARGET_TOPIC_COUNT);
  const topicNames = topTopics.map((t) => t.name);

  // 4. Resolve per-topic anchors so each mission can deep-link to the
  //    exact section of the right material. Best-effort — if the resolver
  //    fails for any reason, we still build the plan with text-only
  //    source references.
  const topicAnchorMap = new Map<string, MaterialAnchor[]>();
  try {
    const resolutions = await resolveAnchorsForTopics(topicNames, {
      courseId,
      userId: studentId,
      allowedUserIds: [studentId, ...professorIds],
      materialIds: allMaterialIds,
      perTopicLimit: 3,
    });
    for (const res of resolutions) {
      topicAnchorMap.set(res.topic.toLowerCase(), res.anchors);
    }
  } catch (err) {
    logger.warn("Cold-start: failed to resolve anchors", {
      studentId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // 5. Pull a focused set of source chunks for the LLM. This is the same
  //    retrieval pipeline used by the assessment-driven plan, just with
  //    different hints — we feed in the discovered topics directly.
  const chunks = await retrieveChunks({
    materialIds: allMaterialIds,
    query: topicNames.join(" "),
    topicHints: topicNames,
    conceptHints: [],
    topK: 32,
    userId: studentId,
    allowedUserIds: [studentId, ...professorIds],
  });

  const sourceContext = buildSourceContext(chunks, 8500);

  // 6. Call the AI provider to generate friendly explanations + practice
  //    questions for each topic. Falls back to a deterministic builder
  //    if the AI is unavailable.
  const aiPlan = await generateColdStartAIContent({
    courseTitle: enrollment.course.title,
    courseCode: enrollment.course.code,
    topics: topTopics,
    sourceContext,
  });

  // 7. Build the missions. Each topic becomes a "Start: <topic>" mission;
  //    we add a final warm-up quiz mission that uses validated practice
  //    questions sampled across all topics.
  interface MissionInput {
    topicId?: string;
    type: "GAP_FILL" | "PRACTICE_DRILL";
    title: string;
    description: string;
    explanation?: string;
    sourceAttribution?: SourceReference[];
    difficulty: string;
    estimatedMinutes: number;
    priority: number;
    rationale: string;
    /** Public questions stored on the mission row (no answer keys). */
    publicQuestions?: StoredPracticeQuestion[];
    /** Private answer key persisted on a GeneratedContent session row. */
    answerKey?: AnswerKeyEntry[];
    items: { type: string; title: string }[];
    sortOrder: number;
    masteryScore: number;
  }

  const missions: MissionInput[] = [];
  let sortIdx = 0;
  const batchSeed = `${studentId}::${courseId}::cold-start::${Date.now()}`;

  for (let i = 0; i < topTopics.length; i++) {
    const topic = topTopics[i];
    const aiTopic = aiPlan?.topics.find(
      (t) =>
        t.name.toLowerCase() === topic.name.toLowerCase() ||
        t.name.toLowerCase().includes(topic.name.toLowerCase()) ||
        topic.name.toLowerCase().includes(t.name.toLowerCase())
    );

    const anchors = topicAnchorMap.get(topic.name.toLowerCase()) ?? [];
    const sourceAttribution: SourceReference[] = anchors.map((a) => ({
      materialId: a.materialId,
      materialTitle: a.materialTitle,
      chunkId: a.chunkId,
      sectionTitle: a.sectionTitle ?? undefined,
      pageNumber: a.pageNumber ?? undefined,
      role: a.role,
      matchReason: a.matchReason,
      confidence: a.confidence,
      snippet: a.snippet,
    }));

    const explanation = aiTopic
      ? formatColdStartExplanation(aiTopic)
      : buildFallbackExplanation(topic, enrollment.course.title);

    // Bias-repair the AI's MC answers BEFORE we hand them to the student
    // — same hygiene pipeline the assessment generator uses, so cold-start
    // questions don't all land on B.
    const rawQuestions =
      aiTopic?.practiceQuestions?.slice(0, MAX_QUESTIONS_PER_TOPIC) ??
      buildFallbackPractice(topic);

    const validation = validatePracticeQuestions(rawQuestions);
    const validQs =
      validation.accepted.length > 0
        ? validation.accepted
        : buildFallbackPractice(topic);

    // repairBias requires every question to satisfy HygieneQuestion (must
    // have a `type`). Map our PracticeQuestion shape into that contract,
    // assigning a stable id for the seeded shuffler.
    const seededQs = validQs.map((q, idx) => ({
      id: idx,
      type: q.type ?? "MULTIPLE_CHOICE",
      prompt: q.prompt,
      options: q.options,
      correctIndex: q.correctIndex,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      topic: q.topic,
      difficulty: q.difficulty,
      rationale: q.rationale,
      sourceReference: q.sourceReference,
    }));
    const repair = repairBias(seededQs, `${batchSeed}::${topic.name}`);

    const publicQuestions: StoredPracticeQuestion[] = [];
    const answerKey: AnswerKeyEntry[] = [];
    for (let qi = 0; qi < repair.repaired.length; qi++) {
      const split = splitPublicAndKey(repair.repaired[qi]);
      const pub = split.publicQ as Record<string, unknown>;
      publicQuestions.push({
        id: qi,
        type: (pub.type as string) ?? "MULTIPLE_CHOICE",
        prompt: (pub.prompt as string) ?? "",
        options: pub.options as string[] | undefined,
        topic: (pub.topic as string) ?? topic.name,
        difficulty: (pub.difficulty as string) ?? "EASY",
        sourceReference: pub.sourceReference as string | undefined,
      });
      answerKey.push(split.key);
    }

    missions.push({
      type: "GAP_FILL",
      title: `Start: ${topic.name}`,
      description:
        aiTopic?.rationale ??
        `Foundation topic from your ${enrollment.course.code} materials. Build a baseline before you take your first assessment.`,
      explanation,
      sourceAttribution: sourceAttribution.length > 0 ? sourceAttribution : undefined,
      difficulty: topic.importance === "HIGH" ? "MEDIUM" : "EASY",
      estimatedMinutes: 12,
      // Priority decreases by topic order — first discovered topic is most
      // important. Cold-start missions all sit BELOW assessment-driven
      // missions if they ever co-exist (those start at priority 100+).
      priority: 60 - i * 5,
      rationale:
        topic.source === "course_topic"
          ? `Defined as a core topic in ${enrollment.course.code}.`
          : topic.source === "material_topic"
            ? `Marked ${topic.importance.toLowerCase()} importance in your course materials.`
            : `Highlighted as a key takeaway across your course materials.`,
      publicQuestions,
      answerKey,
      masteryScore: 0,
      items: buildLearnMissionItems(topic.name, sourceAttribution.length > 0),
      sortOrder: sortIdx++,
    });
  }

  // 8. Final mission: a warm-up quiz that mixes one question from each
  //    topic, framed as "see what you already know". This is the FUN
  //    on-ramp — explicitly low stakes, no grade impact, but it gives
  //    the student a clear "what should I do today" answer.
  //
  //    We can't just shuffle the per-topic questions through repairBias
  //    again here, because the public missions only carry the public
  //    question shape (no correctIndex). Instead we mirror the same
  //    questions that were already validated + bias-repaired for each
  //    topic mission, sampling one from each, and reuse the mission's
  //    answer key entry alongside it.
  const warmupPublic: StoredPracticeQuestion[] = [];
  const warmupKey: AnswerKeyEntry[] = [];
  for (const m of missions) {
    if (
      m.publicQuestions &&
      m.publicQuestions.length > 0 &&
      m.answerKey &&
      m.answerKey.length > 0
    ) {
      warmupPublic.push({
        ...m.publicQuestions[0],
        id: warmupPublic.length,
        topic: m.title.replace(/^Start:\s*/, ""),
      });
      warmupKey.push(m.answerKey[0]);
    }
    if (warmupPublic.length >= WARMUP_QUESTION_COUNT) break;
  }

  if (warmupPublic.length >= 3) {
    missions.push({
      type: "PRACTICE_DRILL",
      title: `Warm-up quiz: ${enrollment.course.code} foundations`,
      description: `A short, low-stakes quiz that touches every topic above. MasterAlp uses your answers to dial in the rest of your plan — no grade, just signal.`,
      explanation: `This warm-up isn't graded. It's how MasterAlp figures out where to focus you first. Answer honestly — guesses help us calibrate your confidence.`,
      difficulty: "EASY",
      estimatedMinutes: 8,
      priority: 30, // below the topic missions, sits at the bottom of the path
      rationale: `Sample one question from each foundation topic so we can sharpen your plan with real signal.`,
      publicQuestions: warmupPublic,
      answerKey: warmupKey,
      masteryScore: 0,
      items: [
        {
          type: "ANSWER_QUESTION",
          title: `Answer ${warmupPublic.length} mixed questions`,
        },
        { type: "CONFIDENCE_CHECK", title: "Rate how confident you felt" },
      ],
      sortOrder: sortIdx++,
    });
  }

  if (missions.length === 0) {
    return {
      status: "failed",
      reason: "No missions could be generated from discovered topics",
    };
  }

  // Re-sort by priority so the upsert order matches the displayed order.
  missions.sort((a, b) => b.priority - a.priority);
  missions.forEach((m, i) => {
    m.sortOrder = i;
  });

  // 9. Persist. Same upsert shape as `generateStudyPlan` so the rest of
  //    the system treats it like any other plan.
  const materialCtx = {
    materialIds: allMaterialIds,
    materialTitles: allMaterials.map((m) => m.title),
    sourceCount: allMaterials.length,
    coverageLevel: chunks.length >= 20 ? "HIGH" : chunks.length >= 5 ? "MEDIUM" : "LOW",
    sources: allMaterials.map((m) => ({
      materialId: m.id,
      title: m.title,
      role: (m.userId === studentId ? "student" : "professor") as
        | "student"
        | "professor",
    })),
    // Marker so the UI / analytics know this came from cold-start. The
    // existing assessment flow will overwrite this when it regenerates.
    kind: "cold_start" as const,
    generatedAt: new Date().toISOString(),
    discoveredTopics: topTopics.map((t) => ({
      name: t.name,
      importance: t.importance,
      source: t.source,
    })),
  };

  const overview =
    aiPlan?.overview ??
    `A starter plan for ${enrollment.course.code}, built from ${allMaterials.length} of your course material${allMaterials.length === 1 ? "" : "s"}. Start with the foundations — when you take your first assessment, MasterAlp will sharpen this plan around your real strengths and gaps.`;

  const existing = await db.studyPlan.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
    select: { version: true },
  });

  const plan = await db.studyPlan.upsert({
    where: { studentId_courseId: { studentId, courseId } },
    update: {
      status: "ACTIVE",
      progressState: "BASELINE_ESTABLISHED",
      overview,
      materialContext: JSON.parse(JSON.stringify(materialCtx)),
      assessmentContext: undefined,
      readinessScore: 0,
      readinessLevel: "NOT_STARTED",
      version: (existing?.version ?? 0) + 1,
      generatedAt: new Date(),
    },
    create: {
      studentId,
      courseId,
      status: "ACTIVE",
      progressState: "BASELINE_ESTABLISHED",
      overview,
      materialContext: JSON.parse(JSON.stringify(materialCtx)),
      assessmentContext: undefined,
      readinessScore: 0,
      readinessLevel: "NOT_STARTED",
      version: 1,
    },
  });

  // Wipe any orphaned missions from a prior version (mirrors the
  // assessment-driven generator's behaviour).
  await db.studyMission.deleteMany({ where: { planId: plan.id } });

  for (const m of missions) {
    const primaryAnchor = (m.sourceAttribution ?? []).find(
      (s) => s.materialId && s.chunkId
    );
    const primaryMaterialId = primaryAnchor?.materialId ?? null;

    const created = await db.studyMission.create({
      data: {
        planId: plan.id,
        topicId: m.topicId ?? null,
        type: m.type,
        title: m.title,
        description: m.description,
        explanation: m.explanation,
        sourceAttribution: m.sourceAttribution
          ? JSON.parse(JSON.stringify(m.sourceAttribution))
          : undefined,
        difficulty: m.difficulty,
        estimatedMinutes: m.estimatedMinutes,
        priority: m.priority,
        rationale: m.rationale,
        // Mission row gets the PUBLIC questions only — no answer keys.
        // The full answer sheet lives on a GeneratedContent session row
        // so the /api/student/practice-grade endpoint can verify answers
        // without ever shipping correctIndex to the browser.
        practiceQuestions: m.publicQuestions
          ? JSON.parse(JSON.stringify(m.publicQuestions))
          : undefined,
        readinessStatus: "NOT_STARTED",
        masteryScore: m.masteryScore,
        sortOrder: m.sortOrder,
        items: {
          create: m.items.map((item, idx) => {
            const isReviewItem = item.type === "REVIEW_MATERIAL";
            return {
              type: item.type as
                | "READ_EXPLANATION"
                | "ANSWER_QUESTION"
                | "REVIEW_MATERIAL"
                | "CONFIDENCE_CHECK"
                | "REFLECTION"
                | "CUSTOM",
              title: item.title,
              sortOrder: idx,
              materialId:
                isReviewItem && primaryMaterialId ? primaryMaterialId : null,
              content:
                isReviewItem && primaryAnchor
                  ? ({
                      chunkId: primaryAnchor.chunkId,
                      sectionTitle: primaryAnchor.sectionTitle,
                      pageNumber: primaryAnchor.pageNumber,
                      matchReason: primaryAnchor.matchReason,
                      snippet: primaryAnchor.snippet,
                    } as unknown as object)
                  : undefined,
            };
          }),
        },
      },
    });

    // Stash the answer key in a private GeneratedContent row so the
    // /api/student/practice-grade endpoint can score answers without
    // ever shipping correctIndex to the client.
    if (
      m.answerKey &&
      m.answerKey.length > 0 &&
      m.publicQuestions &&
      m.publicQuestions.length > 0
    ) {
      try {
        await createPracticeSession(
          studentId,
          {
            title: m.title,
            difficulty: m.difficulty,
            questions: m.publicQuestions,
            topicsCovered: [
              ...new Set(m.publicQuestions.map((q) => q.topic)),
            ],
            materialSourceCount: allMaterials.length,
            materialTitles: allMaterials.map((mm) => mm.title),
            courseId,
          },
          m.answerKey
        );
      } catch (err) {
        logger.warn("Cold-start: failed to create practice session", {
          missionId: created.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  logger.info("Cold-start study plan created", {
    studentId,
    courseId,
    courseCode: enrollment.course.code,
    missionCount: missions.length,
    discoveredTopicCount: topTopics.length,
  });

  return {
    status: "created",
    planId: plan.id,
    missionCount: missions.length,
  };
}

/**
 * For a student, walk every enrolled course and ensure each has a study
 * plan. Skips courses that already have one. Designed to be safe to call
 * from `after()` in a request handler — never throws.
 */
export async function ensureColdStartPlansForStudent(
  studentId: string
): Promise<{ created: string[]; skipped: string[] }> {
  const created: string[] = [];
  const skipped: string[] = [];

  try {
    const enrollments = await db.enrollment.findMany({
      where: { studentId },
      select: { courseId: true },
    });

    for (const enrollment of enrollments) {
      try {
        const result = await generateColdStartPlan(
          studentId,
          enrollment.courseId
        );
        if (result.status === "created") {
          created.push(enrollment.courseId);
        } else {
          skipped.push(enrollment.courseId);
        }
      } catch (err) {
        logger.error("Cold-start failed for course", {
          studentId,
          courseId: enrollment.courseId,
          error: err instanceof Error ? err.message : String(err),
        });
        skipped.push(enrollment.courseId);
      }
    }
  } catch (err) {
    logger.error("ensureColdStartPlansForStudent: top-level failure", {
      studentId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return { created, skipped };
}

// ── Topic discovery ───────────────────────────────────────────────────────

async function discoverTopics(
  courseId: string,
  materialIds: string[]
): Promise<DiscoveredTopic[]> {
  const [courseTopics, materialTopics, materialInsights] = await Promise.all([
    // a) Canonical curriculum topics, if the course has any
    db.topic.findMany({
      where: { courseId },
      select: { name: true },
      orderBy: { sortOrder: "asc" },
    }),
    // b) Per-material extracted topics, ranked by importance
    db.materialTopicEntry.findMany({
      where: { materialId: { in: materialIds } },
      select: { name: true, description: true, importance: true },
      orderBy: { sortOrder: "asc" },
    }),
    // c) Material insights — a fallback bag of "key takeaways" we can
    //    treat as topics if the structured topic lists are empty
    db.materialInsight.findMany({
      where: { materialId: { in: materialIds } },
      select: { keyTakeaways: true },
    }),
  ]);

  const seen = new Map<string, DiscoveredTopic>();

  // Course topics first — they're the highest-trust signal because the
  // professor (or curriculum extractor) explicitly named them.
  for (const t of courseTopics) {
    const key = t.name.toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    seen.set(key, {
      name: t.name,
      importance: "HIGH",
      source: "course_topic",
    });
  }

  // Material-extracted topics second — sort by importance and frequency.
  // Two materials both flagging "linked lists" as HIGH importance is a
  // stronger signal than one material listing it as MEDIUM.
  const mtFreq = new Map<string, { count: number; entry: typeof materialTopics[number] }>();
  for (const mt of materialTopics) {
    const key = mt.name.toLowerCase().trim();
    if (!key) continue;
    const existing = mtFreq.get(key);
    if (existing) {
      existing.count += 1;
      // Prefer the higher-importance entry if frequencies tie
      if (
        importanceRank(mt.importance) > importanceRank(existing.entry.importance)
      ) {
        existing.entry = mt;
      }
    } else {
      mtFreq.set(key, { count: 1, entry: mt });
    }
  }

  const sortedMt = [...mtFreq.entries()].sort((a, b) => {
    const rankDiff =
      importanceRank(b[1].entry.importance) -
      importanceRank(a[1].entry.importance);
    if (rankDiff !== 0) return rankDiff;
    return b[1].count - a[1].count;
  });

  for (const [key, { entry }] of sortedMt) {
    if (seen.has(key)) continue;
    seen.set(key, {
      name: entry.name,
      description: entry.description ?? undefined,
      importance: (entry.importance as DiscoveredTopic["importance"]) ?? "MEDIUM",
      source: "material_topic",
    });
  }

  // Material takeaways are the last-resort signal — only used if we still
  // don't have enough topics. We pull short, "topic-like" takeaways and
  // strip leading verbs/numbering so they read as nouns.
  if (seen.size < TARGET_TOPIC_COUNT) {
    for (const insight of materialInsights) {
      const takeaways = Array.isArray(insight.keyTakeaways)
        ? insight.keyTakeaways
        : [];
      for (const t of takeaways) {
        const raw = String(t).trim();
        if (!raw) continue;
        const cleaned = cleanTakeawayAsTopic(raw);
        if (!cleaned) continue;
        const key = cleaned.toLowerCase();
        if (seen.has(key)) continue;
        seen.set(key, {
          name: cleaned,
          importance: "MEDIUM",
          source: "material_takeaway",
        });
        if (seen.size >= TARGET_TOPIC_COUNT) break;
      }
      if (seen.size >= TARGET_TOPIC_COUNT) break;
    }
  }

  return [...seen.values()];
}

function importanceRank(importance: string): number {
  switch (importance) {
    case "HIGH":
      return 3;
    case "MEDIUM":
      return 2;
    case "LOW":
      return 1;
    default:
      return 0;
  }
}

/**
 * Convert a "key takeaway" sentence into something topic-shaped. Strips
 * leading verbs and trailing punctuation, caps the length, and rejects
 * anything that ends up looking like a full sentence (≥ 7 words).
 */
function cleanTakeawayAsTopic(raw: string): string | null {
  const stripped = raw
    .replace(/^[\d.)\s]+/, "") // leading "1.", "2)", etc.
    .replace(/[.!?]+$/, "")
    .trim();
  const words = stripped.split(/\s+/);
  if (words.length === 0 || words.length > 8) return null;
  // Reject obvious sentences
  if (/^(the|a|an|this|these|those|when|how|why|what)\b/i.test(stripped)) {
    return null;
  }
  // Title case first word
  const titled = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  return titled;
}

// ── AI generation ─────────────────────────────────────────────────────────

interface ColdStartAIOutput {
  overview: string;
  topics: ColdStartAITopic[];
}

interface ColdStartAITopic {
  name: string;
  rationale: string;
  explanation: {
    simple: string;
    deeper: string;
    whyItMatters: string;
    funFact?: string;
    sourceGrounding: string;
  };
  practiceQuestions: PracticeQuestion[];
}

async function generateColdStartAIContent(args: {
  courseTitle: string;
  courseCode: string;
  topics: DiscoveredTopic[];
  sourceContext: string;
}): Promise<ColdStartAIOutput | null> {
  const { courseTitle, courseCode, topics, sourceContext } = args;
  const ai = getAIProvider();

  const topicList = topics
    .map(
      (t, i) =>
        `${i + 1}. ${t.name}${t.description ? ` — ${t.description}` : ""} (importance: ${t.importance})`
    )
    .join("\n");

  const system = `You are MasterAlp, a curious and warm tutor building a "day 1" study plan for a student who hasn't taken any assessments yet. Your job is to make foundational topics feel inviting, not intimidating.

VOICE: Smart, friendly, slightly playful. Like a TA who's actually excited about the material. Never condescending. Never deficit-framed ("you don't know X yet") — always invitation-framed ("here's why X is cool and worth knowing").

RULES:
1. Every explanation MUST be grounded in the source materials provided. Cite specific sections / pages when possible.
2. Practice questions must be answerable from the source materials.
3. Generate exactly 2 practice questions per topic, one EASY and one MEDIUM.
4. Multiple choice questions need exactly 4 options and a correctIndex (0-3).
5. Vary the position of correct answers across questions — never put them all at index 1.
6. Each topic explanation should include a "funFact" if there's something genuinely interesting to highlight.
7. Be concrete and specific. No generic "this is important" filler.

Return valid JSON matching this exact schema:
{
  "overview": "2-3 warm sentences explaining what this starter plan covers and why it'll be useful, mentioning the course title naturally",
  "topics": [{
    "name": "string (exact topic name from the input list)",
    "rationale": "string — one sentence on why this topic is the right starting point",
    "explanation": {
      "simple": "string — clear, accessible explanation in 2-3 sentences",
      "deeper": "string — more nuanced explanation in 3-4 sentences",
      "whyItMatters": "string — why understanding this matters for the rest of the course",
      "funFact": "string (optional) — something memorable or counter-intuitive about this topic",
      "sourceGrounding": "string — which source material this draws from"
    },
    "practiceQuestions": [{
      "type": "MULTIPLE_CHOICE",
      "prompt": "string",
      "options": ["string", "string", "string", "string"],
      "correctIndex": number (0-3),
      "explanation": "string — why this is the correct answer, referencing source material",
      "topic": "string (matches the topic name above)",
      "difficulty": "EASY" | "MEDIUM",
      "rationale": "string — what this question tests"
    }]
  }]
}`;

  const user = `Build a starter study plan for ${courseCode} — ${courseTitle}.

The student is enrolled but hasn't taken any assessments yet. Make this feel like an exciting on-ramp into the course material, not a remediation exercise.

FOUNDATION TOPICS TO INTRODUCE (in order):
${topicList}

SOURCE MATERIALS (use these to ground every explanation and question):
${sourceContext || "(no source content available — keep explanations general and clearly mark them as such)"}

Generate a starter plan that covers each topic above with a curiosity-driven explanation and 2 practice questions. The whole experience should take about 60 minutes for the student to work through.`;

  try {
    const content = await ai.generateText({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      maxTokens: 6000,
      temperature: 0.6,
      json: true,
    });

    if (!content) return null;
    return JSON.parse(content) as ColdStartAIOutput;
  } catch (err) {
    logger.warn("Cold-start AI generation failed, using fallbacks", {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

// ── Fallback content (when AI is unavailable) ────────────────────────────

function buildFallbackExplanation(
  topic: DiscoveredTopic,
  courseTitle: string
): string {
  const importanceCopy =
    topic.importance === "HIGH"
      ? "one of the most important foundations in this course"
      : topic.importance === "MEDIUM"
        ? "a building-block topic you'll keep returning to"
        : "a useful concept to have under your belt";

  return [
    `**${topic.name}** is ${importanceCopy} — it shows up across multiple sections of your ${courseTitle} materials.`,
    "",
    topic.description
      ? `**What it covers:** ${topic.description}`
      : `**Why start here:** Mastering this topic early gives you a stable footing for everything that builds on it later in the course.`,
    "",
    `**How to study it:** Open the linked source material below, read the sections we've highlighted, then attempt the practice questions. Don't worry about getting them all right — that's what the warm-up quiz at the end is for.`,
  ].join("\n");
}

function formatColdStartExplanation(t: ColdStartAITopic): string {
  const parts: string[] = [];
  parts.push(`**${t.explanation.simple}**`);
  parts.push("");
  parts.push(t.explanation.deeper);
  if (t.explanation.funFact) {
    parts.push("");
    parts.push(`💡 ${t.explanation.funFact}`);
  }
  parts.push("");
  parts.push(`**Why it matters:** ${t.explanation.whyItMatters}`);
  if (t.explanation.sourceGrounding) {
    parts.push("");
    parts.push(`*Source: ${t.explanation.sourceGrounding}*`);
  }
  return parts.join("\n");
}

function buildFallbackPractice(topic: DiscoveredTopic): PracticeQuestion[] {
  // Use TRUE_FALSE with explicit options instead of CONCEPT_CHECK so the
  // inline renderer in topic-card.tsx always has clickable answer buttons.
  // CONCEPT_CHECK is great for the practice-test modal (which has a
  // TextAnswerInput), but the inline PracticeInline component works best
  // with options — this avoids the "question without answer options" bug.
  return [
    {
      type: "TRUE_FALSE",
      prompt: `True or false: "${topic.name}" is a foundational concept that other topics in this course build on.`,
      options: ["True", "False"],
      correctIndex: 0,
      explanation: `${topic.name} is marked as a core topic in your course materials. Understanding it early helps everything else click.`,
      topic: topic.name,
      difficulty: "EASY",
      rationale: `Tests baseline awareness of ${topic.name}.`,
    },
    {
      type: "TRUE_FALSE",
      prompt: `True or false: You could explain "${topic.name}" to a classmate right now without looking at your notes.`,
      options: ["True — I could explain it", "False — I'd need to review first"],
      correctIndex: 0,
      explanation: `This is a self-check. If you answered "False", that's the most honest and useful signal — it tells MasterAlp exactly where to focus your plan.`,
      topic: topic.name,
      difficulty: "EASY",
      rationale: `Self-assessment of ${topic.name} familiarity.`,
    },
  ];
}

function buildLearnMissionItems(
  topicName: string,
  hasGroundedAnchor: boolean
): { type: string; title: string }[] {
  const items: { type: string; title: string }[] = [
    { type: "READ_EXPLANATION", title: `Read the intro to ${topicName}` },
  ];
  if (hasGroundedAnchor) {
    items.push({
      type: "REVIEW_MATERIAL",
      title: `Open the linked section in your course materials`,
    });
  }
  items.push(
    { type: "ANSWER_QUESTION", title: `Try 2 practice questions` },
    { type: "CONFIDENCE_CHECK", title: "Rate how confident you feel" }
  );
  return items;
}
