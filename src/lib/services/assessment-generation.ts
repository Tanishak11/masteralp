import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  retrieveChunks,
  buildSourceContext,
  analyzeCoverage,
} from "@/lib/services/retrieval";
import { getInsightsForMaterials } from "@/lib/services/material-analysis";
import type {
  MaterialIntelligence} from "@/lib/ai/materials-generation";
import { type GenerationStatus } from "@/generated/prisma/client";
import { getAIProvider } from "@/lib/ai/provider";

// ── Types ──

export interface ProfessorGuidance {
  importantTopics: string;
  rigorLevel: "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH";
  emphasisAreas: string[];
  requiredTopics: string;
  excludedTopics: string;
  questionTypes: string[];
  difficultyDistribution: "MOSTLY_EASY" | "BALANCED" | "MOSTLY_HARD" | "PROGRESSIVE";
  commonMistakes: string;
  questionCount: number;
  additionalNotes: string;
}

export interface PolicyRules {
  assessmentStyle: string;
  noTrickQuestions: boolean;
  avoidUntaughtContent: boolean;
  alignToSyllabus: boolean;
  emphasizeApplication: boolean;
  includeCumulativeReview: boolean;
  difficultyConstraints: string;
  questionTypeConstraints: string;
  gradingPhilosophy: string;
  additionalRules: string;
}

export interface GeneratedAssessmentQuestion {
  type: "MULTIPLE_CHOICE" | "MULTIPLE_SELECT" | "TRUE_FALSE" | "SHORT_ANSWER" | "LONG_ANSWER";
  prompt: string;
  options?: string[];
  answerKey: unknown;
  explanation: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  points: number;
  topic: string;
  subtopic?: string;
  concept?: string;
  sourceReference: string;
  sourceChunks?: string[];
  rationale: string;
  questionCategory: "FOUNDATIONAL" | "APPLICATION" | "DIAGNOSTIC" | "ANALYTICAL";
  isHighPriority: boolean;
}

export interface GeneratedAssessmentResult {
  title: string;
  instructions: string;
  questions: GeneratedAssessmentQuestion[];
  coverageLevel: "HIGH" | "MEDIUM" | "LOW";
  confidenceLevel: "HIGH" | "MEDIUM" | "LOW";
  topicDistribution: Record<string, number>;
  difficultyDistribution: Record<string, number>;
  warnings: string[];
  sourceAttribution: string[];
  generationSummary: string;
  designRationale: string;
}

// ── Intelligence Builder ──

function buildIntelligenceContext(intel?: MaterialIntelligence): string {
  if (!intel || intel.insights.length === 0) return "";

  const parts: string[] = ["\n--- AI-EXTRACTED MATERIAL INTELLIGENCE ---\n"];

  for (const insight of intel.insights) {
    parts.push(`SUMMARY: ${insight.shortSummary}`);
    parts.push(
      `DIFFICULTY: ${insight.difficultyLevel} | CONFIDENCE: ${Math.round(insight.confidenceScore * 100)}%`
    );

    const takeaways = Array.isArray(insight.keyTakeaways) ? insight.keyTakeaways : [];
    if (takeaways.length > 0) {
      parts.push(`KEY TAKEAWAYS:\n${takeaways.map((t: string) => `  - ${t}`).join("\n")}`);
    }

    const testable = Array.isArray(insight.likelyTestablePoints)
      ? insight.likelyTestablePoints
      : [];
    if (testable.length > 0) {
      parts.push(`LIKELY TESTABLE:\n${testable.map((t: string) => `  - ${t}`).join("\n")}`);
    }
  }

  if (intel.topics.length > 0) {
    parts.push(`\nEXTRACTED TOPICS (${intel.topics.length}):`);
    for (const t of intel.topics) {
      const parent = t.parentTopic ? ` (under: ${t.parentTopic})` : "";
      parts.push(`  - ${t.name}${parent} — ${t.importance} importance`);
      if (t.description) parts.push(`    ${t.description}`);
    }
  }

  if (intel.concepts.length > 0) {
    parts.push(`\nEXTRACTED CONCEPTS (${intel.concepts.length}):`);
    for (const c of intel.concepts) {
      parts.push(`  - ${c.name} (${c.category ?? "general"}): ${c.definition ?? "no definition"}`);
    }
  }

  return parts.join("\n");
}

