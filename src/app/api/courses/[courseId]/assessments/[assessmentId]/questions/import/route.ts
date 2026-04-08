import { NextResponse } from "next/server";
import { db } from "@/lib/db";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
interface ImportedQuestion {
  type?: string;
  prompt: string;
  points?: number;
  difficulty?: string;
  explanation?: string;
  options?: string[];
  answerKey?: unknown;
  topicNames?: string[];
  conceptNames?: string[];
}

const VALID_TYPES = new Set([
  "MULTIPLE_CHOICE",
  "MULTIPLE_SELECT",
  "TRUE_FALSE",
  "SHORT_ANSWER",
  "LONG_ANSWER",
]);

const VALID_DIFFICULTIES = new Set(["EASY", "MEDIUM", "HARD"]);

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId, assessmentId } = await params;

  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId, course: { professorId: userId } },
    select: { id: true },
  });

  if (!assessment) {
    return NextResponse.json({ error: "Assessment not found" }, { status: 404 });
  }

  const body = await req.json();
  const questions: ImportedQuestion[] = body.questions;

  if (!Array.isArray(questions) || questions.length === 0) {
    return NextResponse.json({ error: "questions array required" }, { status: 400 });
  }

  if (questions.length > 200) {
    return NextResponse.json({ error: "Max 200 questions per import" }, { status: 400 });
  }

  const [topics, concepts] = await Promise.all([
    db.topic.findMany({ where: { courseId }, select: { id: true, name: true } }),
    db.concept.findMany({ where: { courseId }, select: { id: true, name: true } }),
  ]);

  const topicMap = new Map(topics.map((t) => [t.name.toLowerCase(), t.id]));
  const conceptMap = new Map(concepts.map((c) => [c.name.toLowerCase(), c.id]));

  const existingCount = await db.question.count({ where: { assessmentId } });

  const results = { imported: 0, skipped: 0, errors: [] as string[] };

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];

    if (!q.prompt || typeof q.prompt !== "string" || q.prompt.trim().length === 0) {
      results.errors.push(`Question ${i + 1}: missing prompt`);
      results.skipped++;
      continue;
    }

    const type = q.type && VALID_TYPES.has(q.type) ? q.type : "MULTIPLE_CHOICE";
    const difficulty = q.difficulty && VALID_DIFFICULTIES.has(q.difficulty) ? q.difficulty : "MEDIUM";
    const points = typeof q.points === "number" && q.points > 0 ? q.points : 1;

    const topicIds = (q.topicNames ?? [])
      .map((n) => topicMap.get(n.toLowerCase()))
      .filter((id): id is string => !!id);

    const conceptIds = (q.conceptNames ?? [])
      .map((n) => conceptMap.get(n.toLowerCase()))
      .filter((id): id is string => !!id);

    try {
      await db.question.create({
        data: {
          assessmentId,
          type: type as "MULTIPLE_CHOICE",
          prompt: q.prompt.trim(),
          points,
          difficulty: difficulty as "MEDIUM",
          explanation: q.explanation ?? null,
          options: q.options as object | undefined,
          answerKey: q.answerKey as object | undefined,
          sortOrder: existingCount + results.imported,
          topics: topicIds.length > 0
            ? { create: topicIds.map((id) => ({ topicId: id })) }
            : undefined,
          concepts: conceptIds.length > 0
            ? { create: conceptIds.map((id) => ({ conceptId: id })) }
            : undefined,
        },
      });
      results.imported++;
    } catch (err) {
      results.errors.push(`Question ${i + 1}: ${err instanceof Error ? err.message : "unknown error"}`);
      results.skipped++;
    }
  }

  return NextResponse.json(results);
}
