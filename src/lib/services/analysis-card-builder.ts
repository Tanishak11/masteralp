/**
 * Analysis Card builder — Phase 10 (Path 100×).
 *
 * Per-question teaching surface that runs 5 council agents in parallel
 * (Critic + Pedagogue + Curator + Diagnostician + Coach) and assembles
 * the cross-cutting `AnalysisCardData` payload that the
 * `<AnalysisCard />` component renders.
 *
 * Key design choices:
 *   - **Parallel** via `Promise.allSettled`: a single agent failure must
 *     never kill the card. Per the plan §6.3 "ship 4-of-6 sections if any
 *     time out", we degrade gracefully and fill the missing section with
 *     a calm fallback line.
 *   - **No streaming yet** — the route returns the assembled JSON in one
 *     shot. P10e will swap to SSE assembly once the section layout is
 *     stable enough that a section-by-section reveal is the bottleneck.
 *   - **Agent input adaptation**: every council agent's input schema is
 *     shaped for its own job, so this module owns the question→agent
 *     translation. No agent definition was changed for P10.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { verifyDiagnosticianInference } from "@/lib/agents/council/verify";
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

// ─── Public input ─────────────────────────────────────────────────

export type AnalysisBuilderInput = {
  questionId: string;
  questionText: string;
  questionType: QuestionTypeKey;
  /** Options for MC / multi-select / spot-error. */
  options: string[] | null;
  /** Correct answer in normalized form. */
  correctAnswer:
    | { kind: "index"; value: number }
    | { kind: "text"; value: string };
  /** What the student submitted, normalized into the same shape. */
  studentAnswer:
    | { kind: "index"; value: number }
    | { kind: "text"; value: string };
  isCorrect: boolean;
  /** 1..5 — Likert from the ConfidenceSlider. */
  studentConfidence: 1 | 2 | 3 | 4 | 5;
  /** May be null on legacy sessions whose questions weren't concept-tagged. */
  conceptId: string | null;
  conceptName: string | null;
  /** Up to 20 most recent same-session responses on this concept (for Diagnostician). */
  recentResponses: Array<{
    questionId: string;
    isCorrect: boolean;
    confidence: 1 | 2 | 3 | 4 | 5 | null;
    timeMs: number | null;
    errorTag: string | null;
  }>;
  /** BKT posterior P(known); 0..1. Defaults to 0.5 if unavailable. */
  pKnown: number;
  /** Optional context line surfaced to the Coach ("3 wrong in a row"). */
  contextLine: string;
  /** Optional rubric text passed to Critic for free-response Qs. */
  rubric: string[];
  /** Streak days for Coach. */
  streakDays: number | null;
  /** Recent pace (min/day) for Coach. */
  recentPaceMinutesPerDay: number | null;
};

// ─── Public output assembly ───────────────────────────────────────

