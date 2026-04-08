import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { retrieveChunks } from "@/lib/services/retrieval";
import { generateQuizFromMaterials } from "@/lib/ai/materials-generation";
import { getInsightsForMaterials } from "@/lib/services/material-analysis";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const body = await req.json();
    const materialIds: string[] = body.materialIds ?? [];
    const options = {
      type: body.type ?? "quiz",
      questionCount: Math.min(Math.max(body.questionCount ?? 10, 1), 30),
      questionTypes: body.questionTypes ?? ["MULTIPLE_CHOICE"],
      difficulty: body.difficulty ?? "MIXED",
      topics: body.topics,
    };

    if (materialIds.length === 0) {
      return NextResponse.json({ error: "Select at least one material" }, { status: 400 });
    }

    const enrollments = await db.enrollment.findMany({
      where: { studentId: userId },
      include: { course: { select: { professorId: true } } },
    });
    const professorIds = [...new Set(enrollments.map((e) => e.course.professorId))];
    const allowedUserIds = [userId, ...professorIds];

    const materials = await db.material.findMany({
      where: {
        id: { in: materialIds },
        userId: { in: allowedUserIds },
        processingStatus: "READY",
      },
      select: { id: true, title: true, userId: true },
    });

    if (materials.length === 0) {
      return NextResponse.json(
        { error: "No ready materials found. Please wait for processing to complete." },
        { status: 400 }
      );
    }

    const chunks = await retrieveChunks({
      materialIds: materials.map((m) => m.id),
      query: options.topics?.join(" "),
      topK: 30,
      userId: userId,
      allowedUserIds,
    });

    const intelligence = await getInsightsForMaterials(materials.map((m) => m.id));

    const quiz = await generateQuizFromMaterials({
      chunks,
      materialTitles: materials.map((m) => m.title),
      intelligence,
      options,
    });

    const generated = await db.generatedContent.create({
      data: {
        userId: userId,
        type: options.type,
        title: quiz.title,
        content: JSON.parse(JSON.stringify(quiz)),
        coverageLevel: quiz.coverageLevel,
        confidenceLevel: quiz.confidenceLevel,
        topicBreakdown: JSON.parse(JSON.stringify(quiz.topicDistribution)),
        sources: {
          create: materials.map((m) => ({
            materialId: m.id,
          })),
        },
      },
      include: {
        sources: {
          include: { material: { select: { id: true, title: true } } },
        },
      },
    });

    return NextResponse.json({
      id: generated.id,
      quiz,
      sourceCount: materials.length,
      chunkCount: chunks.length,
    });
  } catch (err) {
    logger.error("Quiz generation error", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Failed to generate quiz" }, { status: 500 });
  }
}
