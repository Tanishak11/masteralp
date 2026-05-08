/**
 * Phase 18 — Proof "sandbox" stub.
 *
 * V1 doesn't ship Lean 4 / formal verification (deferred per plan).
 * Instead, PROOF questions are graded as long-form rubric responses
 * with a LaTeX render check: parse the student's LaTeX server-side via
 * KaTeX and report any render errors. Substantive correctness is
 * judged by the open-response-grader agent (with the Verifier as a
 * second look) just like OPEN_RESPONSE_RUBRIC questions.
 */

import katex from "katex";
import type { ProofCheckResult } from "@/lib/types/sandbox";

export function checkProofRender(latexBlocks: string[]): ProofCheckResult {
  const errors: string[] = [];
  for (const block of latexBlocks) {
    try {
      katex.renderToString(block, { throwOnError: true, displayMode: true });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  return {
    rendersCleanly: errors.length === 0,
    latexErrors: errors,
  };
}

/**
 * Pull every `$$...$$` and `\\(...\\)` block out of a markdown source.
 * Used by `proof-grading.ts` to pre-validate render before invoking
 * the LLM grader.
 */
export function extractLatexBlocks(markdown: string): string[] {
  const blocks: string[] = [];
  const dollarRegex = /\$\$([\s\S]+?)\$\$/g;
  const parenRegex = /\\\(([\s\S]+?)\\\)/g;
  let match: RegExpExecArray | null;
  while ((match = dollarRegex.exec(markdown)) !== null) {
    blocks.push(match[1].trim());
  }
  while ((match = parenRegex.exec(markdown)) !== null) {
    blocks.push(match[1].trim());
  }
  return blocks;
}