// ── Guidance & Policy Builders ──

function buildGuidanceContext(guidance: ProfessorGuidance): string {
  const parts: string[] = ["--- PROFESSOR GUIDANCE ---"];

  if (guidance.importantTopics) {
    parts.push(`MOST IMPORTANT TOPICS: ${guidance.importantTopics}`);
  }
  parts.push(`RIGOR LEVEL: ${guidance.rigorLevel}`);

  if (guidance.emphasisAreas.length > 0) {
    parts.push(`EMPHASIS: ${guidance.emphasisAreas.join(", ")}`);
  }
  if (guidance.requiredTopics) {
    parts.push(`MUST INCLUDE: ${guidance.requiredTopics}`);
  }
  if (guidance.excludedTopics) {
    parts.push(`MUST EXCLUDE: ${guidance.excludedTopics}`);
  }
  if (guidance.questionTypes.length > 0) {
    parts.push(`QUESTION TYPES: ${guidance.questionTypes.join(", ")}`);
  }
  parts.push(`DIFFICULTY DISTRIBUTION: ${guidance.difficultyDistribution}`);
  parts.push(`TARGET QUESTION COUNT: ${guidance.questionCount}`);

  if (guidance.commonMistakes) {
    parts.push(`COMMON STUDENT MISTAKES TO TEST: ${guidance.commonMistakes}`);
  }
  if (guidance.additionalNotes) {
    parts.push(`ADDITIONAL NOTES: ${guidance.additionalNotes}`);
  }

  return parts.join("\n");
}

function buildPolicyContext(policy: PolicyRules): string {
  const parts: string[] = ["--- ASSESSMENT POLICY / RULES ---"];
  const rules: string[] = [];

  if (policy.assessmentStyle) {
    rules.push(`Style: ${policy.assessmentStyle}`);
  }
  if (policy.noTrickQuestions) {
    rules.push("NO trick questions — every question must be fair and direct");
  }
  if (policy.avoidUntaughtContent) {
    rules.push("ONLY test content present in the provided materials — do NOT include anything not yet covered");
  }
  if (policy.alignToSyllabus) {
    rules.push("Align question order to the natural progression of topics in the materials");
  }
  if (policy.emphasizeApplication) {
    rules.push("EMPHASIZE application and understanding over memorization and recall");
  }
  if (policy.includeCumulativeReview) {
    rules.push("Include cumulative review questions that connect multiple topics");
  } else {
    rules.push("Keep questions focused on individual topics — no cumulative/cross-topic synthesis");
  }
  if (policy.difficultyConstraints) {
    rules.push(`Difficulty constraint: ${policy.difficultyConstraints}`);
  }
  if (policy.questionTypeConstraints) {
    rules.push(`Question type constraint: ${policy.questionTypeConstraints}`);
  }
  if (policy.gradingPhilosophy) {
    rules.push(`Grading philosophy: ${policy.gradingPhilosophy}`);
  }
  if (policy.additionalRules) {
    rules.push(`Additional rules: ${policy.additionalRules}`);
  }

  parts.push(rules.map((r, i) => `${i + 1}. ${r}`).join("\n"));
  return parts.join("\n");
}

// ── System Prompt Builder ──

