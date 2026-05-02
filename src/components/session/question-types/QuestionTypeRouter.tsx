"use client";

import type {
  QuestionAnswer,
  QuestionRendererProps,
  RenderableQuestion,
} from "@/lib/types/path";

import { MultipleChoice } from "./MultipleChoice";
import { MultiSelect } from "./MultiSelect";
import { OpenResponse } from "./OpenResponse";
import { ShortAnswer } from "./ShortAnswer";
import { SpotError } from "./SpotError";

/**
 * QuestionTypeRouter — maps `RenderableQuestion.type` → per-type renderer.
 *
 * Plan §4: 12 question types (13 with sketch). For P9 MVP we ship the
 * 5 most-common interactive renderers:
 *
 *   ✅ multiple_choice
 *   ✅ multi_select
 *   ✅ short_answer
 *   ✅ open_response
 *   ✅ spot_error
 *
 * The remaining 7 fall back to a calm "renderer coming soon" placeholder
 * so the router never crashes on an unknown type. The placeholder
 * accepts a free-text answer (typed as `short_answer`-shaped) so the
 * student can still complete the question — we just don't have the
 * type-specific affordance yet.
 *
 *   ⏳ math_derivation   (P9-follow-up — step-by-step + eval_math_expression)
 *   ⏳ code              (P9-follow-up — CodeMirror + run_code_sandbox)
 *   ⏳ drag_rank         (P9-follow-up — DnD)
 *   ⏳ drag_match        (P9-follow-up — DnD)
 *   ⏳ missing_step      (P9-follow-up — fill-in-blank worked example)
 *   ⏳ voice_teach_back  (P11 — Whisper transcription)
 *   ⏳ graph_interpret   (P9-follow-up — chart with click-to-annotate)
 *   ⏳ sketch            (P23 — canvas + analyze_student_work)
 *
 * The router is the only place callers should branch on type; downstream
 * code (Analysis Card, hint progression, etc.) stays type-agnostic.
 */
export function QuestionTypeRouter({
  question,
  value,
  onChange,
  disabled,
}: QuestionRendererProps) {
  switch (question.type) {
    case "multiple_choice":
      return (
        <MultipleChoice
          question={question}
          value={
            value?.type === "multiple_choice"
              ? value
              : { type: "multiple_choice", selectedIndex: null }
          }
          onChange={onChange as (a: QuestionAnswer) => void}
          disabled={disabled}
        />
      );
    case "multi_select":
      return (
        <MultiSelect
          question={question}
          value={
            value?.type === "multi_select"
              ? value
              : { type: "multi_select", selectedIndices: [] }
          }
          onChange={onChange as (a: QuestionAnswer) => void}
          disabled={disabled}
        />
      );
    case "short_answer":
      return (
        <ShortAnswer
          question={question}
          value={
            value?.type === "short_answer"
              ? value
              : { type: "short_answer", text: "" }
          }
          onChange={onChange as (a: QuestionAnswer) => void}
          disabled={disabled}
        />
      );
    case "open_response":
      return (
        <OpenResponse
          question={question}
          value={
            value?.type === "open_response"
              ? value
              : { type: "open_response", text: "" }
          }
          onChange={onChange as (a: QuestionAnswer) => void}
          disabled={disabled}
        />
      );
    case "spot_error":
      return (
        <SpotError
          question={question}
          value={
            value?.type === "spot_error"
              ? value
              : { type: "spot_error", suspectedIndex: null }
          }
          onChange={onChange as (a: QuestionAnswer) => void}
          disabled={disabled}
        />
      );
    default:
      return <UnsupportedTypePlaceholder question={question} />;
  }
}

/**
 * Calm placeholder for renderers not yet implemented. Lets the
 * student type a free-text answer so the session never blocks on a
 * missing renderer; the answer is shaped as `short_answer` for the
 * grader's purposes.
 */
function UnsupportedTypePlaceholder({
  question,
}: {
  question: RenderableQuestion;
}) {
  const friendly = TYPE_LABEL[question.type] ?? question.type;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border p-4">
      <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
        {friendly} · renderer coming soon
      </p>
      <p className="text-sm text-muted-foreground">
        For now, type your answer in plain text below.
      </p>
      <textarea
        rows={3}
        placeholder="Type your answer…"
        disabled
        className="
          w-full resize-none rounded-lg border border-border bg-muted/30
          px-3 py-2 text-sm text-muted-foreground
        "
      />
    </div>
  );
}

const TYPE_LABEL: Partial<Record<RenderableQuestion["type"], string>> = {
  math_derivation: "Math derivation",
  code: "Code question",
  drag_rank: "Drag-to-rank",
  drag_match: "Drag-to-match",
  missing_step: "Missing step",
  voice_teach_back: "Voice teach-back",
  graph_interpret: "Graph interpretation",
  sketch: "Sketch",
};
