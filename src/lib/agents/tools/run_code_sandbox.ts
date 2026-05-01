import { z } from "zod/v4";
import { defineTool } from "./registry";
import { runStudentCode } from "@/lib/sandbox";
import { TestCaseSchema, SUPPORTED_LANGUAGES } from "@/lib/types/sandbox";

/**
 * Phase 18 — `run_code_sandbox` tool.
 *
 * Lets council agents execute candidate code (e.g. the Examiner can
 * dry-run its proposed reference solution before emitting). The
 * agent-tool path does NOT persist a `SandboxRun` row (those are for
 * student-driven runs); we pass `persist: null` so this stays a
 * read-only sandbox.
 *
 * Returns a tight summary — exit status, per-test pass/fail, and
 * stdout/stderr previews. The full result lives in tool execution
 * tracing if anyone needs to dig deeper.
 */
export const runCodeSandboxTool = defineTool(
  "run_code_sandbox",
  "Execute candidate code in a sandbox against test cases. Use this to verify your own reference solution before emitting an Examiner question. Returns per-test pass/fail + brief stdout.",
  z.object({
    language: z.enum(SUPPORTED_LANGUAGES),
    source: z.string().min(1).max(40_000),
    testCases: z.array(TestCaseSchema).min(1).max(20),
    timeLimitMs: z.number().int().positive().max(60_000).default(15_000),
  }),
  async (args) => {
    const result = await runStudentCode({
      language: args.language,
      source: args.source,
      testCases: args.testCases,
      timeLimitMs: args.timeLimitMs,
      persist: null,
    });
    return {
      status: result.status,
      passed: result.testResults.filter((r) => r.passed).length,
      total: result.testResults.length,
      runtimeMs: result.runtimeMs,
      tests: result.testResults.map((r) => ({
        name: r.name,
        passed: r.passed,
        errorMessage: r.errorMessage,
      })),
      stdoutPreview: result.stdout.slice(0, 500),
      stderrPreview: result.stderr.slice(0, 500),
    };
  },
);
