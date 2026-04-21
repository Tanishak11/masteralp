import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { MasteryLevel } from "@/generated/prisma/enums";
import { logEvent } from "@/lib/services/events";
import { recordActivity } from "@/lib/services/streaks";
import { retrieveChunks, buildSourceContext } from "@/lib/services/retrieval";
import { getInsightsForMaterials } from "@/lib/services/material-analysis";
import {
  resolveAnchorsForTopics,
  type MaterialAnchor,
} from "@/lib/services/material-grounding";
import {
  repairBias,
  splitPublicAndKey,
  detectAbsoluteLanguageBias,
  type AnswerKeyEntry,
} from "@/lib/services/question-hygiene";
import {
  createPracticeSession,
  validatePracticeQuestions,
  type StoredPracticeQuestion,
} from "@/lib/services/practice-session";
import type {
  ProgressState,
  ReadinessLevel,
  MaterialContextData,
  AssessmentContextData,
  StudyPlanAIOutput,
  PracticeQuestion,
  TopicExplanation,
  SourceReference,
} from "@/lib/types/study-plan";
import { getAIProvider } from "@/lib/ai/provider";

const MISSIONS_PER_DAY = 3;

interface MasteryEntry {
  conceptId?: string;
  topicId?: string;
  name: string;
  score: number;
  level: MasteryLevel;
  hasMisconceptions: boolean;
  isUnstable: boolean;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function readinessFromScore(score: number): ReadinessLevel {
  if (score >= 85) return "RETAKE_READY";
  if (score >= 70) return "NEARLY_READY";
  if (score >= 50) return "IMPROVING";
  if (score >= 20) return "NEEDS_WORK";
  return "NOT_STARTED";
}

function missionReadiness(mastery: number, hasCompleted: boolean): string {
  if (hasCompleted && mastery >= 80) return "READY";
  if (mastery >= 70) return "NEARLY_READY";
  if (mastery >= 50) return "IMPROVING";
  if (mastery >= 20) return "NEEDS_WORK";
  return "NOT_STARTED";
}

export async function findCourseMaterials(studentId: string, courseId: string) {
  const enrollments = await db.enrollment.findMany({
    where: { studentId },
    include: { course: { select: { id: true, professorId: true } } },
  });

  const courseEnrollment = enrollments.find((e) => e.courseId === courseId);
  const professorId = courseEnrollment?.course.professorId;
  const professorIds = professorId ? [professorId] : [];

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

  return { studentMaterials, professorMaterials, professorIds };
}

function buildStudentContext(
  entries: MasteryEntry[],
  diagnosticSummary: string | null,
  assessmentCtx: AssessmentContextData | null,
  topicReadiness?: { topicName: string; improvementTrend: number; practiceCount: number; calibrationScore: number }[],
  calibration?: { overconfident: number; underconfident: number; wellCalibrated: number } | null
): string {
  const parts: string[] = [];

  const misconceptions = entries.filter((e) => e.hasMisconceptions);
  const unstable = entries.filter((e) => e.isUnstable && !e.hasMisconceptions);
  const gaps = entries.filter(
    (e) => e.score < 56 && !e.hasMisconceptions && !e.isUnstable
  );

  if (misconceptions.length > 0) {
    parts.push(
      `MISCONCEPTIONS (high confidence + wrong — highest priority):\n${misconceptions.map((e) => `  - ${e.name}: ${e.score}% mastery`).join("\n")}`
    );
  }
  if (unstable.length > 0) {
    parts.push(
      `UNSTABLE KNOWLEDGE (correct but low confidence):\n${unstable.map((e) => `  - ${e.name}: ${e.score}% mastery`).join("\n")}`
    );
  }
  if (gaps.length > 0) {
    parts.push(
      `KNOWLEDGE GAPS (low scores):\n${gaps.map((e) => `  - ${e.name}: ${e.score}% mastery`).join("\n")}`
    );
  }

  if (diagnosticSummary) {
    parts.push(`\nDIAGNOSTIC SUMMARY:\n${diagnosticSummary}`);
  }

  if (topicReadiness && topicReadiness.length > 0) {
    const declining = topicReadiness.filter((t) => t.improvementTrend < -0.05);
    const improving = topicReadiness.filter((t) => t.improvementTrend > 0.05);
    if (declining.length > 0) {
      parts.push(
        `DECLINING AREAS (getting worse recently):\n${declining.map((t) => `  - ${t.topicName}: trend ${(t.improvementTrend * 100).toFixed(1)}%, ${t.practiceCount} practices`).join("\n")}`
      );
    }
    if (improving.length > 0) {
      parts.push(
        `IMPROVING AREAS (positive trajectory):\n${improving.map((t) => `  - ${t.topicName}: trend +${(t.improvementTrend * 100).toFixed(1)}%`).join("\n")}`
      );
    }
  }

  if (calibration) {
    if (calibration.overconfident > calibration.wellCalibrated) {
      parts.push(
        `\nCONFIDENCE PATTERN: Student tends to be overconfident (${calibration.overconfident} overconfident vs ${calibration.wellCalibrated} well-calibrated responses). Explanations should challenge assumptions and encourage self-testing.`
      );
    } else if (calibration.underconfident > calibration.wellCalibrated) {
      parts.push(
        `\nCONFIDENCE PATTERN: Student tends to be underconfident (${calibration.underconfident} underconfident responses). Tone should be more encouraging and reinforce what they already know.`
      );
    }
  }

  if (assessmentCtx) {
    parts.push(
      `\nUPCOMING RETAKE: "${assessmentCtx.assessmentTitle}" — original score: ${Math.round(assessmentCtx.originalScore)}%`
    );
    if (assessmentCtx.closesAt) {
      parts.push(`  Retake window closes: ${assessmentCtx.closesAt}`);
    }
  }

  return parts.join("\n\n");
}

function buildGenerationPrompt(
  studentContext: string,
  sourceContext: string,
  intelligenceContext: string,
  topicNames: string[],
  assessmentCtx: AssessmentContextData | null
): { system: string; user: string } {
  const hasRetake = assessmentCtx !== null;

  const system = `You are MasterAlp, an elite personalized academic strategist, tutor, and retake-prep coach. You create study plans that are:
- Grounded in uploaded source materials (NEVER hallucinate facts not in the sources)
- Tailored to the specific student's weaknesses and performance patterns
- Designed to maximize improvement before reassessment
- Written in a smart, encouraging, concise tone — more tutor than textbook

RULES:
1. Every explanation MUST reference specific content from the source materials provided.
2. If source materials don't cover a topic well, say so explicitly and provide best-effort guidance.
3. Prioritize misconceptions first (high confidence + wrong), then gaps, then unstable knowledge.
4. Practice questions MUST be answerable from the source materials.
5. Generate 2-3 practice questions per topic, varying difficulty progressively.
6. For each explanation, include: simple version, deeper version, why it matters, common mistake, and source grounding.
7. Explanations should directly address the student's likely misunderstanding based on their performance pattern.
8. Be concrete and specific — not generic advice like "study more."

Return valid JSON matching this exact schema:
{
  "overview": "2-3 sentence personalized summary of what this plan covers and why",
  "readinessScore": number (0-100, based on mastery data and material coverage),
  "readinessLevel": "NOT_STARTED" | "NEEDS_WORK" | "IMPROVING" | "NEARLY_READY" | "RETAKE_READY",
  "topics": [{
    "name": "string (topic/concept name)",
    "type": "MISCONCEPTION_CORRECTION" | "PRACTICE_DRILL" | "GAP_FILL",
    "priority": "HIGH" | "MEDIUM" | "LOW",
    "difficulty": "EASY" | "MEDIUM" | "HARD",
    "estimatedMinutes": number,
    "rationale": "string — why this topic is in the plan, referencing the student's specific weakness",
    "explanation": {
      "simple": "string — clear, accessible explanation of the concept",
      "deeper": "string — more detailed explanation with nuance",
      "whyItMatters": "string — why understanding this concept is important",
      "commonMistake": "string — the most common misunderstanding, likely what THIS student got wrong",
      "example": "string — concrete example from the source material if possible",
      "connectionToPreviousMistakes": "string — how this relates to what the student missed",
      "sourceGrounding": "string — which source material this explanation draws from"
    },
    "practiceQuestions": [{
      "type": "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "CONCEPT_CHECK",
      "prompt": "string",
      "options": ["string"] (for MC: exactly 4 options),
      "correctIndex": number (for MC: 0-3),
      "correctAnswer": "string (for SHORT_ANSWER/CONCEPT_CHECK)",
      "explanation": "string — why this is the correct answer, referencing source material",
      "topic": "string",
      "difficulty": "EASY" | "MEDIUM" | "HARD",
      "rationale": "string — why this question tests what the student needs"
    }],
    "sourceReferences": ["string — material title, section, or page reference"]
  }]${hasRetake ? `,
  "retakePrep": {
    "assessmentTitle": "string",
    "originalScore": number,
    "focusAreas": ["string — the most critical areas to review before retake"],
    "practiceQuestions": [same format as topic practice questions — 5-8 targeted retake prep questions],
    "estimatedReadiness": "NOT_STARTED" | "NEEDS_WORK" | "IMPROVING" | "NEARLY_READY" | "RETAKE_READY",
    "recommendations": ["string — specific actionable study recommendations for retake success"]
  }` : ""}
}`;

  const user = `Generate a comprehensive, personalized study plan for this student.

STUDENT PERFORMANCE DATA:
${studentContext}

TOPICS TO COVER: ${topicNames.join(", ")}
${intelligenceContext}

SOURCE MATERIALS:
${sourceContext}

${hasRetake ? `\nThis student is preparing to RETAKE "${assessmentCtx!.assessmentTitle}" (original score: ${Math.round(assessmentCtx!.originalScore)}%). Generate a dedicated retake prep section with targeted practice questions.` : ""}

Create the most helpful, specific, material-grounded study plan possible. Every explanation and question should feel like it was written specifically for THIS student based on their exact weaknesses.`;

  return { system, user };
}

async function generateAIPlan(
  entries: MasteryEntry[],
  sourceContext: string,
  intelligenceContext: string,
  diagnosticSummary: string | null,
  assessmentCtx: AssessmentContextData | null,
  topicReadiness?: { topicName: string; improvementTrend: number; practiceCount: number; calibrationScore: number }[],
  calibration?: { overconfident: number; underconfident: number; wellCalibrated: number } | null
): Promise<StudyPlanAIOutput | null> {
  const ai = getAIProvider();

  const topicNames = entries
    .filter((e) => e.score < 80)
    .map((e) => e.name);

  if (topicNames.length === 0) return null;

  const studentContext = buildStudentContext(entries, diagnosticSummary, assessmentCtx, topicReadiness, calibration);
  const { system, user } = buildGenerationPrompt(
    studentContext,
    sourceContext,
    intelligenceContext,
    topicNames,
    assessmentCtx
  );

  try {
    const content = await ai.generateText({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      maxTokens: 6000,
      temperature: 0.5,
      json: true,
    });

    if (!content) return null;

    return JSON.parse(content) as StudyPlanAIOutput;
  } catch (err) {
    logger.error("Study plan AI generation failed", { error: err instanceof Error ? err.message : String(err) });
    return null;
  }
}

function buildFallbackExplanation(entry: MasteryEntry): TopicExplanation {
  const base = entry.hasMisconceptions
    ? `You answered questions about "${entry.name}" with high confidence but got them wrong, suggesting a misconception.`
    : entry.isUnstable
      ? `You got "${entry.name}" right but weren't confident — this knowledge needs reinforcement.`
      : `You scored ${Math.round(entry.score)}% on "${entry.name}" — this area needs focused study.`;

  return {
    simple: base,
    deeper: `Review the core definitions and principles of ${entry.name}. Focus on understanding the "why" behind each concept, not just the "what."`,
    whyItMatters: `Mastering ${entry.name} is essential for upcoming assessments and builds the foundation for related topics.`,
    commonMistake: entry.hasMisconceptions
      ? `High confidence with wrong answers often means you learned an incorrect rule or pattern. Check your understanding against the source material.`
      : `Students often rely on surface-level memorization rather than deep understanding of ${entry.name}.`,
    sourceGrounding: "Review your uploaded course materials for this topic.",
    connectionToPreviousMistakes: `Your assessment performance shows this is an area where improvement will have the most impact.`,
  };
}

function buildFallbackPractice(entry: MasteryEntry): PracticeQuestion[] {
  return [
    {
      type: "CONCEPT_CHECK",
      prompt: `Explain the key principles of ${entry.name} in your own words. What are the most important concepts to understand?`,
      explanation: `This tests your ability to articulate your understanding of ${entry.name}.`,
      topic: entry.name,
      difficulty: "MEDIUM",
      rationale: `Your mastery score of ${entry.score}% indicates this concept needs review.`,
    },
  ];
}

export async function generateStudyPlan(studentId: string, courseId: string) {
  const [conceptMastery, topicMastery] = await Promise.all([
    db.conceptMastery.findMany({
      where: { studentId, courseId },
      include: { concept: { select: { name: true } } },
    }),
    db.topicMastery.findMany({
      where: { studentId, courseId },
      include: { topic: { select: { name: true } } },
    }),
  ]);

  const entries: MasteryEntry[] = [
    ...conceptMastery.map((m) => ({
      conceptId: m.conceptId,
      name: m.concept.name,
      score: m.score,
      level: m.level,
      hasMisconceptions: m.hasMisconceptions,
      isUnstable: m.isUnstable,
    })),
    ...topicMastery.map((m) => ({
      topicId: m.topicId,
      name: m.topic.name,
      score: m.score,
      level: m.level,
      hasMisconceptions: m.hasMisconceptions,
      isUnstable: m.isUnstable,
    })),
  ];

  const recentDiagnostic = await db.diagnosticProfile.findFirst({
    where: {
      studentId,
      attempt: { assessment: { courseId } },
    },
    orderBy: { createdAt: "desc" },
    select: { summary: true },
  });

  const { studentMaterials, professorMaterials, professorIds } =
    await findCourseMaterials(studentId, courseId);

  const allMaterials = [...studentMaterials, ...professorMaterials];
  const allMaterialIds = allMaterials.map((m) => m.id);

  const weakEntries = entries.filter((e) => e.score < 80);
  const weakTopicNames = weakEntries.map((e) => e.name);

  let sourceContext = "";
  let intelligenceContext = "";
  let materialCtx: MaterialContextData | null = null;
  const sourceRefs: SourceReference[] = [];

  // ── Per-topic anchors: resolved BEFORE retrieval so we can feed the LLM
  //    a grounding brief AND persist chunk-level anchors onto each mission.
  //    This replaces the old "concatenate weak topics into one query" hack.
  const topicAnchorMap = new Map<string, MaterialAnchor[]>();
  if (allMaterialIds.length > 0 && weakTopicNames.length > 0) {
    try {
      const resolutions = await resolveAnchorsForTopics(weakTopicNames, {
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
      logger.warn("Failed to resolve per-topic anchors for study plan", {
        studentId,
        courseId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (allMaterialIds.length > 0) {
    const chunks = await retrieveChunks({
      materialIds: allMaterialIds,
      // Keep the text query for the raw BM25 fallback path, but the big
      // retrieval signal now comes from topicHints + conceptHints which
      // the v2 ranker uses to bias scoring toward material sections that
      // actually cover the student's weak areas.
      query: weakTopicNames.join(" "),
      topicHints: weakTopicNames,
      conceptHints: entries
        .filter((e) => e.conceptId && e.score < 80)
        .map((e) => e.name),
      topK: 40,
      userId: studentId,
      allowedUserIds: [studentId, ...professorIds],
    });

    sourceContext = buildSourceContext(chunks, 10000);

    for (const chunk of chunks) {
      const mat = allMaterials.find((m) => m.id === chunk.materialId);
      sourceRefs.push({
        materialTitle: chunk.materialTitle,
        sectionTitle: chunk.sectionTitle ?? undefined,
        pageNumber: chunk.pageNumber ?? undefined,
        role: mat?.userId === studentId ? "student" : "professor",
      });
    }

    try {
      const intel = await getInsightsForMaterials(allMaterialIds);
      if (intel && intel.insights.length > 0) {
        const parts: string[] = ["\n--- MATERIAL INTELLIGENCE ---"];
        for (const insight of intel.insights) {
          parts.push(`Summary: ${insight.shortSummary}`);
          const takeaways = Array.isArray(insight.keyTakeaways)
            ? insight.keyTakeaways
            : [];
          if (takeaways.length > 0) {
            parts.push(
              `Key takeaways: ${takeaways.map((t) => String(t)).join("; ")}`
            );
          }
          const testable = Array.isArray(insight.likelyTestablePoints)
            ? insight.likelyTestablePoints
            : [];
          if (testable.length > 0) {
            parts.push(
              `Likely testable: ${testable.map((t) => String(t)).join("; ")}`
            );
          }
        }
        if (intel.topics.length > 0) {
          parts.push(
            `Extracted topics: ${intel.topics.map((t) => `${t.name} (${t.importance})`).join(", ")}`
          );
        }
        intelligenceContext = parts.join("\n");
      }
    } catch {
      // intelligence extraction is best-effort
    }

    materialCtx = {
      materialIds: allMaterialIds,
      materialTitles: allMaterials.map((m) => m.title),
      sourceCount: allMaterials.length,
      coverageLevel:
        chunks.length >= 20 ? "HIGH" : chunks.length >= 5 ? "MEDIUM" : "LOW",
      sources: allMaterials.map((m) => ({
        materialId: m.id,
        title: m.title,
        role: (m.userId === studentId ? "student" : "professor") as
          | "student"
          | "professor",
      })),
    };
  }

  // Pull professor guidance from any AI-generated assessments in this course
  const genConfigs = await db.assessmentGenerationConfig.findMany({
    where: {
      assessment: { courseId },
      generationStatus: "COMPLETED",
    },
    select: {
      professorGuidance: true,
      policyRules: true,
      sourceAttribution: true,
      generationResult: true,
    },
    take: 3,
    orderBy: { createdAt: "desc" },
  });

  if (genConfigs.length > 0) {
    const profParts: string[] = ["\n--- PROFESSOR ASSESSMENT GUIDANCE ---"];
    for (const gc of genConfigs) {
      const guidance = gc.professorGuidance as Record<string, unknown> | null;
      if (guidance?.importantTopics) {
        profParts.push(`Professor's important topics: ${guidance.importantTopics}`);
      }
      if (guidance?.commonMistakes) {
        profParts.push(`Professor-flagged common mistakes: ${guidance.commonMistakes}`);
      }
      const result = gc.generationResult as Record<string, unknown> | null;
      if (result?.designRationale) {
        profParts.push(`Assessment design rationale: ${result.designRationale}`);
      }
    }
    if (profParts.length > 1) {
      intelligenceContext += "\n" + profParts.join("\n");
    }
  }

  let assessmentCtx: AssessmentContextData | null = null;
  const misconceptions = entries.filter((e) => e.hasMisconceptions);
  const gaps = entries.filter(
    (e) => e.score < 56 && !e.hasMisconceptions && !e.isUnstable
  );

  if (misconceptions.length + gaps.length > 0) {
    const retakeEligible = await db.assessmentAttempt.findFirst({
      where: {
        studentId,
        assessment: { courseId, policy: { retakesEnabled: true } },
        status: "GRADED",
        percentage: { lt: 70 },
      },
      include: {
        assessment: {
          select: {
            id: true,
            title: true,
            closesAt: true,
            policy: { select: { retakeWindowDays: true } },
          },
        },
      },
      orderBy: { percentage: "asc" },
    });

    if (retakeEligible) {
      assessmentCtx = {
        assessmentId: retakeEligible.assessment.id,
        assessmentTitle: retakeEligible.assessment.title,
        originalScore: retakeEligible.percentage ?? 0,
        retakeEligible: true,
        retakeWindowDays:
          retakeEligible.assessment.policy?.retakeWindowDays ?? undefined,
        closesAt: retakeEligible.assessment.closesAt?.toISOString(),
      };
    }
  }

  const [topicReadinessData, calibrationData] = await Promise.all([
    db.topicReadiness.findMany({
      where: { studentId, courseId },
      select: { topicName: true, improvementTrend: true, practiceCount: true, calibrationScore: true },
    }),
    db.calibrationScore.findFirst({
      where: { studentId },
      orderBy: { updatedAt: "desc" },
      select: { overconfidentCount: true, underconfidentCount: true, wellCalibratedCount: true },
    }),
  ]);

  const aiPlan = await generateAIPlan(
    entries,
    sourceContext,
    intelligenceContext,
    recentDiagnostic?.summary ?? null,
    assessmentCtx,
    topicReadinessData,
    calibrationData
      ? {
          overconfident: calibrationData.overconfidentCount,
          underconfident: calibrationData.underconfidentCount,
          wellCalibrated: calibrationData.wellCalibratedCount,
        }
      : null
  );

  interface MissionInput {
    conceptId?: string;
    topicId?: string;
    type: "MISCONCEPTION_CORRECTION" | "PRACTICE_DRILL" | "GAP_FILL";
    title: string;
    description?: string;
    explanation?: string;
    sourceAttribution?: SourceReference[];
    difficulty?: string;
    estimatedMinutes?: number;
    priority: number;
    rationale?: string;
    practiceQuestions?: PracticeQuestion[];
    readinessStatus?: string;
    masteryScore?: number;
    items: { type: string; title: string }[];
    targetDate?: Date;
    sortOrder: number;
  }

  const missions: MissionInput[] = [];
  let sortIdx = 0;

  const unstable = entries.filter(
    (e) => e.isUnstable && !e.hasMisconceptions
  );

  const allWeakEntries = [
    ...misconceptions.map((e) => ({ ...e, category: "misconception" as const })),
    ...gaps.map((e) => ({ ...e, category: "gap" as const })),
    ...unstable.map((e) => ({ ...e, category: "unstable" as const })),
  ].sort((a, b) => a.score - b.score);

  for (const entry of allWeakEntries) {
    const aiTopic = aiPlan?.topics.find(
      (t) =>
        t.name.toLowerCase() === entry.name.toLowerCase() ||
        t.name.toLowerCase().includes(entry.name.toLowerCase()) ||
        entry.name.toLowerCase().includes(t.name.toLowerCase())
    );

    const type =
      entry.category === "misconception"
        ? "MISCONCEPTION_CORRECTION"
        : entry.category === "unstable"
          ? "PRACTICE_DRILL"
          : "GAP_FILL";

    const priorityNum =
      entry.category === "misconception"
        ? 100
        : entry.category === "gap"
          ? 70
          : 40;

    const explanation = aiTopic
      ? formatExplanation(aiTopic.explanation)
      : formatExplanation(buildFallbackExplanation(entry));

    const practiceQs = aiTopic?.practiceQuestions ?? buildFallbackPractice(entry);

    // Resolved chunk-level anchors take priority: they carry materialId,
    // chunkId, sectionTitle, pageNumber, matchReason AND confidence, so
    // the student UI can deep-link to the right section with a real
    // "why this for you right now" explanation. Fall back to the AI's
    // sourceReferences strings, and finally to section-name guessing.
    const resolved = topicAnchorMap.get(entry.name.toLowerCase()) ?? [];
    const topicSourceRefs: SourceReference[] =
      resolved.length > 0
        ? resolved.map((a) => ({
            materialId: a.materialId,
            materialTitle: a.materialTitle,
            chunkId: a.chunkId,
            sectionTitle: a.sectionTitle ?? undefined,
            pageNumber: a.pageNumber ?? undefined,
            role: a.role,
            matchReason: a.matchReason,
            confidence: a.confidence,
            snippet: a.snippet,
          }))
        : aiTopic?.sourceReferences
          ? aiTopic.sourceReferences.map((ref) => ({ materialTitle: ref }))
          : sourceRefs
              .filter(
                (r) =>
                  r.sectionTitle
                    ?.toLowerCase()
                    .includes(entry.name.toLowerCase()) || false
              )
              .slice(0, 3);

    const prefix =
      type === "MISCONCEPTION_CORRECTION"
        ? "Fix"
        : type === "PRACTICE_DRILL"
          ? "Practice"
          : "Learn";

    const hasGroundedAnchor = topicSourceRefs.some(
      (r) => r.materialId && r.chunkId
    );

    missions.push({
      conceptId: entry.conceptId,
      topicId: entry.topicId,
      type,
      title: `${prefix}: ${entry.name}`,
      description: aiTopic?.rationale ?? buildFallbackDescription(entry),
      explanation,
      sourceAttribution:
        topicSourceRefs.length > 0 ? topicSourceRefs : undefined,
      difficulty: aiTopic?.difficulty ?? "MEDIUM",
      estimatedMinutes: aiTopic?.estimatedMinutes ?? estimateStudyTime(entry),
      priority: priorityNum - Math.round(entry.score / 2),
      rationale: aiTopic?.rationale ?? buildFallbackRationale(entry),
      practiceQuestions: practiceQs,
      readinessStatus: missionReadiness(entry.score, false),
      masteryScore: entry.score,
      items: buildMissionItems(type, entry.name, hasGroundedAnchor),
      sortOrder: sortIdx++,
    });
  }

  if (assessmentCtx && aiPlan?.retakePrep) {
    const retakeQs = aiPlan.retakePrep.practiceQuestions;
    missions.push({
      type: "GAP_FILL",
      title: `Retake Prep: ${assessmentCtx.assessmentTitle}`,
      description: `Targeted preparation for retaking "${assessmentCtx.assessmentTitle}". Original score: ${Math.round(assessmentCtx.originalScore)}%. ${aiPlan.retakePrep.recommendations?.[0] ?? "Complete the topic missions above first, then use these practice questions to test your readiness."}`,
      explanation: aiPlan.retakePrep.recommendations?.join("\n\n") ?? undefined,
      difficulty: "HARD",
      estimatedMinutes: 45,
      priority: 200,
      rationale: `You scored ${Math.round(assessmentCtx.originalScore)}% on this assessment. This retake prep targets your weakest areas: ${aiPlan.retakePrep.focusAreas.join(", ")}.`,
      practiceQuestions: retakeQs,
      readinessStatus: aiPlan.retakePrep.estimatedReadiness,
      items: [
        { type: "REVIEW_MATERIAL", title: "Complete all topic missions first" },
        {
          type: "ANSWER_QUESTION",
          title: `Complete ${retakeQs.length} retake prep questions`,
        },
        { type: "CONFIDENCE_CHECK", title: "Confirm readiness for retake" },
      ],
      sortOrder: sortIdx++,
    });
  } else if (assessmentCtx) {
    missions.push({
      type: "GAP_FILL",
      title: `Retake Prep: ${assessmentCtx.assessmentTitle}`,
      description: `After completing your review missions, retake this assessment. Original score: ${Math.round(assessmentCtx.originalScore)}%.`,
      priority: 200,
      rationale: `Your score of ${Math.round(assessmentCtx.originalScore)}% is below the passing threshold.`,
      readinessStatus: "NEEDS_WORK",
      estimatedMinutes: 30,
      items: [
        { type: "REVIEW_MATERIAL", title: "Complete all review missions first" },
        { type: "ANSWER_QUESTION", title: "Request retake when ready" },
        { type: "CONFIDENCE_CHECK", title: "Confirm mastery improvement" },
      ],
      sortOrder: sortIdx++,
    });
  }

  missions.sort((a, b) => b.priority - a.priority);
  missions.forEach((m, i) => {
    m.sortOrder = i;
  });

  for (let i = 0; i < missions.length; i++) {
    const dayOffset = Math.floor(i / MISSIONS_PER_DAY);
    missions[i].targetDate = addDays(new Date(), dayOffset);
  }

  const hasGaps =
    misconceptions.length + unstable.length + gaps.length > 0;
  const progressState: ProgressState = hasGaps
    ? "GAPS_IDENTIFIED"
    : "BASELINE_ESTABLISHED";

  const avgMastery =
    allWeakEntries.length > 0
      ? allWeakEntries.reduce((s, e) => s + e.score, 0) / allWeakEntries.length
      : 100;

  const readinessScore = aiPlan?.readinessScore ?? Math.round(avgMastery);
  const readinessLevel =
    aiPlan?.readinessLevel ?? readinessFromScore(readinessScore);

  const overview =
    aiPlan?.overview ??
    buildFallbackOverview(
      allWeakEntries.length,
      materialCtx?.sourceCount ?? 0,
      assessmentCtx
    );

  const existing = await db.studyPlan.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
    select: { version: true, assessmentContext: true },
  });

  // Preserve any `lastAttempt` context that was stamped onto the plan by
  // the inline materializer in enrichAttemptSync. The async LLM-rich
  // upgrade path runs ~60-120s after the materializer, and without this
  // merge it would silently strip the "From your <X> attempt" banner the
  // student sees on the dedicated study plan tab.
  const existingCtx =
    (existing?.assessmentContext as Record<string, unknown> | null) ?? null;
  const carriedLastAttempt =
    existingCtx && typeof existingCtx === "object" && "lastAttempt" in existingCtx
      ? (existingCtx as { lastAttempt?: unknown }).lastAttempt
      : undefined;

  // Build the merged assessmentContext as a plain JSON-safe value via
  // JSON.parse(JSON.stringify(...)) — Prisma's `Json` field type doesn't
  // accept arbitrary `Record<string, unknown>` directly, so we round-trip
  // through JSON to satisfy InputJsonValue.
  const mergedAssessmentCtxJson = (() => {
    if (!assessmentCtx && !carriedLastAttempt) return null;
    const base: Record<string, unknown> = assessmentCtx
      ? (JSON.parse(JSON.stringify(assessmentCtx)) as Record<string, unknown>)
      : {};
    if (carriedLastAttempt !== undefined) {
      base.lastAttempt = carriedLastAttempt as unknown;
    }
    return JSON.parse(JSON.stringify(base));
  })();

  const plan = await db.studyPlan.upsert({
    where: { studentId_courseId: { studentId, courseId } },
    update: {
      status: "ACTIVE",
      progressState,
      overview,
      materialContext: materialCtx
        ? JSON.parse(JSON.stringify(materialCtx))
        : undefined,
      assessmentContext: mergedAssessmentCtxJson ?? undefined,
      readinessScore,
      readinessLevel,
      version: (existing?.version ?? 0) + 1,
      generatedAt: new Date(),
    },
    create: {
      studentId,
      courseId,
      status: "ACTIVE",
      progressState,
      overview,
      materialContext: materialCtx
        ? JSON.parse(JSON.stringify(materialCtx))
        : null,
      assessmentContext: mergedAssessmentCtxJson,
      readinessScore,
      readinessLevel,
      version: 1,
    },
  });

  await db.studyMission.deleteMany({ where: { planId: plan.id } });

  for (const m of missions) {
    // Pick the first grounded anchor as the "primary" material for the
    // mission. REVIEW_MATERIAL items inherit that materialId so clicking
    // them in the UI deep-links to the right file and chunk.
    const primaryAnchor = (m.sourceAttribution ?? [])
      .find((s) => s.materialId && s.chunkId);
    const primaryMaterialId = primaryAnchor?.materialId ?? null;

    await db.studyMission.create({
      data: {
        planId: plan.id,
        conceptId: m.conceptId ?? null,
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
        practiceQuestions: m.practiceQuestions
          ? JSON.parse(JSON.stringify(m.practiceQuestions))
          : undefined,
        readinessStatus: m.readinessStatus,
        masteryScore: m.masteryScore,
        targetDate: m.targetDate,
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
              // NEW: wire the material link onto review items so clicking
              // them in the student UI opens the exact section.
              materialId:
                isReviewItem && primaryMaterialId ? primaryMaterialId : null,
              // Also stash the chunk id + section info into the `content`
              // JSON column so the UI can show "Read page 42, Section 3.2"
              // without re-fetching.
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
  }

  await logEvent({
    type: "STUDY_PLAN_GENERATED",
    userId: studentId,
    courseId,
    payload: {
      planId: plan.id,
      missionCount: missions.length,
      misconceptionCount: misconceptions.length,
      unstableCount: unstable.length,
      gapCount: gaps.length,
      materialCount: allMaterialIds.length,
      hasAIPlan: aiPlan !== null,
      readinessScore,
      readinessLevel,
    },
  });

  // Knowledge graph wiring: link the plan to its source materials so the
  // student detail page can show "what to read" and the materials page can
  // show "this material is in N study plans".
  if (allMaterialIds.length > 0) {
    try {
      const { linkStudyPlanToMaterials } = await import(
        "@/lib/services/material-graph"
      );
      await linkStudyPlanToMaterials(plan.id, allMaterialIds, { role: "source" });
    } catch (linkErr) {
      logger.warn("Failed to record study-plan material links", {
        planId: plan.id,
        error: linkErr instanceof Error ? linkErr.message : String(linkErr),
      });
    }
  }

  return plan;
}

function formatExplanation(exp: TopicExplanation): string {
  const parts: string[] = [];
  if (exp.simple) parts.push(exp.simple);
  if (exp.deeper) parts.push(`\n**Going deeper:**\n${exp.deeper}`);
  if (exp.whyItMatters)
    parts.push(`\n**Why this matters:**\n${exp.whyItMatters}`);
  if (exp.commonMistake)
    parts.push(`\n**Common mistake:**\n${exp.commonMistake}`);
  if (exp.example) parts.push(`\n**Example:**\n${exp.example}`);
  if (exp.connectionToPreviousMistakes)
    parts.push(
      `\n**Based on your performance:**\n${exp.connectionToPreviousMistakes}`
    );
  if (exp.sourceGrounding)
    parts.push(`\n*Source: ${exp.sourceGrounding}*`);
  return parts.join("\n");
}

function buildFallbackDescription(entry: MasteryEntry): string {
  if (entry.hasMisconceptions) {
    return `You answered questions about "${entry.name}" with high confidence but got them wrong. This suggests a misconception that needs targeted correction.`;
  }
  if (entry.isUnstable) {
    return `You got these right but weren't confident. Build fluency through focused practice.`;
  }
  return `Score: ${Math.round(entry.score)}%. Study the fundamentals and build up from there.`;
}

function buildFallbackRationale(entry: MasteryEntry): string {
  if (entry.hasMisconceptions) {
    return `This topic is prioritized because you showed high confidence but answered incorrectly — a strong indicator of a misconception that will cause repeated errors.`;
  }
  if (entry.isUnstable) {
    return `You answered correctly but with low confidence, suggesting surface-level understanding that needs reinforcement.`;
  }
  return `Your mastery score of ${Math.round(entry.score)}% puts this topic in the priority zone for improvement.`;
}

function estimateStudyTime(entry: MasteryEntry): number {
  if (entry.hasMisconceptions) return 30;
  if (entry.score < 30) return 40;
  if (entry.score < 50) return 25;
  return 15;
}

function buildMissionItems(
  type: string,
  name: string,
  hasAnchor: boolean
): { type: string; title: string }[] {
  if (type === "MISCONCEPTION_CORRECTION") {
    const items: { type: string; title: string }[] = [];
    // When the mission has a grounded anchor, lead with reading the
    // material section so the student confronts the correct concept
    // directly instead of just re-reading the AI explanation.
    if (hasAnchor) {
      items.push({
        type: "REVIEW_MATERIAL",
        title: `Read the section on ${name} from your materials`,
      });
    }
    items.push(
      { type: "READ_EXPLANATION", title: "Read corrective explanation" },
      { type: "ANSWER_QUESTION", title: "Answer targeted practice questions" },
      { type: "CONFIDENCE_CHECK", title: "Rate your updated confidence" }
    );
    return items;
  }
  if (type === "PRACTICE_DRILL") {
    return [
      { type: "REVIEW_MATERIAL", title: `Review key concepts of ${name}` },
      { type: "ANSWER_QUESTION", title: "Complete practice problems" },
    ];
  }
  return [
    { type: "REVIEW_MATERIAL", title: "Study recommended materials" },
    { type: "READ_EXPLANATION", title: "Read the AI explanation" },
    { type: "ANSWER_QUESTION", title: "Attempt practice questions" },
  ];
}

function buildFallbackOverview(
  weakCount: number,
  materialCount: number,
  assessmentCtx: AssessmentContextData | null
): string {
  const parts: string[] = [];
  parts.push(
    `Your study plan targets ${weakCount} area${weakCount !== 1 ? "s" : ""} that need improvement.`
  );
  if (materialCount > 0) {
    parts.push(
      `Built from ${materialCount} uploaded material${materialCount !== 1 ? "s" : ""}.`
    );
  }
  if (assessmentCtx) {
    parts.push(
      `Includes targeted retake preparation for "${assessmentCtx.assessmentTitle}".`
    );
  }
  return parts.join(" ");
}

// ── Explanation generation (material-grounded) ──

export async function generateTopicExplanation(
  studentId: string,
  courseId: string,
  topicName: string
): Promise<string> {
  const { studentMaterials, professorMaterials, professorIds } =
    await findCourseMaterials(studentId, courseId);

  const allMaterials = [...studentMaterials, ...professorMaterials];
  if (allMaterials.length === 0) {
    return `Review your course materials for "${topicName}". Focus on the core definitions and work through examples step by step.`;
  }

  const chunks = await retrieveChunks({
    materialIds: allMaterials.map((m) => m.id),
    query: topicName,
    topK: 15,
    userId: studentId,
    allowedUserIds: [studentId, ...professorIds],
  });

  const sourceCtx = buildSourceContext(chunks, 6000);
  const materialNames = [
    ...new Set(chunks.map((c) => c.materialTitle)),
  ].join(", ");

  const ai = getAIProvider();

  try {
    const text = await ai.generateText({
      messages: [
        {
          role: "system",
          content: `You are MasterAlp, a personalized tutor. Generate a clear, structured explanation of the topic. Your explanation MUST be grounded in the source material provided. Be direct, encouraging, and helpful. Format with markdown. Include: a simple explanation, a deeper explanation, why it matters, common mistakes, and an example from the material.`,
        },
        {
          role: "user",
          content: `Explain "${topicName}" using these source materials:\n\n${sourceCtx}\n\nMaterials used: ${materialNames}`,
        },
      ],
      maxTokens: 1000,
      temperature: 0.6,
    });

    if (text?.trim()) {
      return `${text.trim()}\n\n*Grounded in: ${materialNames}*`;
    }
  } catch (err) {
    logger.error("Topic explanation generation failed", { error: err instanceof Error ? err.message : String(err) });
  }

  return `Based on your uploaded materials (${materialNames}), review the sections covering "${topicName}". Focus on understanding the underlying principles, not just memorizing steps.`;
}

// ── Practice question generation (material-grounded) ──

export async function generateTopicPractice(
  studentId: string,
  courseId: string,
  topicName: string,
  count = 3,
  difficulty: "EASY" | "MEDIUM" | "HARD" = "MEDIUM",
  /** Optional error-targeting context injected by the session engine.
   *  When present, the LLM is told to generate questions targeting the
   *  student's dominant error pattern. */
  errorTargetingContext?: string,
): Promise<PracticeQuestion[]> {
  const { studentMaterials, professorMaterials, professorIds } =
    await findCourseMaterials(studentId, courseId);

  const allMaterials = [...studentMaterials, ...professorMaterials];
  if (allMaterials.length === 0) {
    return buildFallbackPractice({
      name: topicName,
      score: 50,
      level: "DEVELOPING",
      hasMisconceptions: false,
      isUnstable: false,
    });
  }

  const chunks = await retrieveChunks({
    materialIds: allMaterials.map((m) => m.id),
    query: topicName,
    topK: 15,
    userId: studentId,
    allowedUserIds: [studentId, ...professorIds],
  });

  const sourceCtx = buildSourceContext(chunks, 6000);

  const ai = getAIProvider();

  try {
    const content = await ai.generateText({
      messages: [
        {
          role: "system",
          content: `Generate ${count} practice questions about "${topicName}" at ${difficulty} difficulty. Questions MUST be answerable from the source materials.

RULES:
- For MULTIPLE_CHOICE: provide exactly 4 options. Make distractors plausible near-misses, not obviously wrong.
- CRITICAL: Do NOT use absolute language ("only", "exclusively", "solely", "always", "never") more in wrong options than in the correct answer. Students learn this meta-pattern. All options should read with similar tone and specificity.
- For TRUE_FALSE: provide options ["True", "False"] and set correctIndex to 0 or 1.
- For SHORT_ANSWER / CONCEPT_CHECK: provide the expected answer text. Accept synonyms and rephrasings.

Return JSON: { "questions": [{ "type": "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "CONCEPT_CHECK", "prompt": string, "options": string[] (4 for MC; ["True","False"] for TF), "correctIndex": number (for MC/TF, 0-based), "correctAnswer": string (for SHORT_ANSWER/CONCEPT_CHECK), "explanation": string, "topic": string, "difficulty": string, "rationale": string, "sourceReference": string }] }`,
        },
        {
          role: "user",
          content: `SOURCE MATERIALS:\n${sourceCtx}\n\nGenerate ${count} practice questions for "${topicName}" at ${difficulty} difficulty.${
            errorTargetingContext ? `\n\n${errorTargetingContext}` : ""
          }`,
        },
      ],
      maxTokens: 2000,
      temperature: 0.7,
      json: true,
    });

    if (content) {
      const parsed = JSON.parse(content);
      const questions = Array.isArray(parsed)
        ? parsed
        : parsed.questions;
      if (Array.isArray(questions)) return questions;
    }
  } catch (err) {
    logger.error("Practice generation failed", { error: err instanceof Error ? err.message : String(err) });
  }

  return buildFallbackPractice({
    name: topicName,
    score: 50,
    level: "DEVELOPING",
    hasMisconceptions: false,
    isUnstable: false,
  });
}

// ── Mission completion (enhanced) ──

export async function completeMissionItem(
  itemId: string,
  studentId: string
) {
  const item = await db.studyMissionItem.findUnique({
    where: { id: itemId },
    include: {
      mission: {
        include: {
          plan: { select: { courseId: true, id: true, studentId: true } },
        },
      },
    },
  });

  if (!item) throw new Error("Mission item not found");
  if (item.mission.plan.studentId !== studentId) {
    throw new Error("Unauthorized: item does not belong to this student");
  }

  await db.studyMissionItem.update({
    where: { id: itemId },
    data: { isCompleted: true, completedAt: new Date() },
  });

  const allItems = await db.studyMissionItem.findMany({
    where: { missionId: item.missionId },
  });

  const allCompleted = allItems.every(
    (i) => i.id === itemId || i.isCompleted
  );

  if (allCompleted) {
    await db.studyMission.update({
      where: { id: item.missionId },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        readinessStatus: "READY",
      },
    });

    await logEvent({
      type: "MISSION_COMPLETED",
      userId: studentId,
      courseId: item.mission.plan.courseId,
      conceptId: item.mission.conceptId ?? undefined,
      topicId: item.mission.topicId ?? undefined,
    });

    await recordActivity(studentId, item.mission.plan.courseId);
    await updatePlanProgress(item.mission.planId);

    // Mission completion is a strong "the student moved" signal — mark the
    // plan stale so the next view picks up fresh recommendations instead of
    // pointing the student back at the just-completed mission.
    const { markStudyPlansStaleForStudent } = await import(
      "@/lib/services/study-plan-freshness"
    );
    await markStudyPlansStaleForStudent(
      studentId,
      item.mission.plan.courseId,
      "mission_completed",
      item.missionId,
    ).catch(() => {});
  }

  await logEvent({
    type: "MISSION_ITEM_COMPLETED",
    userId: studentId,
    courseId: item.mission.plan.courseId,
    payload: { itemId, missionId: item.missionId, itemType: item.type },
  });
}

async function updatePlanProgress(planId: string) {
  const plan = await db.studyPlan.findUnique({
    where: { id: planId },
    include: { missions: true },
  });

  if (!plan) return;

  const total = plan.missions.length;
  const completed = plan.missions.filter(
    (m) => m.status === "COMPLETED"
  ).length;

  let progressState: ProgressState;
  if (completed === 0) {
    progressState = "GAPS_IDENTIFIED";
  } else if (completed < total * 0.5) {
    progressState = "FOCUSED_PRACTICE";
  } else if (completed < total) {
    progressState = "PROGRESS_SHOWING";
  } else {
    progressState = "OUTCOME_CONFIRMED";
  }

  const completedMastery = plan.missions
    .filter((m) => m.status === "COMPLETED" && m.masteryScore != null)
    .map((m) => m.masteryScore!);
  const avgCompletedMastery =
    completedMastery.length > 0
      ? completedMastery.reduce((s, v) => s + v, 0) / completedMastery.length
      : 0;

  const completionBonus = (completed / Math.max(total, 1)) * 30;
  const readinessScore = Math.min(
    100,
    Math.round(avgCompletedMastery + completionBonus)
  );

  await db.studyPlan.update({
    where: { id: planId },
    data: {
      progressState,
      readinessScore,
      readinessLevel: readinessFromScore(readinessScore),
      status: completed === total ? "COMPLETED" : "ACTIVE",
    },
  });
}

// ── Full Practice Test generation ──
//
// The ORIGINAL shape for this function returned the answer keys
// (`correctIndex`, `correctAnswer`, `explanation`) inline with every
// question. That was the root cause of the "answers already showed in the
// payload" complaint — any student with DevTools could read the answer
// sheet out of /api/study-plans/practice-test's response.
//
// The new return shape is STRICTLY PUBLIC: prompt + options + metadata
// only. The answer key is stored server-side on a practice session row
// and revealed one question at a time via /api/student/practice-grade.
// Clients POST { sessionId, questionIndex, selectedIndex | text } and get
// back { isCorrect, explanation, correctIndex } for that one question.

/** Public shape sent to the browser. No answer key fields. */
export interface PracticeTestQuestion {
  id: number;
  type: "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "CONCEPT_CHECK";
  prompt: string;
  options?: string[];
  topic: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  sourceReference?: string;
}

export interface PracticeTestResult {
  /** Opaque session id the client uses when submitting answers. */
  sessionId: string;
  title: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  questions: PracticeTestQuestion[];
  topicsCovered: string[];
  materialSourceCount: number;
  materialTitles: string[];
  /** Diagnostics — visible to the professor in logs, useful for debugging. */
  qualityReport?: {
    generated: number;
    accepted: number;
    rejected: number;
    biasScoreBefore: number;
    biasScoreAfter: number;
    hygienePasses: number;
  };
}

/** Internal shape with answer keys. Never leaves this file / DB.
 *  Index signature added for compatibility with `HygieneQuestion`. */
interface InternalPracticeQuestion {
  id: number;
  type: "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "CONCEPT_CHECK";
  prompt: string;
  options?: string[];
  correctIndex?: number;
  correctAnswer?: string;
  explanation?: string;
  topic: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  sourceReference?: string;
  [key: string]: unknown;
}

export async function generateFullPracticeTest(
  studentId: string,
  courseId: string,
  difficulty: "EASY" | "MEDIUM" | "HARD" = "MEDIUM",
  questionCount = 10
): Promise<PracticeTestResult> {
  // Load mastery data and the student's dominant error patterns in parallel.
  // The error patterns are populated by the heuristic classifier on every
  // wrong practice response, so we have ready-made signals about WHAT KIND
  // of mistakes the student is making, not just which topics are weak.
  const { getDominantErrorPatterns, describeErrorPattern } = await import(
    "@/lib/services/error-targeting"
  );
  const [conceptMastery, topicMastery, errorPatterns] = await Promise.all([
    db.conceptMastery.findMany({
      where: { studentId, courseId },
      include: { concept: { select: { name: true } } },
      orderBy: { score: "asc" },
    }),
    db.topicMastery.findMany({
      where: { studentId, courseId },
      include: { topic: { select: { name: true } } },
      orderBy: { score: "asc" },
    }),
    getDominantErrorPatterns(studentId, courseId, { limit: 4, lookbackDays: 30 }),
  ]);

  const weakTopicNames = [
    ...conceptMastery.filter((m) => m.score < 80).map((m) => m.concept.name),
    ...topicMastery.filter((m) => m.score < 80).map((m) => m.topic.name),
  ];

  const allTopicNames = [
    ...conceptMastery.map((m) => m.concept.name),
    ...topicMastery.map((m) => m.topic.name),
  ];

  const topicsForTest =
    weakTopicNames.length > 0 ? weakTopicNames : allTopicNames;

  const { studentMaterials, professorMaterials, professorIds } =
    await findCourseMaterials(studentId, courseId);

  const allMaterials = [...studentMaterials, ...professorMaterials];
  const allMaterialIds = allMaterials.map((m) => m.id);

  let sourceCtx = "";
  if (allMaterialIds.length > 0) {
    const chunks = await retrieveChunks({
      materialIds: allMaterialIds,
      query: topicsForTest.join(" "),
      topK: 30,
      userId: studentId,
      allowedUserIds: [studentId, ...professorIds],
    });
    sourceCtx = buildSourceContext(chunks, 8000);
  }

  const ai = getAIProvider();

  const difficultyGuide: Record<string, string> = {
    EASY: "Focus on recall and basic understanding. Questions should test definitions, simple identification, and straightforward application. Avoid tricky wording.",
    MEDIUM: "Balance recall with application. Include some questions that require connecting concepts, interpreting scenarios, or multi-step reasoning.",
    HARD: "Emphasize analysis, synthesis, and application. Include scenario-based questions, questions that combine multiple concepts, edge cases, and questions that require deeper reasoning.",
  };

  const mcCount = Math.ceil(questionCount * 0.6);
  const tfCount = Math.ceil(questionCount * 0.2);
  const otherCount = questionCount - mcCount - tfCount;

  try {
    const content = await ai.generateText({
      messages: [
        {
          role: "system",
          content: `You are MasterAlp, an expert academic assessment generator. Generate a practice test that is GROUNDED in the source materials provided. Every question must be answerable from the source materials.

DIFFICULTY LEVEL: ${difficulty}
${difficultyGuide[difficulty]}

QUESTION MIX:
- ${mcCount} multiple choice (exactly 4 options each, one correct)
- ${tfCount} true/false
- ${otherCount} short answer or concept check

RULES:
1. Every question MUST be answerable from the source materials.
2. Do NOT hallucinate facts not in the sources.
3. Spread questions across the topics provided — prioritize weak areas.
4. Include a clear explanation for each answer referencing the source.
5. For MULTIPLE_CHOICE: provide exactly 4 options with one correct answer.
6. For TRUE_FALSE: provide a statement; correctAnswer should be "True" or "False".
7. For SHORT_ANSWER / CONCEPT_CHECK: provide the expected answer text.
8. Vary the phrasing and question style — no two questions should feel identical.
9. Make distractors (wrong options) plausible, not obviously wrong.
10. CRITICAL DISTRACTOR LANGUAGE: Do NOT use absolute language ("only", "exclusively", "solely", "always", "never", "must", "cannot") more in wrong options than in the correct answer. Students learn this meta-pattern and can guess correct answers without knowing the material. If the correct answer uses hedged language ("often", "typically", "generally"), distractors should ALSO use hedged language. All options should read with similar tone and specificity.
11. Distractor sophistication: distractors should be plausible near-misses (same concept, slightly different detail or adjacent idea), not just obviously wrong statements padded with absolute qualifiers.

Return valid JSON:
{
  "title": "string — a descriptive practice test title",
  "questions": [{
    "type": "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "CONCEPT_CHECK",
    "prompt": "string",
    "options": ["string"] (for MC: exactly 4; for TF: ["True", "False"]),
    "correctIndex": number (0-based index of the correct option),
    "correctAnswer": "string (for SHORT_ANSWER/CONCEPT_CHECK — the expected answer)",
    "explanation": "string — why this is correct, referencing source material",
    "topic": "string — which topic this tests",
    "difficulty": "${difficulty}",
    "sourceReference": "string — material or section this comes from"
  }]
}`,
        },
        {
          role: "user",
          content: `Generate a ${questionCount}-question practice test at ${difficulty} difficulty.

TOPICS TO COVER (prioritize weak areas):
${topicsForTest.map((t, i) => `${i + 1}. ${t}`).join("\n")}

CONSTRAINT: Every question's "topic" field MUST exactly match one of the topics listed above. Do NOT invent new topic names or generate questions on topics not in this list.

${
  errorPatterns.length > 0
    ? `\nKNOWN ERROR PATTERNS (target these specifically — the student keeps making these mistakes):\n${errorPatterns
        .map((p, i) => {
          const desc = describeErrorPattern(p);
          return `${i + 1}. [${p.errorType}] ${desc.headline}\n   Practice focus: ${desc.practiceFocus}\n   Frequency: ${p.count} occurrences in last 30 days`;
        })
        .join("\n")}\n\nIMPORTANT: At least 30% of questions should specifically target these error patterns. Frame them so the student must CONFRONT and CORRECT the underlying mistake type, not just answer the topic.`
    : ""
}

${sourceCtx ? `SOURCE MATERIALS:\n${sourceCtx}` : "No uploaded materials available — generate based on the topic names using general academic knowledge."}`,
        },
      ],
      maxTokens: 5000,
      temperature: difficulty === "HARD" ? 0.7 : difficulty === "EASY" ? 0.4 : 0.55,
      json: true,
    });

    if (content) {
      const parsed = JSON.parse(content);
      const rawQuestions: InternalPracticeQuestion[] = (
        Array.isArray(parsed.questions) ? parsed.questions : []
      ).map((q: Omit<InternalPracticeQuestion, "id">, i: number) => ({
        ...q,
        id: i,
      }));

      // ── STAGE 1: validate + drop garbage ──
      // Rejects questions where the LLM omitted correctIndex / correctAnswer,
      // returned duplicate prompts, or produced MC blocks with missing
      // options. This is what finally kills the "second question had no
      // answers" bug — a question without a valid answer key never
      // reaches the session / the student.
      const { accepted, rejected } = validatePracticeQuestions(rawQuestions);
      if (rejected.length > 0) {
        logger.warn("practice-test: rejected bad questions", {
          rejectedCount: rejected.length,
          acceptedCount: accepted.length,
          sample: rejected.slice(0, 5).map((r) => ({
            reason: r.reason,
            prompt: r.q.prompt?.slice(0, 100),
          })),
        });
      }

      if (accepted.length === 0) {
        logger.error("practice-test: validation left no questions; falling back");
        return buildFallbackPracticeTest(
          topicsForTest,
          difficulty,
          questionCount,
          allMaterials,
          studentId
        );
      }

      // ── STAGE 1.5: topic-relevance filtering ──
      // Drop questions whose `topic` doesn't match any of the provided
      // topics (case-insensitive substring match). This prevents the LLM
      // from generating off-topic questions when source context is thin.
      const normalizedTopics = topicsForTest.map((t) => t.toLowerCase().trim());
      const topicFiltered = accepted.filter((q) => {
        const qTopic = (q.topic ?? "").toLowerCase().trim();
        if (!qTopic) return true; // keep questions with no topic set
        return normalizedTopics.some(
          (t) => qTopic.includes(t) || t.includes(qTopic)
        );
      });
      const droppedOffTopic = accepted.length - topicFiltered.length;
      if (droppedOffTopic > 0) {
        logger.warn("practice-test: dropped off-topic questions", {
          droppedCount: droppedOffTopic,
          remaining: topicFiltered.length,
          sample: accepted
            .filter((q) => !topicFiltered.includes(q))
            .slice(0, 3)
            .map((q) => ({ topic: q.topic, prompt: q.prompt?.slice(0, 80) })),
        });
      }
      // Only keep filtered set if we retain at least 70% of requested count
      const topicClean =
        topicFiltered.length >= Math.ceil(questionCount * 0.7)
          ? topicFiltered
          : accepted;

      // ── STAGE 2: repair position + length bias ──
      // Shuffles MC options so the correct answer isn't clustered at index 1,
      // then length-normalises correct answers that are still the longest
      // option. Uses a deterministic seed from the student+course so the
      // same session always produces the same order.
      const batchSeed = `${studentId}::${courseId}::${Date.now()}`;
      const repair = repairBias(topicClean, batchSeed);

      // ── STAGE 2.5: absolute-language bias detection ──
      const absReport = detectAbsoluteLanguageBias(repair.repaired);
      if (absReport.biasRate > 0) {
        logger.warn("practice-test: absolute-language bias detected", {
          biasRate: absReport.biasRate,
          flaggedCount: absReport.questionsWithAbsoluteDistracters,
          totalMC: absReport.totalMC,
        });
      }

      logger.info("practice-test: hygiene applied", {
        generated: rawQuestions.length,
        accepted: topicClean.length,
        rejected: rejected.length,
        droppedOffTopic,
        biasBefore: repair.before.biasScore,
        biasAfter: repair.after.biasScore,
        positionBefore: repair.before.indexDistribution,
        positionAfter: repair.after.indexDistribution,
        longestIsCorrectAfter: repair.after.longestIsCorrect,
        passes: repair.passes,
      });

      // ── STAGE 3: split public/private ──
      const publicQuestions: StoredPracticeQuestion[] = [];
      const answerKey: AnswerKeyEntry[] = [];
      for (let i = 0; i < repair.repaired.length; i++) {
        const q = repair.repaired[i];
        const split = splitPublicAndKey(q);
        publicQuestions.push({
          id: i,
          type: split.publicQ.type as string,
          prompt: split.publicQ.prompt as string,
          options: split.publicQ.options as string[] | undefined,
          topic: split.publicQ.topic as string,
          difficulty: split.publicQ.difficulty as string,
          sourceReference: split.publicQ.sourceReference as string | undefined,
        });
        answerKey.push(split.key);
      }

      // ── STAGE 4: persist session + return public-only payload ──
      const { sessionId } = await createPracticeSession(
        studentId,
        {
          title: parsed.title ?? `${difficulty} Practice Test`,
          difficulty,
          questions: publicQuestions,
          topicsCovered: [...new Set(publicQuestions.map((q) => q.topic))],
          materialSourceCount: allMaterials.length,
          materialTitles: allMaterials.map((m) => m.title),
          courseId,
        },
        answerKey
      );

      return {
        sessionId,
        title: parsed.title ?? `${difficulty} Practice Test`,
        difficulty,
        questions: publicQuestions as PracticeTestQuestion[],
        topicsCovered: [...new Set(publicQuestions.map((q) => q.topic))],
        materialSourceCount: allMaterials.length,
        materialTitles: allMaterials.map((m) => m.title),
        qualityReport: {
          generated: rawQuestions.length,
          accepted: accepted.length,
          rejected: rejected.length,
          biasScoreBefore: repair.before.biasScore,
          biasScoreAfter: repair.after.biasScore,
          hygienePasses: repair.passes,
        },
      };
    }
  } catch (err) {
    logger.error("Practice test generation failed", { error: err instanceof Error ? err.message : String(err) });
  }

  return buildFallbackPracticeTest(topicsForTest, difficulty, questionCount, allMaterials, studentId);
}

async function buildFallbackPracticeTest(
  topics: string[],
  difficulty: "EASY" | "MEDIUM" | "HARD",
  count: number,
  materials: { id: string; title: string }[],
  studentId: string
): Promise<PracticeTestResult> {
  const publicQs: StoredPracticeQuestion[] = [];
  const key: AnswerKeyEntry[] = [];
  for (let i = 0; i < Math.min(count, topics.length); i++) {
    const topic = topics[i % topics.length];
    publicQs.push({
      id: i,
      type: "CONCEPT_CHECK",
      prompt: `Explain the key principles of "${topic}". What are the most important ideas?`,
      topic,
      difficulty,
    });
    key.push({
      correctAnswer: `A thorough explanation of ${topic} covering its core principles, key formulas or frameworks, and real-world applications.`,
      explanation: `This tests your ability to articulate understanding of ${topic}.`,
    });
  }

  // When we have a studentId, persist a real session so the grading
  // endpoint can verify even in the fallback path. Otherwise (e.g. an
  // unauthenticated call path we don't use in production) return a
  // session-less placeholder result.
  let sessionId = "fallback-no-session";
  if (studentId && publicQs.length > 0) {
    const created = await createPracticeSession(
      studentId,
      {
        title: `${difficulty} Practice Test`,
        difficulty,
        questions: publicQs,
        topicsCovered: [...new Set(publicQs.map((q) => q.topic))],
        materialSourceCount: materials.length,
        materialTitles: materials.map((m) => m.title),
        courseId: "",
      },
      key
    );
    sessionId = created.sessionId;
  }

  return {
    sessionId,
    title: `${difficulty} Practice Test`,
    difficulty,
    questions: publicQs as PracticeTestQuestion[],
    topicsCovered: [...new Set(publicQs.map((q) => q.topic))],
    materialSourceCount: materials.length,
    materialTitles: materials.map((m) => m.title),
  };
}

// ── Utility exports ──

export async function getTodaysMissions(
  studentId: string,
  courseId: string
) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = addDays(today, 1);

  const plan = await db.studyPlan.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
    select: { id: true, status: true, progressState: true },
  });

  if (!plan || plan.status !== "ACTIVE") return { plan: null, missions: [] };

  const missions = await db.studyMission.findMany({
    where: {
      planId: plan.id,
      status: { in: ["PENDING", "IN_PROGRESS"] },
      OR: [
        { targetDate: { gte: today, lt: tomorrow } },
        { targetDate: null },
        { targetDate: { lt: today } },
      ],
    },
    include: { items: { orderBy: { sortOrder: "asc" } } },
    orderBy: [{ sortOrder: "asc" }],
    take: MISSIONS_PER_DAY,
  });

  return { plan, missions };
}

export async function getStudyPlanWithMissions(
  studentId: string,
  courseId: string
) {
  const plan = await db.studyPlan.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
    include: {
      missions: {
        include: { items: { orderBy: { sortOrder: "asc" } } },
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  return plan;
}
