import { getAIProvider } from "@/lib/ai/provider";
import { logger } from "@/lib/logger";
import type { RetrievedChunk } from "@/lib/services/retrieval";
import { buildSourceContext } from "@/lib/services/retrieval";

// ── Shared intelligence context ──

export interface MaterialIntelligence {
  insights: {
    materialId: string;
    shortSummary: string;
    detailedSummary: string;
    keyTakeaways: unknown;
    topicsJson: unknown;
    conceptsJson: unknown;
    likelyTestablePoints: unknown;
    difficultyLevel: string;
    confidenceScore: number;
    completenessScore: number;
    completenessWarnings: unknown;
  }[];
  topics: {
    name: string;
    description: string | null;
    importance: string;
    isInferred: boolean;
    parentTopic: string | null;
  }[];
  concepts: {
    name: string;
    definition: string | null;
    category: string | null;
    relatedTopics: unknown;
    isInferred: boolean;
  }[];
}

function buildIntelligenceContext(intel?: MaterialIntelligence): string {
  if (!intel || intel.insights.length === 0) return "";

  const parts: string[] = ["\n--- AI-EXTRACTED MATERIAL INTELLIGENCE ---\n"];

  for (const insight of intel.insights) {
    parts.push(`SUMMARY: ${insight.shortSummary}`);
    parts.push(`DIFFICULTY: ${insight.difficultyLevel} | CONFIDENCE: ${Math.round(insight.confidenceScore * 100)}%`);

    const takeaways = Array.isArray(insight.keyTakeaways) ? insight.keyTakeaways : [];
    if (takeaways.length > 0) {
      parts.push(`KEY TAKEAWAYS:\n${takeaways.map((t: string) => `  - ${t}`).join("\n")}`);
    }

    const testable = Array.isArray(insight.likelyTestablePoints) ? insight.likelyTestablePoints : [];
    if (testable.length > 0) {
      parts.push(`LIKELY TESTABLE:\n${testable.map((t: string) => `  - ${t}`).join("\n")}`);
    }

    const warnings = Array.isArray(insight.completenessWarnings) ? insight.completenessWarnings : [];
    if (warnings.length > 0) {
      parts.push(`WARNINGS: ${warnings.join("; ")}`);
    }
  }

  if (intel.topics.length > 0) {
    parts.push(`\nEXTRACTED TOPICS (${intel.topics.length}):`);
    for (const t of intel.topics) {
      const inferred = t.isInferred ? " [INFERRED]" : "";
      const parent = t.parentTopic ? ` (under: ${t.parentTopic})` : "";
      parts.push(`  - ${t.name}${parent} — ${t.importance} importance${inferred}`);
      if (t.description) parts.push(`    ${t.description}`);
    }
  }

  if (intel.concepts.length > 0) {
    parts.push(`\nEXTRACTED CONCEPTS (${intel.concepts.length}):`);
    for (const c of intel.concepts) {
      const inferred = c.isInferred ? " [INFERRED]" : "";
      parts.push(`  - ${c.name} (${c.category ?? "general"})${inferred}: ${c.definition ?? "no definition"}`);
    }
  }

  return parts.join("\n");
}

// ── Study Plan Generation ──

export interface MaterialStudyPlanInput {
  chunks: RetrievedChunk[];
  materialTitles: string[];
  intelligence?: MaterialIntelligence;
  preferences?: {
    focusTopics?: string[];
    difficulty?: string;
    timeframeDays?: number;
  };
}

export interface GeneratedStudyPlan {
  title: string;
  overview: string;
  estimatedHours: number;
  coverageLevel: "HIGH" | "MEDIUM" | "LOW";
  confidenceLevel: "HIGH" | "MEDIUM" | "LOW";
  completenessNotes: string;
  topics: StudyPlanTopic[];
  warnings: string[];
  sourceAttribution: string[];
  inferredTopicsNote?: string;
  materialIntelligenceUsed?: boolean;
}

interface StudyPlanTopic {
  name: string;
  description: string;
  estimatedMinutes: number;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  order: number;
  keyPoints: string[];
  sourceMaterials: string[];
  reviewCadence: string;
  isInferred?: boolean;
  isHighPriority?: boolean;
  prerequisites?: string[];
}

