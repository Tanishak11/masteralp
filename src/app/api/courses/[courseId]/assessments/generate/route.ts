import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  generateAssessment,
  persistGeneratedQuestions,
  type ProfessorGuidance,
  type PolicyRules,
  type GenerationProgressEvent,
} from "@/lib/services/assessment-generation";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";

// ───────────────────────────────────────────────────────────────────────────
//  POST /api/courses/[courseId]/assessments/generate
//
//  Streams assessment generation progress as Server-Sent Events. The
//  client (assessment-wizard.tsx) consumes the stream via `fetch` +
//  `response.body.getReader()` rather than `EventSource` because we need
//  to POST the generation config in the request body — EventSource is
//  GET-only.
//
//  Event types emitted:
//    - stage         {stage: "retrieval"|"extraction"|"generation:start"|
//                            "generation:batch-complete"|"validation"|
//                            "complete", ...details}
//    - complete      {assessment, generation}     ← final payload
//    - error         {message, assessmentId?}     ← on failure
//
//  Stream stays open until either `complete` or `error` is emitted.
// ───────────────────────────────────────────────────────────────────────────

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

  // Create the assessment record + config BEFORE opening the stream so
  // any DB-level failure surfaces as a normal JSON 500 instead of half-
  // closed SSE that the client can't easily recover from.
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

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      try {
        const onProgress = (ev: GenerationProgressEvent) => {
          send("stage", ev);
        };

        const result = await generateAssessment(
          assessment.id,
          courseId,
          type,
          materialIds,
          guidance,
          policyRules,
          userId,
          onProgress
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

        // Refresh assessment↔material linkage with real per-material
        // question counts (initial links from generateAssessment have count=0).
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
          // best-effort; initial links are already in place
        }

        send("complete", {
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
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Generation failed";
        send("error", { message, assessmentId: assessment.id });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Tell intermediaries (Cloud Run frontend, Vercel edge) not to
      // buffer the stream; without this we'd see all events arrive
      // bunched at the end instead of progressively.
      "X-Accel-Buffering": "no",
    },
  });
}
