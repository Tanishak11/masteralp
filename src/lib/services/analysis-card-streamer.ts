/**
 * Analysis Card streaming builder — Phase 10e.3 (Path 100×).
 *
 * Same job as `buildAnalysisCard` (5-agent parallel orchestration),
 * but yields each section the moment its agent resolves rather than
 * waiting for the whole batch. The route handler pipes the yielded
 * events to the client as SSE frames, so the card renders
 * progressively (header first, then Why, Tip, etc.) and the perceived
 * latency disappears.
 *
 * Implementation note: under the hood we still fire `councilCall` per
 * agent (so retry + schema validation behave identically), but instead
 * of `Promise.allSettled` we route each promise through a small
 * settled-as-they-arrive queue so the generator can yield in resolve-
 * order rather than declaration-order.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import type { AgentContext } from "@/lib/agents/types";
import { criticAgent } from "@/lib/agents/definitions/council/critic";
import { pedagogueAgent } from "@/lib/agents/definitions/council/pedagogue";
import { curatorAgent } from "@/lib/agents/definitions/council/curator";
import { diagnosticianAgent } from "@/lib/agents/definitions/council/diagnostician";
import { coachAgent } from "@/lib/agents/definitions/council/coach";
import { getStudentTone } from "@/lib/services/emotional-tone";
import {
  findNextExamForConcept,
  type NextExamForConcept,
} from "@/lib/services/exam-coverage";
import type {
  AnalysisCardData,
  AnalysisSection,
  CitationChip,
  ConceptChip,
  ConnectsToSection,
  QuestionTypeKey,
  ReferBackToSection,
} from "@/lib/types/path";
import type { AnalysisBuilderInput } from "@/lib/services/analysis-card-builder";

// ─── Public stream events ─────────────────────────────────────────

export type AnalysisStreamEvent =
  | { kind: "header"; text: string; isCorrect: boolean }
  | { kind: "section"; sectionKey: AnalysisSectionKey; payload: SectionPayload }
  | { kind: "done"; card: AnalysisCardData }
  | { kind: "error"; message: string };

export type AnalysisSectionKey =
  | "whyOrWhatHappened"
  | "tip"
  | "trick"
  | "referBackTo"
  | "connectsTo"
  | "commonPitfall";

type SectionPayload = AnalysisSection | ReferBackToSection | ConnectsToSection | null;

// ─── Public entry point ───────────────────────────────────────────

export async function* streamAnalysisCard(
  input: AnalysisBuilderInput,
  ctx: AgentContext,
): AsyncGenerator<AnalysisStreamEvent> {
  const startedAt = Date.now();

  const confLikert = clamp(input.studentConfidence, 1, 5) as 1 | 2 | 3 | 4 | 5;
  const confEnum = (
    ["VERY_LOW", "LOW", "MEDIUM", "HIGH", "VERY_HIGH"] as const
  )[confLikert - 1];

  const conceptId = input.conceptId ?? `concept_synthetic_${input.questionId}`;
  const conceptName =
    input.conceptName ??
    deriveConceptNameFromQuestion(input.questionText) ??
    "this concept";

  // ─── Build per-agent promises (mirrors buildAnalysisCard) ──
  const criticPromise = councilCall({
    agent: criticAgent,
    ctx,
    input: {
      artifact: {
        kind: "question" as const,
        questionText: input.questionText.slice(0, 2000),
        questionType: mapToCriticType(input.questionType),
        options: input.options ? input.options.slice(0, 6).map((o) => o.slice(0, 560)) : null,
        answerKey:
          input.correctAnswer.kind === "index"
            ? { kind: "index" as const, value: Math.max(0, input.correctAnswer.value) }
            : { kind: "text" as const, value: input.correctAnswer.value.slice(0, 8000) },
        rubric: input.rubric.slice(0, 8).map((r) => r.slice(0, 280)),
      },
      conceptId: input.conceptId,
      conceptName: input.conceptName,
    },
  });

  const pedagoguePromise = councilCall({
    agent: pedagogueAgent,
    ctx,
    input: {
      studentId: ctx.studentId,
      courseId: ctx.courseId ?? "",
      conceptId,
      pKnown: clamp(input.pKnown, 0, 1),
      recentResponses: input.recentResponses.slice(0, 10).map((r) => ({
        isCorrect: r.isCorrect,
        confidence: r.confidence,
      })),
      diagnosis: null,
      intent: "pick_strategy" as const,
      hintLevel: null,
      priorHints: [],
      questionContext: null,
    },
  });

  const trickPromise: Promise<{ output: { trick: string | null } } | null> = !input.isCorrect
    ? councilCall({
        agent: pedagogueAgent,
        ctx,
        input: {
          studentId: ctx.studentId,
          courseId: ctx.courseId ?? "",
          conceptId,
          pKnown: clamp(input.pKnown, 0, 1),
          recentResponses: input.recentResponses.slice(0, 10).map((r) => ({
            isCorrect: r.isCorrect,
            confidence: r.confidence,
          })),
          diagnosis: null,
          intent: "generate_trick" as const,
          hintLevel: null,
          priorHints: [],
          questionContext: buildTrickContext(input),
        },
      })
    : Promise.resolve(null);

  const curatorPromise = councilCall({
    agent: curatorAgent,
    ctx,
    input: {
      studentId: ctx.studentId,
      courseId: ctx.courseId ?? "",
      conceptId,
      intentHint: `Analysis Card for question: ${truncate(input.questionText, 200)}. Student ${
        input.isCorrect ? "got it right" : "got it wrong"
      }. Find the single best chunk to refer them to.`,
      strategy: null,
    },
  });

  const diagnosticianPromise = councilCall({
    agent: diagnosticianAgent,
    ctx,
    input: {
      studentId: ctx.studentId,
      courseId: ctx.courseId ?? "",
      conceptId,
      recentResponses: [
        {
          questionId: input.questionId,
          isCorrect: input.isCorrect,
          confidence: confEnum,
          timeMs: null,
          errorTag: null,
        },
        ...input.recentResponses.slice(0, 19).map((r) => ({
          questionId: r.questionId,
          isCorrect: r.isCorrect,
          confidence: r.confidence
            ? (["VERY_LOW", "LOW", "MEDIUM", "HIGH", "VERY_HIGH"] as const)[r.confidence - 1]
            : null,
          timeMs: r.timeMs,
          errorTag: r.errorTag,
        })),
      ],
    },
  });

  // Pillar 8 — fetch tone preference (default WARM) and fold into the
  // Coach input so encouragement copy + densityHint honor the student's
  // setting from /coach > settings.
  const coachPromise = getStudentTone(ctx.studentId).then((tonePreference) =>
    councilCall({
      agent: coachAgent,
      ctx,
      input: {
        studentId: ctx.studentId,
        courseId: ctx.courseId ?? "",
        contextLine:
          input.contextLine.slice(0, 280) ||
          (input.isCorrect
            ? `Student got "${truncate(conceptName, 80)}" right with ${confLikert}/5 confidence`
            : `Student got "${truncate(conceptName, 80)}" wrong with ${confLikert}/5 confidence`),
        streakDays: input.streakDays,
        recentPaceMinutesPerDay: input.recentPaceMinutesPerDay,
        tonePreference,
      },
    }),
  );

  const examPromise: Promise<NextExamForConcept | null> = input.conceptId
    ? findNextExamForConcept(input.conceptId, ctx.courseId ?? "")
    : Promise.resolve(null);

  // ─── Settled-as-they-arrive queue ───────────────────────────
  // Each tagged promise pushes a Settled into the queue when it
  // resolves; the generator drains the queue in arrival order and
  // emits the corresponding stream event.

  type AgentKey =
    | "critic"
    | "pedagogue"
    | "trick"
    | "curator"
    | "diagnostician"
    | "coach"
    | "exam";

  type Settled = { key: AgentKey; ok: true; value: unknown } | { key: AgentKey; ok: false; error: unknown };

  const queue: Settled[] = [];
  let resolveNext: (() => void) | null = null;
  const wake = () => {
    const r = resolveNext;
    resolveNext = null;
    r?.();
  };

  const tag = <T,>(key: AgentKey, p: Promise<T>) =>
    p
      .then((value) => {
        queue.push({ key, ok: true, value });
        wake();
      })
      .catch((error) => {
        queue.push({ key, ok: false, error });
        wake();
      });

  const allTagged: Array<Promise<void>> = [
    tag("critic", criticPromise),
    tag("pedagogue", pedagoguePromise),
    tag("trick", trickPromise),
    tag("curator", curatorPromise),
    tag("diagnostician", diagnosticianPromise),
    tag("coach", coachPromise),
    tag("exam", examPromise),
  ];

  // ─── Accumulators for the final card ────────────────────────
  let critic: { summary: string; verdict: string } | null = null;
  let pedagogue: { reasoningLine: string } | null = null;
  let trick: { trick: string | null } | null = null;
  let curator: {
    materials: Array<{
      chunkId: string;
      materialTitle: string;
      sectionTitle: string | null;
      snippet: string;
      relevanceReason: string;
    }>;
  } | null = null;
  let diagnostician: {
    rationale: string;
    posteriorOverMisconceptions?: Array<{ label: string; probability: number }>;
    prereqGap?: { conceptId: string } | null;
  } | null = null;
  let coach: { encouragement: string | null } | null = null;
  let exam: NextExamForConcept | null = null;

  // Track which sections have been emitted so we can fill the final
  // card payload from these accumulators. Sections that depend on more
  // than one agent (whyOrWhatHappened on critic+diagnostician, header
  // on coach+isCorrect, connectsTo on diagnostician+exam+focus) are
  // only emitted once *all* their inputs have arrived.

  const emittedHeader = { value: false };
  const emittedKeys = new Set<AnalysisSectionKey>();

  const tryEmitHeader = () => {
    if (emittedHeader.value || !coach) return null;
    emittedHeader.value = true;
    return {
      kind: "header" as const,
      text: pickHeader({
        isCorrect: input.isCorrect,
        coachEncouragement: coach.encouragement,
      }),
      isCorrect: input.isCorrect,
    };
  };

  const tryEmitWhy = () => {
    if (emittedKeys.has("whyOrWhatHappened")) return null;
    // Right answer: only need critic. Wrong answer: prefer
    // diagnostician for specific misconception, but emit critic
    // fallback if diagnostician errors.
    if (input.isCorrect) {
      if (!critic) return null;
    } else {
      if (!diagnostician && !critic) return null;
    }
    emittedKeys.add("whyOrWhatHappened");
    return {
      kind: "section" as const,
      sectionKey: "whyOrWhatHappened" as const,
      payload: pickWhyOrWhatHappened({
        isCorrect: input.isCorrect,
        criticSummary: critic?.summary ?? null,
        diagRationale: diagnostician?.rationale ?? null,
        topMisconceptionLabel:
          diagnostician?.posteriorOverMisconceptions?.[0]?.label ?? null,
      }),
    };
  };

  const tryEmitTip = () => {
    if (emittedKeys.has("tip") || !pedagogue) return null;
    emittedKeys.add("tip");
    return {
      kind: "section" as const,
      sectionKey: "tip" as const,
      payload: pedagogue.reasoningLine
        ? ({ textMarkdown: pedagogue.reasoningLine, generatedBy: "pedagogue" } as AnalysisSection)
        : null,
    };
  };

  const tryEmitTrick = () => {
    if (emittedKeys.has("trick")) return null;
    // Always emitted on wrong answers (may be null payload). Skipped
    // entirely on correct answers — we never queued the trick call.
    if (input.isCorrect) {
      emittedKeys.add("trick");
      return {
        kind: "section" as const,
        sectionKey: "trick" as const,
        payload: null,
      };
    }
    if (trick === null) return null;
    emittedKeys.add("trick");
    return {
      kind: "section" as const,
      sectionKey: "trick" as const,
      payload:
        trick.trick && trick.trick.trim().length > 0
          ? ({ textMarkdown: trick.trick, generatedBy: "pedagogue:trick" } as AnalysisSection)
          : null,
    };
  };

  const tryEmitReferBackTo = () => {
    if (emittedKeys.has("referBackTo") || !curator) return null;
    emittedKeys.add("referBackTo");
    return {
      kind: "section" as const,
      sectionKey: "referBackTo" as const,
      payload: pickReferBackTo(curator),
    };
  };

  const tryEmitConnectsTo = async () => {
    if (emittedKeys.has("connectsTo")) return null;
    // Connects-to depends on diagnostician (for prereqGap) and the exam
    // helper. Wait for both before emitting so the chip set arrives in
    // one paint, not two.
    if (!diagnostician || exam === undefined) return null;
    emittedKeys.add("connectsTo");
    const prereqId = diagnostician.prereqGap?.conceptId ?? null;
    const prereqName = await resolveConceptDisplayName(prereqId);
    return {
      kind: "section" as const,
      sectionKey: "connectsTo" as const,
      payload: pickConnectsTo({
        focusConceptId: input.conceptId,
        focusConceptName: input.conceptName,
        diagnosticianPrereqId: prereqId,
        diagnosticianPrereqName: prereqName,
        examChip: exam,
      }),
    };
  };

  const tryEmitCommonPitfall = () => {
    if (emittedKeys.has("commonPitfall")) return null;
    if (input.isCorrect) {
      emittedKeys.add("commonPitfall");
      return {
        kind: "section" as const,
        sectionKey: "commonPitfall" as const,
        payload: null,
      };
    }
    if (!diagnostician) return null;
    emittedKeys.add("commonPitfall");
    const top = diagnostician.posteriorOverMisconceptions?.[0];
    return {
      kind: "section" as const,
      sectionKey: "commonPitfall" as const,
      payload: top
        ? ({
            textMarkdown: `When students miss this, it's usually because: ${top.label}.`,
            generatedBy: "diagnostician",
          } as AnalysisSection)
        : null,
    };
  };

  // Pull from queue, update accumulators, yield any newly-completable
  // sections. Continues until all 7 promises have settled.
  let pendingCount = allTagged.length;

  while (pendingCount > 0) {
    if (queue.length === 0) {
      await new Promise<void>((r) => {
        resolveNext = r;
      });
    }

    while (queue.length > 0) {
      const settled = queue.shift()!;
      pendingCount -= 1;

      if (!settled.ok) {
        logger.warn(`analysis-card-streamer: ${settled.key} failed`, {
          questionId: input.questionId,
          conceptId,
          error:
            settled.error instanceof Error
              ? settled.error.message
              : String(settled.error),
        });
        // Mark accumulator with a "failed" sentinel so the section
        // emitter falls back gracefully. For most agents this means
        // setting the accumulator to a defined empty value so
        // downstream `tryEmit*` checks treat it as "arrived".
        if (settled.key === "critic")
          critic = { summary: "", verdict: "approve" };
        if (settled.key === "pedagogue") pedagogue = { reasoningLine: "" };
        if (settled.key === "trick") trick = { trick: null };
        if (settled.key === "curator") curator = { materials: [] };
        if (settled.key === "diagnostician")
          diagnostician = { rationale: "", posteriorOverMisconceptions: [], prereqGap: null };
        if (settled.key === "coach") coach = { encouragement: null };
        if (settled.key === "exam") exam = null;
      } else {
        switch (settled.key) {
          case "critic":
            critic = (settled.value as { trace: unknown; output: typeof critic }).output as {
              summary: string;
              verdict: string;
            };
            break;
          case "pedagogue":
            pedagogue = (settled.value as { trace: unknown; output: { reasoningLine: string } })
              .output;
            break;
          case "trick":
            trick = settled.value
              ? ((settled.value as { trace?: unknown; output: { trick: string | null } }).output ??
                { trick: null })
              : { trick: null };
            break;
          case "curator":
            curator = (settled.value as { trace: unknown; output: typeof curator }).output as {
              materials: Array<{
                chunkId: string;
                materialTitle: string;
                sectionTitle: string | null;
                snippet: string;
                relevanceReason: string;
              }>;
            };
            break;
          case "diagnostician":
            diagnostician = (settled.value as { trace: unknown; output: typeof diagnostician })
              .output as {
              rationale: string;
              posteriorOverMisconceptions?: Array<{ label: string; probability: number }>;
              prereqGap?: { conceptId: string } | null;
            };
            break;
          case "coach":
            coach = (settled.value as { trace: unknown; output: typeof coach }).output as {
              encouragement: string | null;
            };
            break;
          case "exam":
            exam = settled.value as NextExamForConcept | null;
            break;
        }
      }

      // Try every emitter — they're idempotent; whichever can fire now
      // will, others stay queued for later events.
      const headerEv = tryEmitHeader();
      if (headerEv) yield headerEv;

      const whyEv = tryEmitWhy();
      if (whyEv) yield whyEv;

      const tipEv = tryEmitTip();
      if (tipEv) yield tipEv;

      const trickEv = tryEmitTrick();
      if (trickEv) yield trickEv;

      const referEv = tryEmitReferBackTo();
      if (referEv) yield referEv;

      const connectsEv = await tryEmitConnectsTo();
      if (connectsEv) yield connectsEv;

      const pitfallEv = tryEmitCommonPitfall();
      if (pitfallEv) yield pitfallEv;
    }
  }

  // Wait for all tagged promises to fully resolve their .then handlers
  // before we assemble the final card (defensive — by this point they
  // already have, but await keeps the contract explicit).
  await Promise.all(allTagged);

  // ─── Final assembly ────────────────────────────────────────
  const finalCard: AnalysisCardData = {
    questionId: input.questionId,
    isCorrect: input.isCorrect,
    header: pickHeader({
      isCorrect: input.isCorrect,
      coachEncouragement: coach?.encouragement ?? null,
    }),
    whyOrWhatHappened: pickWhyOrWhatHappened({
      isCorrect: input.isCorrect,
      criticSummary: critic?.summary ?? null,
      diagRationale: diagnostician?.rationale ?? null,
      topMisconceptionLabel:
        diagnostician?.posteriorOverMisconceptions?.[0]?.label ?? null,
    }),
    tip: pedagogue?.reasoningLine
      ? { textMarkdown: pedagogue.reasoningLine, generatedBy: "pedagogue" }
      : null,
    trick:
      trick?.trick && trick.trick.trim().length > 0
        ? { textMarkdown: trick.trick, generatedBy: "pedagogue:trick" }
        : null,
    referBackTo: pickReferBackTo(curator),
    connectsTo: pickConnectsTo({
      focusConceptId: input.conceptId,
      focusConceptName: input.conceptName,
      diagnosticianPrereqId: diagnostician?.prereqGap?.conceptId ?? null,
      diagnosticianPrereqName: await resolveConceptDisplayName(
        diagnostician?.prereqGap?.conceptId ?? null,
      ),
      examChip: exam,
    }),
    commonPitfall:
      !input.isCorrect && diagnostician?.posteriorOverMisconceptions?.[0]
        ? {
            textMarkdown: `When students miss this, it's usually because: ${diagnostician.posteriorOverMisconceptions[0].label}.`,
            generatedBy: "diagnostician",
          }
        : null,
    peerVoice: null,
    verifierVerdict: null,
    cachedAt: new Date().toISOString(),
  };

  logger.info("analysis-card-streamer: done", {
    questionId: input.questionId,
    conceptId,
    durationMs: Date.now() - startedAt,
    isCorrect: input.isCorrect,
  });

  yield { kind: "done", card: finalCard };
}

// ─── Section pickers (mirror analysis-card-builder for parity) ────

function pickHeader(args: {
  isCorrect: boolean;
  coachEncouragement: string | null;
}): string {
  if (args.coachEncouragement) return args.coachEncouragement;
  return args.isCorrect ? "Right on." : "Not quite — and we know why.";
}

function pickWhyOrWhatHappened(args: {
  isCorrect: boolean;
  criticSummary: string | null;
  diagRationale: string | null;
  topMisconceptionLabel: string | null;
}): AnalysisSection {
  if (args.isCorrect) {
    if (args.criticSummary) {
      return { textMarkdown: args.criticSummary, generatedBy: "critic" };
    }
    return {
      textMarkdown:
        "You arrived at the right answer. The reasoning here is sound — the moves you used line up with what this concept asks for.",
      generatedBy: "fallback",
    };
  }
  if (args.diagRationale) {
    return { textMarkdown: args.diagRationale, generatedBy: "diagnostician" };
  }
  if (args.topMisconceptionLabel) {
    return {
      textMarkdown: `It looks like you reached for: ${args.topMisconceptionLabel}.`,
      generatedBy: "diagnostician",
    };
  }
  return {
    textMarkdown:
      "Something tripped up here. We'll come back to this one in a different shape next time so it sticks.",
    generatedBy: "fallback",
  };
}

function pickReferBackTo(
  curator:
    | {
        materials: Array<{
          chunkId: string;
          materialTitle: string;
          sectionTitle: string | null;
          snippet: string;
          relevanceReason: string;
        }>;
      }
    | null,
): ReferBackToSection | null {
  const top = curator?.materials?.[0];
  if (!top) return null;

  const chip: CitationChip = {
    chunkId: top.chunkId,
    materialTitle: top.materialTitle,
    pageNumber: undefined,
    slideIndex: undefined,
    displayLabel: top.sectionTitle
      ? `${top.materialTitle} · ${top.sectionTitle}`
      : top.materialTitle,
  };

  return {
    textMarkdown: top.relevanceReason,
    generatedBy: "curator",
    citationChips: [chip],
  };
}

function pickConnectsTo(args: {
  focusConceptId: string | null;
  focusConceptName: string | null;
  diagnosticianPrereqId: string | null;
  /** Display name resolved from `db.concept`. Falls back to a generic
   *  "earlier concept" label rather than leaking the raw CUID. */
  diagnosticianPrereqName: string | null;
  examChip: NextExamForConcept | null;
}): ConnectsToSection {
  const prereq: ConceptChip | null = args.diagnosticianPrereqId
    ? {
        conceptId: args.diagnosticianPrereqId,
        conceptName: args.diagnosticianPrereqName ?? "earlier concept",
        masteryState: "in_progress",
      }
    : null;

  const downstream: ConceptChip | null =
    args.focusConceptId && args.focusConceptName
      ? {
          conceptId: args.focusConceptId,
          conceptName: args.focusConceptName,
          masteryState: "in_progress",
        }
      : null;

  const examConcept: ConceptChip | null =
    args.examChip && args.focusConceptId && args.focusConceptName
      ? {
          conceptId: args.focusConceptId,
          conceptName: args.focusConceptName,
          masteryState: "in_progress",
          examTitle: args.examChip.examTitle,
        }
      : null;

  return {
    prereqConcept: prereq,
    downstreamConcept: downstream,
    examConcept,
    generatedBy: "curator+diagnostician+exam",
  };
}