export async function generateStudyPlanFromMaterials(
  input: MaterialStudyPlanInput
): Promise<GeneratedStudyPlan> {
  const sourceContext = buildSourceContext(input.chunks, 10000);
  const intelligenceContext = buildIntelligenceContext(input.intelligence);
  const materialList = input.materialTitles.join(", ");

  const hasIntelligence = intelligenceContext.length > 0;

  const systemPrompt = `You are MasterAlp, an expert academic study plan generator. You MUST create study plans grounded in the provided source materials${hasIntelligence ? " and AI-extracted material intelligence" : ""}. Rules:
1. ONLY reference topics, concepts, and information that appear in the source materials.
2. Do NOT invent or hallucinate facts not present in the sources.
3. If the source materials are incomplete for the requested scope, explicitly say so.
4. Organize topics in a logical learning sequence (prerequisites first).
5. Estimate realistic study times based on content density.
6. Flag areas where the material seems thin or unclear.
${hasIntelligence ? `7. Use the extracted topics and concepts to structure the plan around meaningful academic units.
8. Weight likely testable content more heavily in study time allocation.
9. Include review sessions for high-importance and high-difficulty topics.
10. Add spaced repetition recommendations for dense foundational material.
11. If you infer prerequisite topics or add supplemental structure, mark them clearly with "(inferred)" in the topic name.
12. Include "HIGH PRIORITY" tags for topics flagged as likely testable.
13. Recommend review of weakly-covered or ambiguous material where flagged.` : ""}

Return valid JSON matching this schema:
{
  "title": "string",
  "overview": "string (2-3 sentences describing what this plan covers and how it's structured)",
  "estimatedHours": number,
  "coverageLevel": "HIGH" | "MEDIUM" | "LOW",
  "confidenceLevel": "HIGH" | "MEDIUM" | "LOW",
  "completenessNotes": "string",
  "topics": [{
    "name": "string",
    "description": "string",
    "estimatedMinutes": number,
    "difficulty": "EASY" | "MEDIUM" | "HARD",
    "order": number,
    "keyPoints": ["string — important takeaways for this topic"],
    "sourceMaterials": ["material title"],
    "reviewCadence": "string — when and how often to review",
    "isInferred": false,
    "isHighPriority": false,
    "prerequisites": ["topic names this depends on"]
  }],
  "warnings": ["string"],
  "inferredTopicsNote": "string — explanation of any inferred/supplemental topics added"
}`;

  const userPrompt = `Generate a comprehensive study plan from these materials: ${materialList}

${input.preferences?.focusTopics?.length ? `Focus topics: ${input.preferences.focusTopics.join(", ")}` : ""}
${input.preferences?.timeframeDays ? `Timeframe: ${input.preferences.timeframeDays} days` : ""}
${input.preferences?.difficulty ? `Target difficulty: ${input.preferences.difficulty}` : ""}
${intelligenceContext}

SOURCE MATERIALS:
${sourceContext}`;

  try {
    const content = await getAIProvider().generateText({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      maxTokens: 3000,
      temperature: 0.4,
      json: true,
    });

    if (!content) return buildFallbackStudyPlan(input);

    const parsed = JSON.parse(content) as GeneratedStudyPlan;
    parsed.sourceAttribution = input.materialTitles;
    parsed.materialIntelligenceUsed = hasIntelligence;
    return parsed;
  } catch (err) {
    logger.error("Study plan generation failed", { error: err instanceof Error ? err.message : String(err) });
    return buildFallbackStudyPlan(input);
  }
}

function buildFallbackStudyPlan(input: MaterialStudyPlanInput): GeneratedStudyPlan {
  const sections = new Map<string, RetrievedChunk[]>();
  for (const chunk of input.chunks) {
    const key = chunk.sectionTitle ?? "General";
    const list = sections.get(key) ?? [];
    list.push(chunk);
    sections.set(key, list);
  }

  const topics: StudyPlanTopic[] = [];
  let order = 0;
  for (const [name, chunks] of sections) {
    topics.push({
      name,
      description: `Review content from: ${chunks[0].materialTitle}`,
      estimatedMinutes: Math.max(15, chunks.length * 10),
      difficulty: "MEDIUM",
      order: order++,
      keyPoints: chunks.slice(0, 3).map((c) => c.text.slice(0, 100) + "..."),
      sourceMaterials: [...new Set(chunks.map((c) => c.materialTitle))],
      reviewCadence: "Review after 2 days, then after 1 week",
    });
  }

  return {
    title: `Study Plan: ${input.materialTitles.join(", ")}`,
    overview: `A study plan built from ${input.materialTitles.length} uploaded material(s) covering ${topics.length} topic areas.`,
    estimatedHours: Math.ceil(topics.reduce((s, t) => s + t.estimatedMinutes, 0) / 60),
    coverageLevel: "MEDIUM",
    confidenceLevel: "MEDIUM",
    completenessNotes: "Generated without AI enrichment. Review and adjust as needed.",
    topics,
    warnings: [],
    sourceAttribution: input.materialTitles,
  };
}

// ── Quiz / Test Generation ──

export interface MaterialQuizInput {
  chunks: RetrievedChunk[];
  materialTitles: string[];
  intelligence?: MaterialIntelligence;
  options: {
    type: "quiz" | "practice_test" | "chapter_test" | "mixed_review";
    questionCount: number;
    questionTypes: ("MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER")[];
    difficulty: "EASY" | "MEDIUM" | "HARD" | "MIXED";
    topics?: string[];
  };
}

