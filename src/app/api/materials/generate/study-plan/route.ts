import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { retrieveChunks } from "@/lib/services/retrieval";
import { generateStudyPlanFromMaterials } from "@/lib/ai/materials-generation";
import { getInsightsForMaterials } from "@/lib/services/material-analysis";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const body = await req.json();
    const materialIds: string[] = body.materialIds ?? [];
    const preferences = body.preferences ?? {};

    if (materialIds.length === 0) {
      return NextResponse.json({ error: "Select at least one material" }, { status: 400 });
    }

    const enrollments = await db.enrollment.findMany({
      where: { studentId: userId },
      include: { course: { select: { id: true, professorId: true } } },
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
      query: preferences.focusTopics?.join(" "),
      topK: 40,
      userId: userId,
      allowedUserIds,
    });

    const materialSources = materials.map((m) => ({
      id: m.id,
      title: m.title,
      role: (m.userId === userId ? "student" : "professor") as "student" | "professor",
    }));

    const intelligence = await getInsightsForMaterials(materials.map((m) => m.id));

    const plan = await generateStudyPlanFromMaterials({
      chunks,
      materialTitles: materials.map((m) => m.title),
      intelligence,
      preferences,
    });

    const generated = await db.generatedContent.create({
      data: {
        userId: userId,
        type: "study_plan",
        title: plan.title,
        content: JSON.parse(JSON.stringify(plan)),
        coverageLevel: plan.coverageLevel,
        confidenceLevel: plan.confidenceLevel,
        completenessNotes: plan.completenessNotes,
        generationNotes: JSON.stringify({
          sources: materialSources.map((s) => ({ title: s.title, role: s.role })),
        }),
        topicBreakdown: JSON.parse(JSON.stringify(plan.topics)),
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
      plan,
      sourceCount: materials.length,
      chunkCount: chunks.length,
      materialSources,
    });
  } catch (err) {
    logger.error("Study plan generation error", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Failed to generate study plan" }, { status: 500 });
  }
}
