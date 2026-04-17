import { logger } from "@/lib/logger";
import { getCheapAIProvider, type AIProvider } from "@/lib/ai/provider";
import type { AssessableUnit } from "@/lib/services/assessable-units";
import type { QuestionPlan } from "@/lib/services/assessment-planner";
import type {
  GeneratedAssessmentQuestion,
} from "@/lib/services/assessment-generation";
import {
  validateQuestion,
  type ValidatableQuestion,
} from "@/lib/services/assessment-quality";
import {
  generateQuestionForSlot,
  type GenerationContext,
  type SlotGenerationResult,
} from "@/lib/services/question-generator";
import {
  buildCriticSystemPrompt,
  buildCriticUserPrompt,
} from "@/lib/services/prompts/critic-prompts";

// ───────────────────────────────────────────────────────────────────────────
//  question-critic.ts
//
//  Two-layer critic for every generated question:
//
//  1. Programmatic layer — synchronous, no LLM. Extends validateQuestion
//     (existing post-hoc validator) with plan-conformance checks, distractor
//     quality heuristics, and Bloom's-anchored prompt checks.
//
//  2. LLM layer — gpt-4.1-mini (via getCheapAIProvider). Scores the
//     question on 6 dimensions and issues a verdict pass/revise/reject with
//     actionable revisionNotes.
//
//  The regeneration loop in critiqueAndRegenerate drives the generator to
//  re-try with the critic's revisionNotes up to 2 extra times before
//  dropping the slot.
// ───────────────────────────────────────────────────────────────────────────

// ── Types ──

export type CriticVerdict = "pass" | "revise" | "reject";

export interface CriticFinding {
  layer: "programmatic" | "llm";
  code: string;
  severity: "info" | "warn" | "fail";
  message: string;
}

export interface CriticDimensions {
  relevance: number;
  clarity: number;
  distractor_quality: number;
  difficulty_alignment: number;
  answer_correctness: number;
  concept_specificity: number;
}

export interface CriticJudgment {
  verdict: CriticVerdict;
  score: number;
  findings: CriticFinding[];
  dimensions?: CriticDimensions;
  revisionNotes?: string;
}

// ── Programmatic layer ─────────────────────────────────────────────────────

const DECISION_VERBS = [
  "why", "justify", "compare", "evaluate", "best", "prefer", "suppose",
  "given", "scenario", "which", "how does",
];