export interface GeneratedQuestion {
  type: "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER";
  prompt: string;
  options?: string[];
  correctAnswer: string;
  correctIndex?: number;
  explanation: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  topic: string;
  concept?: string;
  sourceReference: string;
  pageNumber?: number;
  rationale?: string;
  isHighPriority?: boolean;
}

export interface GeneratedQuiz {
  title: string;
  questions: GeneratedQuestion[];
  coverageLevel: "HIGH" | "MEDIUM" | "LOW";
  confidenceLevel: "HIGH" | "MEDIUM" | "LOW";
  topicDistribution: Record<string, number>;
  warnings: string[];
  sourceAttribution: string[];
  materialIntelligenceUsed?: boolean;
}

export async function generateQuizFromMaterials(
  input: MaterialQuizInput
): Promise<GeneratedQuiz> {
  const sourceContext = buildSourceContext(input.chunks, 8000);
  const intelligenceContext = buildIntelligenceContext(input.intelligence);
  const { options } = input;
  const hasIntelligence = intelligenceContext.length > 0;

  const systemPrompt = `You are MasterAlp, an expert academic assessment generator. Create questions grounded ONLY in the provided source materials${hasIntelligence ? " and AI-extracted intelligence" : ""}. Rules:
1. Every question MUST be answerable using information in the source materials.
2. Do NOT create questions about information not present in the sources.
3. Include an explanation for each answer that references the source material.
4. Balance coverage across available topics.
5. Vary question difficulty as requested.
6. For MULTIPLE_CHOICE: provide exactly 4 options with one correct answer.
7. For TRUE_FALSE: provide a statement and whether it's true or false.
8. For SHORT_ANSWER: provide the expected answer and key points.
${hasIntelligence ? `9. Use extracted topics and concepts to ensure balanced coverage across the material.
10. Weight more questions toward likely testable content.
11. Map each question to a specific topic and concept where possible.
12. Include a brief rationale for why each question tests important content.
13. Mark questions covering high-priority testable content with "isHighPriority": true.` : ""}

Return valid JSON matching this schema:
{
  "title": "string",
  "questions": [{
    "type": "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER",
    "prompt": "string",
    "options": ["string"] (for MC only, exactly 4),
    "correctAnswer": "string",
    "correctIndex": number (for MC, 0-3),
    "explanation": "string (reference the source)",
    "difficulty": "EASY" | "MEDIUM" | "HARD",
    "topic": "string",
    "concept": "string or null",
    "sourceReference": "material title or section",
    "rationale": "why this tests important content",
    "isHighPriority": boolean
  }],
  "coverageLevel": "HIGH" | "MEDIUM" | "LOW",
  "confidenceLevel": "HIGH" | "MEDIUM" | "LOW",
  "topicDistribution": {"topic": count},
  "warnings": ["string"]
}`;

  const userPrompt = `Generate a ${options.type.replace(/_/g, " ")} with ${options.questionCount} questions.
Question types: ${options.questionTypes.join(", ")}
Difficulty: ${options.difficulty}
${options.topics?.length ? `Focus on: ${options.topics.join(", ")}` : "Cover all available topics"}

Materials: ${input.materialTitles.join(", ")}
${intelligenceContext}

SOURCE MATERIALS:
${sourceContext}`;

  try {
    const content = await getAIProvider().generateText({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      maxTokens: 4000,
      temperature: 0.6,
      json: true,
    });

    if (!content) return buildFallbackQuiz(input);

    const parsed = JSON.parse(content) as GeneratedQuiz;
    parsed.sourceAttribution = input.materialTitles;
    parsed.materialIntelligenceUsed = hasIntelligence;
    return parsed;
  } catch (err) {
    logger.error("Quiz generation failed", { error: err instanceof Error ? err.message : String(err) });
    return buildFallbackQuiz(input);
  }
}

function buildFallbackQuiz(input: MaterialQuizInput): GeneratedQuiz {
  const questions: GeneratedQuestion[] = [];
  const usedChunks = input.chunks.slice(0, input.options.questionCount);

  for (let i = 0; i < Math.min(input.options.questionCount, usedChunks.length); i++) {
    const chunk = usedChunks[i];
    questions.push({
      type: "SHORT_ANSWER",
      prompt: `Based on the section "${chunk.sectionTitle || "the material"}": Explain the key concepts covered in this section.`,
      correctAnswer: chunk.text.slice(0, 200),
      explanation: `This content is from "${chunk.materialTitle}"${chunk.pageNumber ? ` (page ${chunk.pageNumber})` : ""}.`,
      difficulty: "MEDIUM",
      topic: chunk.sectionTitle ?? "General",
      sourceReference: chunk.materialTitle,
      pageNumber: chunk.pageNumber ?? undefined,
    });
  }

  return {
    title: `${input.options.type.replace(/_/g, " ")} from uploaded materials`,
    questions,
    coverageLevel: "LOW",
    confidenceLevel: "LOW",
    topicDistribution: {},
    warnings: ["Generated without AI. Questions are basic review prompts."],
    sourceAttribution: input.materialTitles,
  };
}
