import { z } from "zod/v4";
import { defineTool } from "./registry";
import { checkSymbolicEquality } from "@/lib/sandbox";

/**
 * Phase 18 — `eval_math_expression` tool.
 *
 * SymPy-backed symbolic-equality check. The Examiner uses this to
 * verify that its proposed `expectedExpression` is well-formed before
 * emitting a MATH_DERIVATION question.
 */
export const evalMathExpressionTool = defineTool(
  "eval_math_expression",
  "Check symbolic equality of two math expressions via SymPy. Returns whether `simplify(student - expected) == 0`. Use this to verify your own MATH_DERIVATION expectedExpression is parseable + the student's reference answer matches it.",
  z.object({
    studentInput: z.string().min(1).max(4000),
    expectedExpression: z.string().min(1).max(4000),
    variables: z.array(z.string()).max(8).default([]),
    isLatex: z.boolean().default(false),
    timeLimitMs: z.number().int().positive().max(15_000).default(5_000),
  }),
  async (args) => {
    const result = await checkSymbolicEquality({
      studentInput: args.studentInput,
      expectedExpression: args.expectedExpression,
      variables: args.variables,
      isLatex: args.isLatex,
      timeLimitMs: args.timeLimitMs,
    });
    return {
      status: result.status,
      equal: result.equal,
      simplifiedDiff: result.simplifiedDiff,
      errorMessage: result.errorMessage,
      runtimeMs: result.runtimeMs,
    };
  },
);