// ─── Adapters (mirror analysis-card-builder) ──────────────────────

/**
 * Resolve a concept's human-readable name from its CUID. Returns null
 * (not the CUID) on miss/error so callers can fall back to a generic
 * label rather than leaking a database id into the UI as a chip name.
 */
async function resolveConceptDisplayName(
  conceptId: string | null,
): Promise<string | null> {
  if (!conceptId) return null;
  return await db.concept
    .findUnique({ where: { id: conceptId }, select: { name: true } })
    .then((c) => c?.name ?? null)
    .catch(() => null);
}

function mapToCriticType(
  t: QuestionTypeKey,
): "MULTIPLE_CHOICE" | "SHORT_ANSWER" | "LONG_ANSWER" {
  switch (t) {
    case "multiple_choice":
    case "multi_select":
      return "MULTIPLE_CHOICE";
    case "open_response":
    case "voice_teach_back":
    case "math_derivation":
    case "code":
      return "LONG_ANSWER";
    default:
      return "SHORT_ANSWER";
  }
}

function buildTrickContext(input: AnalysisBuilderInput): string {
  const studentAns =
    input.studentAnswer.kind === "index"
      ? `option ${input.studentAnswer.value}`
      : input.studentAnswer.value.slice(0, 200);
  const correctAns =
    input.correctAnswer.kind === "index"
      ? `option ${input.correctAnswer.value}`
      : input.correctAnswer.value.slice(0, 200);
  return [
    `Question: ${truncate(input.questionText, 600)}`,
    `Student answered: ${studentAns}`,
    `Correct answer: ${correctAns}`,
  ].join("\n");
}

function deriveConceptNameFromQuestion(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const head = trimmed.slice(0, 60);
  return head.length === 60 ? `${head}…` : head;
}

function clamp(n: number, lo: number, hi: number): number {
  if (Number.isNaN(n)) return lo;
  return Math.min(Math.max(n, lo), hi);
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