export function criticProgrammatic(
  q: GeneratedAssessmentQuestion,
  slot: QuestionPlan,
  unit: AssessableUnit
): CriticJudgment {
  const findings: CriticFinding[] = [];

  // 1. Re-run the post-hoc validator with plan expectations for type +
  //    difficulty. This also enforces per-type schema correctness.
  const validatable: ValidatableQuestion = {
    type: q.type,
    prompt: q.prompt,
    explanation: q.explanation,
    options: q.options ?? null,
    answerKey: q.answerKey,
    concept: q.concept,
    topic: q.topic,
    difficulty: q.difficulty,
  };
  const base = validateQuestion(validatable, {
    plan: { expectedType: slot.type, expectedDifficulty: slot.difficulty },
  });
  for (const issue of base.issues) {
    findings.push({
      layer: "programmatic",
      code: issue.code,
      severity: "fail",
      message: issue.message,
    });
  }

  // 2. Unit citation: at least one sourceChunk must be in the unit's list.
  const unitChunkSet = new Set(unit.sourceChunkIds);
  const citedChunks = q.sourceChunks ?? [];
  if (
    unit.sourceChunkIds.length > 0 &&
    !citedChunks.some((id) => unitChunkSet.has(id))
  ) {
    findings.push({
      layer: "programmatic",
      code: "unit_citation_missing",
      severity: "fail",
      message: `question cited no chunks from unit.sourceChunkIds (cited: ${citedChunks.join(",") || "none"})`,
    });
  }

  // 3. Stem names the concept / unit title (TF is exempt because TF stems
  //    are often declarative and don't need to restate the concept name).
  if (slot.type !== "TRUE_FALSE") {
    const promptLc = q.prompt.toLowerCase();
    const titleLc = unit.title.toLowerCase();
    const conceptLc = (unit.concept ?? "").toLowerCase();
    const anchorHit =
      (titleLc.length > 2 && promptLc.includes(titleLc)) ||
      (conceptLc.length > 2 && promptLc.includes(conceptLc));
    if (!anchorHit) {
      findings.push({
        layer: "programmatic",
        code: "stem_does_not_name_concept",
        severity: "fail",
        message: `prompt does not reference unit.title ("${unit.title}") or unit.concept`,
      });
    }
  }

  // 4. Distractor length balance + near-duplicate + banned markers for MC/MS.
  if ((slot.type === "MULTIPLE_CHOICE" || slot.type === "MULTIPLE_SELECT") && Array.isArray(q.options)) {
    const opts = q.options.map((o) => (o ?? "").trim());
    const lens = opts.map((o) => o.length);
    if (lens.length >= 2) {
      const min = Math.min(...lens);
      const max = Math.max(...lens);
      if (max > 0 && min / max < 0.7) {
        findings.push({
          layer: "programmatic",
          code: "distractor_length_variance",
          severity: "fail",
          message: `option length imbalance: min=${min}, max=${max} (ratio ${(min / max).toFixed(2)} < 0.7)`,
        });
      }
    }

    for (let i = 0; i < opts.length; i++) {
      for (let j = i + 1; j < opts.length; j++) {
        const sim = similarity(opts[i], opts[j]);
        if (sim >= 0.92) {
          findings.push({
            layer: "programmatic",
            code: "distractor_near_duplicate",
            severity: "fail",
            message: `options ${i} and ${j} are near-duplicates (similarity ${sim.toFixed(2)})`,
          });
          break;
        }
      }
    }

    const banned = /^(all|none)\s+of\s+the\s+above/i;
    if (opts.some((o) => banned.test(o))) {
      findings.push({
        layer: "programmatic",
        code: "banned_answer_marker",
        severity: "fail",
        message: 'option uses "All of the above" / "None of the above"',
      });
    }

    // Warn-level: correct answer is the longest option (batch-level bias
    // is repaired by question-hygiene; this warns on the single-question
    // signal so the critic can note it).
    if (slot.type === "MULTIPLE_CHOICE") {
      const ak = (q.answerKey && typeof q.answerKey === "object"
        ? (q.answerKey as Record<string, unknown>)
        : {}) as Record<string, unknown>;
      const ci = typeof ak.correctIndex === "number" ? ak.correctIndex : -1;
      if (ci >= 0 && ci < opts.length) {
        const correctLen = opts[ci].length;
        const otherMax = Math.max(
          0,
          ...opts.filter((_, i) => i !== ci).map((o) => o.length)
        );
        if (correctLen > otherMax && correctLen - otherMax > 4) {
          findings.push({
            layer: "programmatic",
            code: "correct_answer_is_longest",
            severity: "warn",
            message: "correct answer is noticeably longer than all distractors",
          });
        }
      }
    }
  }

  // 5. TRUE_FALSE tautology guard + pin compliance.
  if (slot.type === "TRUE_FALSE") {
    const p = q.prompt.trim();
    const ak = (q.answerKey && typeof q.answerKey === "object"
      ? (q.answerKey as Record<string, unknown>)
      : {}) as Record<string, unknown>;
    const correct = typeof ak.correct === "boolean" ? ak.correct : undefined;

    if (typeof slot.pinCorrectBool === "boolean" && correct !== undefined && correct !== slot.pinCorrectBool) {
      findings.push({
        layer: "programmatic",
        code: "tf_pin_violation",
        severity: "fail",
        message: `slot pinned correct=${slot.pinCorrectBool} but question has correct=${correct}`,
      });
    }
    // Tautology check: false statement that is a literal negation of unit
    // title ("X is not X") or trivially short.
    if (correct === false && p.length < 30) {
      findings.push({
        layer: "programmatic",
        code: "tf_tautology_risk",
        severity: "warn",
        message: "TRUE_FALSE false statement is very short — risk of tautology",
      });
    }
  }

  // 6. Rigor floor: rigorBoost ≥ 2 requires the prompt to describe a
  //    scenario or constraint. Heuristic: scenario-heavy prompts tend to
  //    be longer, and include cue words like "given", "suppose", etc.
  if (slot.rigorBoost >= 2) {
    const p = q.prompt.toLowerCase();
    const short = q.prompt.length < 120;
    const hasScenarioCue =
      /\b(given|suppose|consider|imagine|a student|scenario|case)\b/.test(p) ||
      /\b(you|they)\b/.test(p);
    if (short && !hasScenarioCue) {
      findings.push({
        layer: "programmatic",
        code: "rigor_floor_violation",
        severity: "warn",
        message: `rigorBoost=${slot.rigorBoost} requires a named scenario — prompt is short and has no scenario cue`,
      });
    }
  }

  // 7. Bloom verb check: EVALUATE/CREATE slots should include decision verbs.
  if (slot.cognitiveLevel === "EVALUATE" || slot.cognitiveLevel === "CREATE") {
    const p = q.prompt.toLowerCase();
    const hasVerb = DECISION_VERBS.some((v) => p.includes(v));
    if (!hasVerb) {
      findings.push({
        layer: "programmatic",
        code: "bloom_vs_prompt_mismatch",
        severity: "warn",
        message: `${slot.cognitiveLevel} slot but prompt lacks any evaluative/comparative verb`,
      });
    }
  }

  // 8. Points mismatch (warn, the generator may round differently).
  if (q.points !== slot.points) {
    findings.push({
      layer: "programmatic",
      code: "points_mismatch",
      severity: "warn",
      message: `expected ${slot.points} points but got ${q.points}`,
    });
  }

  // Aggregate.
  const anyFail = findings.some((f) => f.severity === "fail");
  const warnCount = findings.filter((f) => f.severity === "warn").length;
  const verdict: CriticVerdict = anyFail ? "revise" : "pass";
  const score = anyFail ? 0 : Math.max(0, 1 - warnCount * 0.1);
  return { verdict, score, findings };
}

