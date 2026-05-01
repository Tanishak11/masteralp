/**
 * Phase 18 — public type contracts for the sandbox abstraction +
 * extended question types.
 *
 * `SandboxConfig` is the discriminated union persisted on
 * `Question.sandboxConfig` (Json column). The runtime branches on `kind`
 * to decide which grading service handles the response.
 *
 * Keep this module client-safe: no `prisma`, `node:`, or server-only
 * imports. Both server services and the browser session-player import
 * these.
 */

import { z } from "zod/v4";

// ─── Languages ───────────────────────────────────────────────────────────

/**
 * Languages currently seeded in the registry. Adding a new language is
 * one new file under src/lib/sandbox/<lang>.ts plus one line in
 * src/lib/sandbox/registry.ts — this string union should grow alongside.
 */
export const SUPPORTED_LANGUAGES = ["python", "javascript"] as const;
export type SandboxLanguage = (typeof SUPPORTED_LANGUAGES)[number];

// ─── Test cases for CODE questions ───────────────────────────────────────

/**
 * One test case for a CODE question. The student's submitted source is
 * imported as a module; `entrypoint` names the function to call (or null
 * for stdin-based scripts). Either `expectedStdout` (for stdin scripts)
 * or `expectedReturn` (for function-call tests) must be set.
 */
export const TestCaseSchema = z.object({
  name: z.string().min(1).max(120),
  /// Pre-supplied stdin for entry-script tests.
  stdin: z.string().nullable(),
  /// Required for function-call tests, null for entry-script tests.
  entrypoint: z.string().nullable(),
  /// JSON-serializable args passed to `entrypoint`.
  args: z.array(z.unknown()).nullable(),
  /// For stdin scripts: expected stdout match (after trimming trailing
  /// whitespace). Null when `expectedReturn` is used instead.
  expectedStdout: z.string().nullable(),
  /// For function-call tests: deep-equal compared to the function's
  /// return value. Null when `expectedStdout` is used instead.
  expectedReturn: z.unknown().nullable(),
  /// Defaults to question-level timeLimitMs when null.
  timeoutMs: z.number().int().positive().nullable(),
});
export type TestCase = z.infer<typeof TestCaseSchema>;

// ─── Sandbox config (persisted on Question.sandboxConfig) ────────────────

const codeConfigSchema = z.object({
  kind: z.literal("code"),
  language: z.enum(SUPPORTED_LANGUAGES),
  testCases: z.array(TestCaseSchema).min(1).max(20),
  /// Total budget across all test cases.
  timeLimitMs: z.number().int().positive().max(60_000).default(15_000),
  memoryLimitMb: z.number().int().positive().max(2048).default(512),
  /// Optional pre-filled editor content (function signature, imports).
  starterCode: z.string().max(8_000).nullable(),
});

const mathConfigSchema = z.object({
  kind: z.literal("math"),
  /// SymPy-parsable expression that the student's input must equal
  /// after symbolic simplification, e.g. "2*x + 3" or "sin(x)**2 + cos(x)**2".
  expectedExpression: z.string().min(1).max(2_000),
  /// Free symbols the student is allowed to use.
  variables: z.array(z.string().min(1).max(20)).max(8).default([]),
  timeLimitMs: z.number().int().positive().max(15_000).default(5_000),
});

const proofConfigSchema = z.object({
  kind: z.literal("proof"),
  /// LaTeX-formatted theorem statement the student is asked to prove.
  expectedTheorem: z.string().min(1).max(2_000),
  /// Reserved for future Lean integration; ignored for V1.
  allowedTactics: z.array(z.string()).nullable().default(null),
});

const openResponseConfigSchema = z.object({
  kind: z.literal("open_response"),
  criteria: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        description: z.string().min(1).max(560),
        maxScore: z.number().positive().max(10),
      }),
    )
    .min(1)
    .max(8),
});

export const SandboxConfigSchema = z.discriminatedUnion("kind", [
  codeConfigSchema,
  mathConfigSchema,
  proofConfigSchema,
  openResponseConfigSchema,
]);
export type SandboxConfig = z.infer<typeof SandboxConfigSchema>;
export type CodeSandboxConfig = z.infer<typeof codeConfigSchema>;
export type MathSandboxConfig = z.infer<typeof mathConfigSchema>;
export type ProofSandboxConfig = z.infer<typeof proofConfigSchema>;
export type OpenResponseSandboxConfig = z.infer<typeof openResponseConfigSchema>;

// ─── Sandbox run results (returned by src/lib/sandbox/*.ts) ──────────────

export type SandboxRunStatus = "success" | "failure" | "timeout" | "error";

export interface TestResult {
  name: string;
  passed: boolean;
  /// JSON-stringified for transport; consumers re-parse if they need it.
  expected: string | null;
  actual: string | null;
  runtimeMs: number | null;
  errorMessage: string | null;
}

export interface SandboxRunResult {
  status: SandboxRunStatus;
  language: SandboxLanguage;
  testResults: TestResult[];
  stdout: string;
  stderr: string;
  runtimeMs: number;
  /// Estimated cost in USD for this run (E2B pricing).
  costUsd: number;
}

export interface MathCheckResult {
  status: SandboxRunStatus;
  /// True when SymPy `simplify(student - expected) == 0`.
  equal: boolean;
  /// Pretty-printed normalized form of the difference, e.g. "0" or
  /// "x - 2". Useful for UI hint.
  simplifiedDiff: string | null;
  /// LaTeX render of the student input (server-validated).
  latex: string | null;
  errorMessage: string | null;
  runtimeMs: number;
  costUsd: number;
}

export interface ProofCheckResult {
  rendersCleanly: boolean;
  latexErrors: string[];
}

// ─── Rubric breakdown surfaced to the client ─────────────────────────────

export interface RubricCriterionScore {
  criterion: string;
  score: number;
  maxScore: number;
  justification: string;
}

export interface RubricBreakdown {
  approachScore: number; // 0..1
  correctnessScore: number; // 0..1
  rubricScores: RubricCriterionScore[];
  feedback: string;
  /// Verifier flagged this grade — UI can surface a soft "human review"
  /// chip without exposing internals.
  humanReviewRequired: boolean;
}

// ─── Answer payloads (request body for the answer route) ─────────────────

/**
 * Phase 18 extended-answer payload. Discriminated union by question
 * shape. Legacy `selectedIndex` / `text` answers continue to work
 * unchanged on the same route — `extendedAnswer` is opt-in for the new
 * extendedType questions.
 */
export const ExtendedAnswerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("code"),
    language: z.enum(SUPPORTED_LANGUAGES),
    source: z.string().min(1).max(40_000),
  }),
  z.object({
    kind: z.literal("math"),
    latex: z.string().min(1).max(8_000),
  }),
  z.object({
    kind: z.literal("proof"),
    markdown: z.string().min(1).max(40_000),
  }),
  z.object({
    kind: z.literal("open"),
    text: z.string().min(1).max(40_000),
  }),
]);
export type ExtendedAnswer = z.infer<typeof ExtendedAnswerSchema>;

// ─── Pre-submit "Run tests" payload ──────────────────────────────────────

export const SandboxRunRequestSchema = z.object({
  questionId: z.string().min(1),
  language: z.enum(SUPPORTED_LANGUAGES),
  source: z.string().min(1).max(40_000),
});
export type SandboxRunRequest = z.infer<typeof SandboxRunRequestSchema>;