function buildSystemPrompt(
  assessmentType: string,
  hasIntelligence: boolean
): string {
  const typeDescriptions: Record<string, string> = {
    QUIZ: "a short, focused quiz that checks understanding of specific topics. It should be quick to complete and tightly scoped.",
    EXAM: "a comprehensive test with balanced coverage, varied question types, and appropriate rigor. It should evaluate deep understanding.",
    BENCHMARK:
      "a diagnostic benchmark assessment that establishes a baseline of student understanding. It should cover foundational topics broadly, provide strong diagnostic signal for identifying weak and strong areas, and be designed so results can directly personalize a student's study plan.",
  };

  return `You are Atlas, an expert instructional designer and assessment writer. You are generating ${typeDescriptions[assessmentType] ?? "an assessment"}.

CRITICAL RULES:
1. Every question MUST be answerable using ONLY the provided source materials. Do NOT invent facts, formulas, or concepts not in the sources.
2. Follow the professor's guidance as strong directional input for topic selection and emphasis.
3. Apply the professor's policy/rules as hard constraints — they override defaults.
4. Each question must be clear, well-worded, educationally valuable, and diagnostically useful.
5. Do NOT create generic, obvious, or trivial questions. Each question should test real understanding.
6. Do NOT repeat the same concept across multiple questions unless specifically requested.
7. Vary question types as requested. For MULTIPLE_CHOICE: exactly 4 options. For MULTIPLE_SELECT: 4-6 options with 2+ correct. For TRUE_FALSE: a clear statement. For SHORT_ANSWER/LONG_ANSWER: a clear prompt.
8. Provide an explanation for every answer that references the source material.
9. Include a rationale for why each question was included — what it tests and why it matters.
10. Classify each question as FOUNDATIONAL (recall/definition), APPLICATION (apply knowledge), DIAGNOSTIC (reveal misconceptions), or ANALYTICAL (synthesis/analysis).
${hasIntelligence ? `11. Use extracted topics, concepts, and testable points to ensure balanced, meaningful coverage.
12. Weight questions toward likely testable and high-importance content.
13. Mark questions covering critical content with "isHighPriority": true.` : ""}
${assessmentType === "BENCHMARK" ? `
BENCHMARK-SPECIFIC RULES:
- Design questions to DIAGNOSE where a student currently stands, not just test recall.
- Cover foundational topics broadly so weak and strong areas are clearly identifiable.
- Include questions at different difficulty levels for each major topic to measure depth of understanding.
- Each topic should have enough questions to produce a reliable signal.
- Results from this benchmark will be used to personalize the student's study plan.` : ""}

answerKey format by type:
- MULTIPLE_CHOICE: { "correctIndex": 0 } (0-based index)
- MULTIPLE_SELECT: { "correctIndices": [0, 2] }
- TRUE_FALSE: { "correct": true }
- SHORT_ANSWER: { "acceptedAnswers": ["answer1", "answer2"] }
- LONG_ANSWER: { "rubricPoints": ["key point 1", "key point 2"] }

Return valid JSON matching this schema:
{
  "title": "string",
  "instructions": "string — brief student-facing instructions",
  "questions": [{
    "type": "MULTIPLE_CHOICE" | "MULTIPLE_SELECT" | "TRUE_FALSE" | "SHORT_ANSWER" | "LONG_ANSWER",
    "prompt": "string",
    "options": ["string"] (for MC/MS only),
    "answerKey": object (format above),
    "explanation": "string referencing source material",
    "difficulty": "EASY" | "MEDIUM" | "HARD",
    "points": number (1-5 based on difficulty and type),
    "topic": "string — main topic this tests",
    "subtopic": "string or null",
    "concept": "string or null — specific concept tested",
    "sourceReference": "material title or section name",
    "rationale": "why this question was included",
    "questionCategory": "FOUNDATIONAL" | "APPLICATION" | "DIAGNOSTIC" | "ANALYTICAL",
    "isHighPriority": boolean
  }],
  "coverageLevel": "HIGH" | "MEDIUM" | "LOW",
  "confidenceLevel": "HIGH" | "MEDIUM" | "LOW",
  "topicDistribution": { "topic": count },
  "difficultyDistribution": { "EASY": count, "MEDIUM": count, "HARD": count },
  "warnings": ["string — issues found during generation"],
  "generationSummary": "2-3 sentence description of what this assessment covers",
  "designRationale": "why the assessment was designed this way, based on professor input"
}`;
}

// ── Main Generation Function ──

export async function generateAssessment(
  assessmentId: string,
  courseId: string,
  assessmentType: string,
  materialIds: string[],
  guidance: ProfessorGuidance,
  policy: PolicyRules,
  userId: string
): Promise<GeneratedAssessmentResult> {
  await db.assessmentGenerationConfig.update({
    where: { assessmentId },
    data: { generationStatus: "GENERATING" as GenerationStatus },
  });

  try {
    const course = await db.course.findUnique({
      where: { id: courseId },
      select: { id: true, professorId: true },
    });

    const chunks = await retrieveChunks({
      materialIds,
      query: [
        guidance.importantTopics,
        guidance.requiredTopics,
        guidance.commonMistakes,
      ]
        .filter(Boolean)
        .join(" "),
      topK: 60,
      userId,
      allowedUserIds: course?.professorId ? [userId, course.professorId] : undefined,
    });

    const sourceContext = buildSourceContext(chunks, 14000);
    const intel = await getInsightsForMaterials(materialIds);
    const intelligenceContext = buildIntelligenceContext(
      intel as unknown as MaterialIntelligence | undefined
    );
    const hasIntelligence = intelligenceContext.length > 0;

    const topicNames =
      intel?.topics?.map((t: { name: string }) => t.name) ?? [];
    const coverage = analyzeCoverage(chunks, [
      ...topicNames,
      ...(guidance.importantTopics
        ? guidance.importantTopics.split(",").map((s) => s.trim())
        : []),
    ]);

    const materialTitles = [
      ...new Set(chunks.map((c) => c.materialTitle)),
    ];

    const guidanceContext = buildGuidanceContext(guidance);
    const policyContext = buildPolicyContext(policy);

    const systemPrompt = buildSystemPrompt(assessmentType, hasIntelligence);

    const userPrompt = `Generate a ${assessmentType.toLowerCase()} assessment with ${guidance.questionCount} questions.

${guidanceContext}

${policyContext}

Materials used: ${materialTitles.join(", ")}
${intelligenceContext}

SOURCE MATERIALS:
${sourceContext}`;

    const ai = getAIProvider();
    let result: GeneratedAssessmentResult;

    const aiContent = await ai.generateText({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      maxTokens: 8000,
      temperature: 0.5,
      json: true,
    });

    if (!aiContent) {
      result = buildFallbackAssessment(
        assessmentType,
        guidance,
        chunks,
        materialTitles
      );
    } else {
      result = JSON.parse(aiContent) as GeneratedAssessmentResult;
    }

    result.sourceAttribution = materialTitles;

    await db.assessmentGenerationConfig.update({
      where: { assessmentId },
      data: {
        generationStatus: "COMPLETED" as GenerationStatus,
        generationResult: result as unknown as object,
        sourceAttribution: materialTitles,
        coverageAnalysis: coverage as unknown as object,
        generationPrompt: userPrompt.slice(0, 10000),
        generatedAt: new Date(),
      },
    });

    // Knowledge graph wiring: record bidirectional Assessment ↔ Material
    // links so the materials detail page can show "used in" and so we can
    // detect orphaned assessments when materials are deleted/replaced.
    try {
      const { linkAssessmentToMaterials } = await import("@/lib/services/material-graph");
      await linkAssessmentToMaterials(assessmentId, materialIds, {
        role: "source",
      });
    } catch (linkErr) {
      logger.warn("Failed to record assessment-material links", {
        assessmentId,
        error: linkErr instanceof Error ? linkErr.message : String(linkErr),
      });
    }

    return result;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown generation error";
    await db.assessmentGenerationConfig.update({
      where: { assessmentId },
      data: {
        generationStatus: "FAILED" as GenerationStatus,
        errorMessage: message,
      },
    });
    throw error;
  }
}

// ── Persist Generated Questions ──

export async function persistGeneratedQuestions(
  assessmentId: string,
  courseId: string,
  questions: GeneratedAssessmentQuestion[]
): Promise<{ created: number; topicsCreated: string[]; conceptsCreated: string[] }> {
  const existingTopics = await db.topic.findMany({
    where: { courseId },
    select: { id: true, name: true },
  });
  const existingConcepts = await db.concept.findMany({
    where: { courseId },
    select: { id: true, name: true },
  });

  const topicMap = new Map(
    existingTopics.map((t) => [t.name.toLowerCase(), t.id])
  );
  const conceptMap = new Map(
    existingConcepts.map((c) => [c.name.toLowerCase(), c.id])
  );

  const newTopics: string[] = [];
  const newConcepts: string[] = [];

  for (const q of questions) {
    if (q.topic && !topicMap.has(q.topic.toLowerCase())) {
      const created = await db.topic.create({
        data: { courseId, name: q.topic, sortOrder: topicMap.size },
      });
      topicMap.set(q.topic.toLowerCase(), created.id);
      newTopics.push(q.topic);
    }
    if (q.concept && !conceptMap.has(q.concept.toLowerCase())) {
      const created = await db.concept.create({
        data: { courseId, name: q.concept, sortOrder: conceptMap.size },
      });
      conceptMap.set(q.concept.toLowerCase(), created.id);
      newConcepts.push(q.concept);
    }
  }

  await db.question.deleteMany({ where: { assessmentId } });

  let created = 0;
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const topicId = q.topic ? topicMap.get(q.topic.toLowerCase()) : undefined;
    const conceptId = q.concept
      ? conceptMap.get(q.concept.toLowerCase())
      : undefined;

    await db.question.create({
      data: {
        assessmentId,
        type: q.type as "MULTIPLE_CHOICE" | "MULTIPLE_SELECT" | "TRUE_FALSE" | "SHORT_ANSWER" | "LONG_ANSWER",
        prompt: q.prompt,
        points: q.points || 1,
        difficulty: (q.difficulty || "MEDIUM") as "MEDIUM",
        explanation: q.explanation || null,
        answerKey: q.answerKey as object | undefined,
        options: q.options as object | undefined,
        sortOrder: i,
        topics: topicId ? { create: [{ topicId }] } : undefined,
        concepts: conceptId ? { create: [{ conceptId }] } : undefined,
      },
    });
    created++;
  }

  const totalPoints = questions.reduce((s, q) => s + (q.points || 1), 0);
  await db.assessment.update({
    where: { id: assessmentId },
    data: { totalPoints },
  });

  return { created, topicsCreated: newTopics, conceptsCreated: newConcepts };
}

// ── Fallback ──

function buildFallbackAssessment(
  assessmentType: string,
  guidance: ProfessorGuidance,
  chunks: { text: string; sectionTitle: string | null; materialTitle: string; pageNumber: number | null }[],
  materialTitles: string[]
): GeneratedAssessmentResult {
  const questions: GeneratedAssessmentQuestion[] = [];
  const used = chunks.slice(0, guidance.questionCount);

  for (let i = 0; i < Math.min(guidance.questionCount, used.length); i++) {
    const chunk = used[i];
    questions.push({
      type: "SHORT_ANSWER",
      prompt: `Based on "${chunk.sectionTitle || "the material"}": Explain the key concepts covered in this section.`,
      answerKey: { acceptedAnswers: [chunk.text.slice(0, 200)] },
      explanation: `From "${chunk.materialTitle}"${chunk.pageNumber ? ` (page ${chunk.pageNumber})` : ""}.`,
      difficulty: "MEDIUM",
      points: 2,
      topic: chunk.sectionTitle ?? "General",
      sourceReference: chunk.materialTitle,
      rationale: "Tests understanding of key section content",
      questionCategory: "FOUNDATIONAL",
      isHighPriority: false,
    });
  }

  return {
    title: `${assessmentType} — Generated Assessment`,
    instructions: "Answer all questions based on the course materials.",
    questions,
    coverageLevel: "LOW",
    confidenceLevel: "LOW",
    topicDistribution: {},
    difficultyDistribution: { MEDIUM: questions.length },
    warnings: [
      "Generated without AI. Questions are basic review prompts. Consider editing them.",
    ],
    sourceAttribution: materialTitles,
    generationSummary: `A basic ${assessmentType.toLowerCase()} with ${questions.length} review questions.`,
    designRationale: "Fallback generation from section headings.",
  };
}
