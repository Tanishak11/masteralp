import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  generateAssessment,
  persistGeneratedQuestions,
  type ProfessorGuidance,
  type PolicyRules,
} from "@/lib/services/assessment-generation";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true, title: true, code: true },
  });

  if (!course) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const body = await req.json();
  const {
    title,
    type,
    materialIds,
    guidance,
    policyRules,
    instructions,
    timeLimit,
  } = body as {
    title: string;
    type: "QUIZ" | "EXAM" | "BENCHMARK";
    materialIds: string[];
    guidance: ProfessorGuidance;
    policyRules: PolicyRules;
    instructions?: string;
    timeLimit?: number;
  };

  if (!title || !type || !materialIds?.length || !guidance) {
    return NextResponse.json(
      { error: "Missing required fields: title, type, materialIds, guidance" },
      { status: 400 }
    );
  }

  const assessment = await db.assessment.create({
    data: {
      courseId,
      title: title.trim(),
      type,
      instructions: instructions?.trim() || null,
      timeLimit: timeLimit && timeLimit > 0 ? timeLimit : null,
      status: "DRAFT",
      policy: { create: {} },
    },
  });

  await db.assessmentGenerationConfig.create({
    data: {
      assessmentId: assessment.id,
      materialIds: materialIds as unknown as object,
      professorGuidance: guidance as unknown as object,
      policyRules: policyRules as unknown as object,
      generationStatus: "PENDING",
    },
  });

  try {
    const result = await generateAssessment(
      assessment.id,
      courseId,
      type,
      materialIds,
      guidance,
      policyRules,
      userId
    );

    if (result.instructions && !assessment.instructions) {
      await db.assessment.update({
        where: { id: assessment.id },
        data: { instructions: result.instructions },
      });
    }

    const persistResult = await persistGeneratedQuestions(
      assessment.id,
      courseId,
      result.questions
    );

    // Refresh assessment↔material linkage now that we have accurate
    // per-material question counts from persistence. `generateAssessment`
    // creates initial links with count=0; here we overwrite them with the
    // real numbers so the professor "used in" view is trustworthy.
    try {
      const { linkAssessmentToMaterials } = await import(
        "@/lib/services/material-graph"
      );
      const materialIdsWithQuestions = Object.keys(
        persistResult.materialQuestionCounts
      );
      if (materialIdsWithQuestions.length > 0) {
        await linkAssessmentToMaterials(
          assessment.id,
          materialIdsWithQuestions,
          {
            role: "source",
            questionCounts: persistResult.materialQuestionCounts,
          }
        );
      }
    } catch {
      // best-effort; the initial links are already in place
    }

    return NextResponse.json(
      {
        assessment: { id: assessment.id },
        generation: {
          questionsGenerated: result.questions.length,
          questionsCreated: persistResult.created,
          topicsCreated: persistResult.topicsCreated,
          conceptsCreated: persistResult.conceptsCreated,
          questionsWithSource: persistResult.questionsWithSource,
          materialQuestionCounts: persistResult.materialQuestionCounts,
          coverageLevel: result.coverageLevel,
          confidenceLevel: result.confidenceLevel,
          warnings: result.warnings,
          generationSummary: result.generationSummary,
          designRationale: result.designRationale,
          sourceAttribution: result.sourceAttribution,
          topicDistribution: result.topicDistribution,
          difficultyDistribution: result.difficultyDistribution,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Generation failed";
    return NextResponse.json(
      {
        error: "Assessment generation failed",
        message,
        assessmentId: assessment.id,
      },
      { status: 500 }
    );
  }
}
