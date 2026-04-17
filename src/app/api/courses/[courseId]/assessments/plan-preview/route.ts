import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import type {
  ProfessorGuidance,
  PolicyRules,
} from "@/lib/services/assessment-generation";
import { getInsightsForMaterials } from "@/lib/services/material-analysis";
import { retrieveChunks } from "@/lib/services/retrieval";
import { filterChunksForGeneration } from "@/lib/services/assessment-quality";
import { extractAssessableUnits } from "@/lib/services/assessable-units";
import { planAssessment } from "@/lib/services/assessment-planner";

// ───────────────────────────────────────────────────────────────────────────
//  POST /api/courses/[courseId]/assessments/plan-preview
//
//  Returns the deterministic QuestionPlan[] that the v2 pipeline will use
//  when the professor hits "Generate". The preview runs the cheap front
//  half of the pipeline (retrieval → chunk filter → unit extraction →
//  planner) and returns the plan without creating an Assessment row,
//  persisting questions, or spending question-generation tokens.
//
//  Because the planner is deterministic, the plan returned here is EXACTLY
//  the plan that `/generate` will consume when it runs with the same
//  inputs. This makes the wizard's "Preview plan" step honest — the
//  distribution chips the professor sees are the distribution they'll get.
// ───────────────────────────────────────────────────────────────────────────

interface PlanPreviewBody {
  type: "QUIZ" | "EXAM" | "BENCHMARK";
  materialIds: string[];
  guidance: ProfessorGuidance;
  policyRules: PolicyRules;
}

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
    select: { id: true, professorId: true },
  });
  if (!course) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  let body: PlanPreviewBody;
  try {
    body = (await req.json()) as PlanPreviewBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { type, materialIds, guidance, policyRules } = body;
  if (!type || !materialIds?.length || !guidance) {
    return NextResponse.json(
      { error: "Missing required fields: type, materialIds, guidance" },
      { status: 400 }
    );
  }

  try {
    const intel = await getInsightsForMaterials(materialIds);

    const guidanceTopics = (guidance.importantTopics ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const requiredTopics = (guidance.requiredTopics ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const extractedHigh =
      intel?.topics
        ?.filter((t: { importance?: string }) => t.importance === "HIGH")
        .map((t: { name: string }) => t.name) ?? [];
    const extractedOther =
      intel?.topics
        ?.filter((t: { importance?: string }) => t.importance !== "HIGH")
        .map((t: { name: string }) => t.name) ?? [];
    const allTopicHints = dedupe([
      ...guidanceTopics,
      ...requiredTopics,
      ...extractedHigh,
      ...extractedOther,
    ]).slice(0, 18);
    const allConceptHints = (intel?.concepts ?? [])
      .map((c: { name: string }) => c.name)
      .slice(0, 20);

    const allowedUserIds = course.professorId
      ? [userId, course.professorId]
      : undefined;

    const rawChunks = await retrieveChunks({
      materialIds,
      query: [
        guidance.importantTopics,
        guidance.requiredTopics,
        guidance.commonMistakes,
      ]
        .filter(Boolean)
        .join(" "),
      topicHints: allTopicHints,
      conceptHints: allConceptHints,
      topK: 36,
      userId,
      allowedUserIds,
      includeUnmatched: true,
    });

    const qualityFilter = filterChunksForGeneration(rawChunks);

    if (qualityFilter.kept.length === 0) {
      return NextResponse.json(
        {
          error:
            "No usable content found in the selected materials. The chunks were rejected as non-academic (announcements, logistics, empty headings, or broken extraction).",
        },
        { status: 422 }
      );
    }

    const materialTitles = [
      ...new Set(qualityFilter.kept.map((k) => k.chunk.materialTitle)),
    ];

    const unitExtraction = await extractAssessableUnits(qualityFilter.kept, {
      targetCount: guidance.questionCount ?? 15,
      topicHints: allTopicHints,
      conceptHints: allConceptHints,
      materialTitles,
    });

    const plan = planAssessment({
      units: unitExtraction.units,
      guidance,
      policy: policyRules,
      assessmentType: type,
    });

    // Compact the plan for the wire — the wizard only needs slot metadata,
    // not the full unit body per slot.
    const wireSlots = plan.slots.map((s) => ({
      slotId: s.slotId,
      order: s.order,
      type: s.type,
      difficulty: s.difficulty,
      cognitiveLevel: s.cognitiveLevel,
      rigorBoost: s.rigorBoost,
      points: s.points,
      requiredTopic: s.requiredTopic,
      isImportantTopic: s.isImportantTopic,
      emphasisArea: s.emphasisArea,
      angle: s.angle,
      isReuse: s.isReuse,
      pinCorrectBool: s.pinCorrectBool,
      unit: {
        id: s.unit.id,
        type: s.unit.type,
        title: s.unit.title,
        topic: s.unit.topic,
        concept: s.unit.concept,
      },
    }));

    return NextResponse.json({
      slots: wireSlots,
      distribution: plan.distribution,
      warnings: plan.warnings,
      unitShortfall: plan.unitShortfall,
      unitsFound: unitExtraction.units.length,
      chunksFound: qualityFilter.kept.length,
      materialTitles,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error("plan-preview failed", { courseId, error: message });
    return NextResponse.json(
      { error: `Plan preview failed: ${message}` },
      { status: 500 }
    );
  }
}

function dedupe(arr: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of arr) {
    const k = s.trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}