export async function buildAnalysisCard(
  input: AnalysisBuilderInput,
  ctx: AgentContext,
): Promise<AnalysisCardData> {
  const startedAt = Date.now();

  // Confidence dot 1..5 → 1..5 (pedagogue takes 1..5; diagnostician takes
  // VERY_LOW..VERY_HIGH). One adapter:
  const confLikert = clamp(input.studentConfidence, 1, 5) as
    | 1
    | 2
    | 3
    | 4
    | 5;
  const confEnum = (
    [
      "VERY_LOW",
      "LOW",
      "MEDIUM",
      "HIGH",
      "VERY_HIGH",
    ] as const
  )[confLikert - 1];

  // Build each agent's input. Where conceptId is missing we substitute a
  // synthetic placeholder so the Diagnostician/Pedagogue/Curator schemas
  // (which require a conceptId) can still validate. The synthesis is
  // logged and the resulting card sections fall back to the calm default.
  const conceptId = input.conceptId ?? `concept_synthetic_${input.questionId}`;
  const conceptName =
    input.conceptName ??
    deriveConceptNameFromQuestion(input.questionText) ??
    "this concept";

  // ─── Critic ──────────────────────────────────────────────────
  // Critic sees the question + answer key. It "cold-solves" and emits
  // verdict + issues. We use it for the "Why it works / What happened"
  // section. Map our extended QuestionTypeKey → Critic's 3-state enum.
  const criticTask = (async () => {
    const criticInput = {
      artifact: {
        kind: "question" as const,
        questionText: input.questionText.slice(0, 2000),
        questionType: mapToCriticType(input.questionType),
        options: input.options ? input.options.slice(0, 6).map((o) => o.slice(0, 560)) : null,
        answerKey:
          input.correctAnswer.kind === "index"
            ? {
                kind: "index" as const,
                value: Math.max(0, input.correctAnswer.value),
              }
            : {
                kind: "text" as const,
                value: input.correctAnswer.value.slice(0, 8000),
              },
        rubric: input.rubric.slice(0, 8).map((r) => r.slice(0, 280)),
      },
      conceptId: input.conceptId,
      conceptName: input.conceptName,
    };
    return councilCall({ agent: criticAgent, ctx, input: criticInput });
  })();

  // ─── Pedagogue (intent: pick_strategy) ─────────────────────
  // Always fired — produces strategy + reasoningLine for the Tip section.
  const pedagogueTask = councilCall({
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

  // ─── Pedagogue (intent: generate_trick) — wrong-only ───────
  // Per P10e plan §P10e.1: trick fires as a *second* Pedagogue call,
  // only on wrong answers (mnemonic is most valuable when the student
  // needs to remember the rule next time). Saves ~half the Pedagogue
  // token cost across a session vs. running on every Q.
  // Sketch submissions: skip the trick entirely. A mnemonic is a
  // text-shaped artifact targeted at a text-shaped wrong answer; an
  // image submission has no parseable mistake to mnemonicize.
  const trickTask = !input.isCorrect && !isImageAnswer(input.studentAnswer)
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

  // ─── Curator ────────────────────────────────────────────────
  const curatorTask = councilCall({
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

  // ─── Diagnostician ─────────────────────────────────────────
  // Only meaningful on wrong answers, but we run it regardless so a
  // borderline-correct (high confidence + slow time) still surfaces a
  // misconception probe. The agent is short-circuit-cheap when the
  // pattern is clean.
  const diagnosticianTask = councilCall({
    agent: diagnosticianAgent,
    ctx,
    input: {
      studentId: ctx.studentId,
      courseId: ctx.courseId ?? "",
      conceptId,
      recentResponses: [
        // Include the just-submitted answer first.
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
            ? ([
                "VERY_LOW",
                "LOW",
                "MEDIUM",
                "HIGH",
                "VERY_HIGH",
              ] as const)[r.confidence - 1]
            : null,
          timeMs: r.timeMs,
          errorTag: r.errorTag,
        })),
      ],
    },
  });

  // ─── Coach ──────────────────────────────────────────────────
  // Pillar 8 — fold the student's tone preference into the input so
  // Coach modulates encouragement copy + densityHint per their pick.
  // Defaults to WARM when the row is missing.
  const tonePreferenceTask = getStudentTone(ctx.studentId);
  const coachTask = tonePreferenceTask.then((tonePreference) =>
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

  // Phase 10e — also resolve "next exam covering this concept" in
  // parallel with the agent calls. Returns null gracefully if the
  // course has no syllabus loaded.
  const examTask: Promise<NextExamForConcept | null> = input.conceptId
    ? findNextExamForConcept(input.conceptId, ctx.courseId ?? "")
    : Promise.resolve(null);

  // Verifier (self-check on Diagnostician inference). Chains off the
  // Diagnostician promise — Verifier needs the inference + recent
  // responses to verify against. Only runs on wrong answers with a
  // non-empty misconception posterior (the only place Verifier can
  // meaningfully agree/disagree). Failures resolve to null so a
  // Verifier outage never breaks the card.
  const verifierTask: Promise<{ verdict: "pass" | "flag" } | null> = !input.isCorrect
    ? diagnosticianTask
        .then(async (diagRes) => {
          const inference = diagRes.output;
          if (!inference?.posteriorOverMisconceptions?.length) return null;
          const result = await verifyDiagnosticianInference({
            ctx,
            studentId: ctx.studentId,
            courseId: ctx.courseId ?? "",
            conceptId,
            inference,
            recentResponses: input.recentResponses.slice(0, 20).map((r) => ({
              questionId: r.questionId,
              isCorrect: r.isCorrect,
              confidence: r.confidence
                ? ([
                    "VERY_LOW",
                    "LOW",
                    "MEDIUM",
                    "HIGH",
                    "VERY_HIGH",
                  ] as const)[r.confidence - 1]
                : null,
              timeMs: r.timeMs,
              errorTag: r.errorTag,
            })),
          });
          return { verdict: result.output.verdict };
        })
        .catch((err) => {
          logger.warn("analysis-card-builder: verifier failed; carrying on without verdict", {
            questionId: input.questionId,
            error: err instanceof Error ? err.message : String(err),
          });
          return null;
        })
    : Promise.resolve(null);

  const [
    criticRes,
    pedagogueRes,
    curatorRes,
    diagnosticianRes,
    coachRes,
    trickRes,
    examRes,
    verifierRes,
  ] = await Promise.allSettled([
    criticTask,
    pedagogueTask,
    curatorTask,
    diagnosticianTask,
    coachTask,
    trickTask,
    examTask,
    verifierTask,
  ]);

  // Log any failures — they don't break the card, but Meta-Prompter
  // wants to see them.
  for (const [name, res] of [
    ["critic", criticRes],
    ["pedagogue", pedagogueRes],
    ["curator", curatorRes],
    ["diagnostician", diagnosticianRes],
    ["coach", coachRes],
    ["pedagogue:trick", trickRes],
  ] as const) {
    if (res.status === "rejected") {
      logger.warn(`analysis-card-builder: ${name} failed; section will fall back`, {
        questionId: input.questionId,
        conceptId,
        error: res.reason instanceof Error ? res.reason.message : String(res.reason),
      });
    }
  }

  // ─── Assembly ──────────────────────────────────────────────
  const critic = criticRes.status === "fulfilled" ? criticRes.value.output : null;
  const pedagogue = pedagogueRes.status === "fulfilled" ? pedagogueRes.value.output : null;
  const curator = curatorRes.status === "fulfilled" ? curatorRes.value.output : null;
  const diagnostician =
    diagnosticianRes.status === "fulfilled" ? diagnosticianRes.value.output : null;
  const coach = coachRes.status === "fulfilled" ? coachRes.value.output : null;

  const header = pickHeader({
    isCorrect: input.isCorrect,
    coachEncouragement: coach?.encouragement ?? null,
  });

  const whyOrWhatHappened: AnalysisSection = pickWhyOrWhatHappened({
    isCorrect: input.isCorrect,
    criticSummary: critic?.summary ?? null,
    diagRationale: diagnostician?.rationale ?? null,
    topMisconceptionLabel: diagnostician?.posteriorOverMisconceptions?.[0]?.label ?? null,
  });

  const tip: AnalysisSection | null = pedagogue?.reasoningLine
    ? {
        textMarkdown: pedagogue.reasoningLine,
        generatedBy: "pedagogue",
      }
    : null;

  // Phase 10e — `trick` populated only on wrong answers. The trick
  // call is fired in parallel with the strategy call (see `trickTask`
  // above) and may legitimately return `trick: null` when the model
  // judges no good mnemonic fits — better than filler.
  const trickOutput =
    trickRes.status === "fulfilled" && trickRes.value
      ? trickRes.value.output
      : null;
  const trick: AnalysisSection | null =
    trickOutput?.trick && trickOutput.trick.trim().length > 0
      ? {
          textMarkdown: trickOutput.trick,
          generatedBy: "pedagogue:trick",
        }
      : null;

  const referBackTo: ReferBackToSection | null = pickReferBackTo(curator);

  const examChip = examRes.status === "fulfilled" ? examRes.value : null;
  const diagnosticianPrereqId = diagnostician?.prereqGap?.conceptId ?? null;
  const diagnosticianPrereqName = await resolveConceptDisplayName(
    diagnosticianPrereqId,
  );
  const connectsTo: ConnectsToSection = pickConnectsTo({
    focusConceptId: input.conceptId,
    focusConceptName: input.conceptName,
    diagnosticianPrereqId,
    diagnosticianPrereqName,
    examChip,
  });

  const commonPitfall: AnalysisSection | null =
    !input.isCorrect && diagnostician?.posteriorOverMisconceptions?.[0]
      ? {
          textMarkdown: `When students miss this, it's usually because: ${diagnostician.posteriorOverMisconceptions[0].label}.`,
          generatedBy: "diagnostician",
        }
      : null;

  const verifierVerdict =
    verifierRes.status === "fulfilled" && verifierRes.value
      ? verifierRes.value.verdict
      : null;

  const card: AnalysisCardData = {
    questionId: input.questionId,
    isCorrect: input.isCorrect,
    header,
    whyOrWhatHappened,
    tip,
    trick,
    referBackTo,
    connectsTo,
    commonPitfall,
    peerVoice: null, // P25 (Synthetic Peer 6th slot)
    verifierVerdict,
    cachedAt: new Date().toISOString(),
  };

  logger.info("analysis-card-builder: assembled", {
    questionId: input.questionId,
    conceptId,
    durationMs: Date.now() - startedAt,
    haveCritic: !!critic,
    havePedagogue: !!pedagogue,
    haveCurator: !!curator,
    haveDiagnostician: !!diagnostician,
    haveCoach: !!coach,
    isCorrect: input.isCorrect,
    verifierVerdict,
  });

  return card;
}

// ─── Section pickers ──────────────────────────────────────────────

function pickHeader(args: {
  isCorrect: boolean;
  coachEncouragement: string | null;
}): string {
  if (args.coachEncouragement) {
    return args.coachEncouragement;
  }
  return args.isCorrect
    ? "Right on."
    : "Not quite — and we know why.";
}

function pickWhyOrWhatHappened(args: {
  isCorrect: boolean;
  criticSummary: string | null;
  diagRationale: string | null;
  topMisconceptionLabel: string | null;
}): AnalysisSection {
  if (args.isCorrect) {
    if (args.criticSummary) {
      return {
        textMarkdown: args.criticSummary,
        generatedBy: "critic",
      };
    }
    return {
      textMarkdown:
        "You arrived at the right answer. The reasoning here is sound — the moves you used line up with what this concept asks for.",
      generatedBy: "fallback",
    };
  }
  // Wrong answer: prefer Diagnostician's specific misconception, fall
  // back to a calm "what happened" line.
  if (args.diagRationale) {
    return {
      textMarkdown: args.diagRationale,
      generatedBy: "diagnostician",
    };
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
  // Phase 10e — three chips when the data exists: prereq (from
  // Diagnostician's prereqGap), downstream (the focus concept itself
  // — a placeholder until the concept graph delivers a true
  // downstream pick in P11+), and exam (next graded exam covering
  // this concept, resolved by `findNextExamForConcept`).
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

// ─── Adapters ─────────────────────────────────────────────────────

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

function isImageAnswer(
  a: AnalysisBuilderInput["studentAnswer"] | AnalysisBuilderInput["correctAnswer"],
): boolean {
  return a.kind === "text" && typeof a.value === "string" && a.value.startsWith("data:image/");
}

function buildTrickContext(input: AnalysisBuilderInput): string {
  // Compact context for the trick generator — the question + the
  // student's wrong answer + the correct answer. Keeps Pedagogue
  // grounded so the mnemonic targets the *specific* mistake.
  // Sketch submissions arrive as base64 data URLs; if we slice their
  // first 200 chars into the prompt verbatim, Pedagogue treats the
  // base64 prefix as the student's wrong answer and improvises
  // nonsense "trick" questions about it. Replace with a placeholder.
  const studentAns =
    input.studentAnswer.kind === "index"
      ? `option ${input.studentAnswer.value}`
      : isImageAnswer(input.studentAnswer)
        ? "[student submitted a sketch — text not available]"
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

function deriveConceptNameFromQuestion(text: string): string | null {
  // Heuristic for conceptless questions: pick the first capitalized
  // noun-phrase-shaped substring up to 60 chars. Better than "this
  // concept" when the concept tag is missing.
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