// ── LLM layer ─────────────────────────────────────────────────────────────

export async function criticLLM(
  q: GeneratedAssessmentQuestion,
  slot: QuestionPlan,
  unit: AssessableUnit,
  options?: { provider?: AIProvider; signal?: AbortSignal }
): Promise<CriticJudgment> {
  const provider = options?.provider ?? getCheapAIProvider().provider;

  let raw: string | null = null;
  try {
    raw = await provider.generateText({
      messages: [
        { role: "system", content: buildCriticSystemPrompt() },
        { role: "user", content: buildCriticUserPrompt({ question: q, slot, unit }) },
      ],
      maxTokens: 700,
      temperature: 0,
      json: true,
    });
  } catch (err) {
    logger.warn("question-critic: LLM call threw", {
      slotId: slot.slotId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { verdict: "pass", score: 0.5, findings: [
      { layer: "llm", code: "critic_unavailable", severity: "info", message: "LLM critic unavailable — pass-through" },
    ] };
  }

  if (!raw) {
    return {
      verdict: "pass",
      score: 0.5,
      findings: [
        {
          layer: "llm",
          code: "critic_no_response",
          severity: "info",
          message: "LLM critic returned null — pass-through",
        },
      ],
    };
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {
      verdict: "pass",
      score: 0.5,
      findings: [
        {
          layer: "llm",
          code: "critic_parse_failed",
          severity: "info",
          message: "LLM critic returned unparseable JSON — pass-through",
        },
      ],
    };
  }

  const dimensions = parseDimensions(parsed.dimensions);
  const verdictRaw = typeof parsed.verdict === "string" ? parsed.verdict : "pass";
  const verdict = (["pass", "revise", "reject"].includes(verdictRaw)
    ? verdictRaw
    : "pass") as CriticVerdict;
  const revisionNotes =
    typeof parsed.revisionNotes === "string" ? parsed.revisionNotes : "";
  const findings: CriticFinding[] = Array.isArray(parsed.findings)
    ? (parsed.findings as unknown[])
        .map((f): CriticFinding | null => {
          if (!f || typeof f !== "object") return null;
          const rec = f as Record<string, unknown>;
          const code = typeof rec.code === "string" ? rec.code : "unknown";
          const severityRaw = typeof rec.severity === "string" ? rec.severity : "warn";
          const severity = (["info", "warn", "fail"].includes(severityRaw)
            ? severityRaw
            : "warn") as CriticFinding["severity"];
          const message = typeof rec.message === "string" ? rec.message : "";
          return { layer: "llm", code, severity, message };
        })
        .filter((x): x is CriticFinding => x !== null)
    : [];

  const dimValues = dimensions ? Object.values(dimensions) : [];
  const avg =
    dimValues.length > 0
      ? dimValues.reduce((a, b) => a + b, 0) / dimValues.length
      : 0.5;

  return {
    verdict,
    score: avg,
    findings,
    dimensions,
    revisionNotes,
  };
}

function parseDimensions(raw: unknown): CriticDimensions | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const coerce = (v: unknown) => {
    if (typeof v !== "number" || !Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
  };
  return {
    relevance: coerce(r.relevance),
    clarity: coerce(r.clarity),
    distractor_quality: coerce(r.distractor_quality),
    difficulty_alignment: coerce(r.difficulty_alignment),
    answer_correctness: coerce(r.answer_correctness),
    concept_specificity: coerce(r.concept_specificity),
  };
}

// ── Merge ──

const VERDICT_RANK: Record<CriticVerdict, number> = {
  pass: 2,
  revise: 1,
  reject: 0,
};

export function mergeJudgments(
  prog: CriticJudgment,
  llm: CriticJudgment
): CriticJudgment {
  const verdict =
    VERDICT_RANK[prog.verdict] < VERDICT_RANK[llm.verdict]
      ? prog.verdict
      : llm.verdict;
  const findings = [...prog.findings, ...llm.findings];
  const score = Math.min(prog.score, llm.score);
  const notes = [
    buildProgrammaticNotes(prog),
    (llm.revisionNotes ?? "").trim(),
  ]
    .filter(Boolean)
    .join("\n");
  return {
    verdict,
    score,
    findings,
    dimensions: llm.dimensions,
    revisionNotes: notes,
  };
}

function buildProgrammaticNotes(prog: CriticJudgment): string {
  const fails = prog.findings.filter((f) => f.severity === "fail");
  if (fails.length === 0) return "";
  return fails.map((f) => `- [${f.code}] ${f.message}`).join("\n");
}

// ── Regeneration loop ──────────────────────────────────────────────────────

export interface CritiqueAndRegenerateResult {
  slot: QuestionPlan;
  question: GeneratedAssessmentQuestion | null;
  finalJudgment: CriticJudgment;
  history: { attempt: number; judgment: CriticJudgment }[];
  attempts: number;
  durationMs: number;
}

export async function critiqueAndRegenerate(
  initialResult: SlotGenerationResult,
  ctx: GenerationContext,
  options?: {
    maxRetries?: number;
    criticProvider?: AIProvider;
    generatorProvider?: AIProvider;
    signal?: AbortSignal;
    skipLLMCritic?: boolean;
  }
): Promise<CritiqueAndRegenerateResult> {
  const start = Date.now();
  const maxRetries = options?.maxRetries ?? 2;
  const slot = initialResult.slot;
  let question = initialResult.question;
  const history: { attempt: number; judgment: CriticJudgment }[] = [];
  let attempts = initialResult.attempts;

  if (!question) {
    const judgment: CriticJudgment = {
      verdict: "reject",
      score: 0,
      findings: [
        {
          layer: "programmatic",
          code: "generator_returned_null",
          severity: "fail",
          message: initialResult.lastError ?? "generator returned no question",
        },
      ],
    };
    return {
      slot,
      question: null,
      finalJudgment: judgment,
      history: [{ attempt: 0, judgment }],
      attempts,
      durationMs: Date.now() - start,
    };
  }

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (!question) break;
    const prog = criticProgrammatic(question, slot, slot.unit);
    const llm = options?.skipLLMCritic
      ? { verdict: "pass" as CriticVerdict, score: 1, findings: [] }
      : await criticLLM(question, slot, slot.unit, { provider: options?.criticProvider, signal: options?.signal });
    const merged = mergeJudgments(prog, llm);
    history.push({ attempt, judgment: merged });

    if (merged.verdict === "pass") {
      return {
        slot,
        question,
        finalJudgment: merged,
        history,
        attempts,
        durationMs: Date.now() - start,
      };
    }

    if (merged.verdict === "reject" || attempt >= maxRetries) {
      // Give up — we drop this slot.
      return {
        slot,
        question: null,
        finalJudgment: merged,
        history,
        attempts,
        durationMs: Date.now() - start,
      };
    }

    // Retry: re-generate with the merged revisionNotes.
    const retry = await generateQuestionForSlot(slot, ctx, {
      provider: options?.generatorProvider,
      revisionNotes: merged.revisionNotes,
      signal: options?.signal,
    });
    attempts += retry.attempts;
    question = retry.question;
    if (!question) {
      // Final regen attempt failed outright. Keep the last judgment and bail.
      const judgment: CriticJudgment = {
        verdict: "reject",
        score: 0,
        findings: [
          ...merged.findings,
          {
            layer: "programmatic",
            code: "regeneration_failed",
            severity: "fail",
            message: retry.lastError ?? "regenerate returned no question",
          },
        ],
        revisionNotes: merged.revisionNotes,
      };
      history.push({ attempt: attempt + 1, judgment });
      return {
        slot,
        question: null,
        finalJudgment: judgment,
        history,
        attempts,
        durationMs: Date.now() - start,
      };
    }
  }

  // Shouldn't reach here, but satisfy TS.
  return {
    slot,
    question,
    finalJudgment: history[history.length - 1]?.judgment ?? {
      verdict: "pass",
      score: 0,
      findings: [],
    },
    history,
    attempts,
    durationMs: Date.now() - start,
  };
}

// ── Similarity (normalized Jaccard on token sets) ─────────────────────────
//
// We previously considered Levenshtein, but at the lengths distractors
// occupy (tens of tokens) a character-level distance runs O(n^2) per
// pair and double-counts trivial differences in whitespace/punctuation.
// Jaccard on lowercase token sets is cheaper and captures the "is the
// same idea said twice" signal we want.

export function similarity(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (ta.size === 0 && tb.size === 0) return 1;
  const intersection = new Set([...ta].filter((x) => tb.has(x)));
  const union = new Set([...ta, ...tb]);
  return intersection.size / union.size;
}

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}
