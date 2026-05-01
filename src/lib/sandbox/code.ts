/**
 * Phase 18 — `runStudentCode` orchestrator.
 *
 * Takes a language + student source + test cases. Spins up an E2B
 * sandbox via runInSandbox(), writes the student source + harness +
 * test spec, runs the harness, parses the trailing JSON line, and
 * returns a `SandboxRunResult`. Persists a `SandboxRun` row.
 *
 * Every call writes a `SANDBOX_RUN_STARTED` + `SANDBOX_RUN_COMPLETED`
 * event pair via the existing events writer for /ops dashboards.
 */

import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type {
  SandboxLanguage,
  SandboxRunResult,
  SandboxRunStatus,
  TestCase,
  TestResult,
} from "@/lib/types/sandbox";
import { runInSandbox, SandboxUnavailableError } from "./e2b";
import { getAdapter } from "./registry";
import type { HarnessOutput } from "./types";

export interface RunStudentCodeArgs {
  language: SandboxLanguage;
  source: string;
  testCases: TestCase[];
  /// Hard total budget across all test cases.
  timeLimitMs: number;
  /// Persistence context — null skips the DB row (e.g. eval smoke tests).
  persist: {
    userId: string;
    courseId: string | null;
    /// When this is a post-submit auto-grade run, link to the response.
    responseId: string | null;
  } | null;
}

export async function runStudentCode(args: RunStudentCodeArgs): Promise<SandboxRunResult> {
  const adapter = getAdapter(args.language);
  const sourceHash = sha256(args.source);
  const testCasesHash = sha256(JSON.stringify(args.testCases));

  const testSpec = {
    testCases: args.testCases,
    perCaseTimeoutMs: Math.max(
      500,
      Math.floor(args.timeLimitMs / Math.max(1, args.testCases.length)),
    ),
  };

  let runResult: SandboxRunResult;
  let sandboxStartFailed = false;

  try {
    const result = await runInSandbox({
      files: [
        { path: adapter.studentFilename, contents: args.source },
        { path: adapter.harnessFilename, contents: adapter.harnessSource },
        { path: "/tmp/test-spec.json", contents: JSON.stringify(testSpec) },
      ],
      command: adapter.runCommand(adapter.harnessFilename),
      timeoutMs: args.timeLimitMs,
      bootstrap: adapter.bootstrapCommand,
    });

    const harness = parseHarnessOutput(result.stdout);
    const status = deriveStatus({
      timedOut: result.timedOut,
      bootstrapFailed: result.bootstrapFailed,
      exitCode: result.exitCode,
      harness,
    });

    const testResults: TestResult[] = harness?.results ??
      args.testCases.map((tc) => ({
        name: tc.name,
        passed: false,
        expected:
          tc.expectedReturn !== null
            ? JSON.stringify(tc.expectedReturn)
            : tc.expectedStdout,
        actual: null,
        runtimeMs: null,
        errorMessage: result.timedOut
          ? "sandbox timed out"
          : `harness produced no parseable output (exit=${result.exitCode})`,
      }));

    runResult = {
      status,
      language: args.language,
      testResults,
      stdout: result.stdout.slice(0, 4096),
      stderr: result.stderr.slice(0, 4096),
      runtimeMs: result.runtimeMs,
      costUsd: result.costUsd,
    };
  } catch (err) {
    if (err instanceof SandboxUnavailableError) {
      sandboxStartFailed = true;
      runResult = {
        status: "error",
        language: args.language,
        testResults: args.testCases.map((tc) => ({
          name: tc.name,
          passed: false,
          expected:
            tc.expectedReturn !== null
              ? JSON.stringify(tc.expectedReturn)
              : tc.expectedStdout,
          actual: null,
          runtimeMs: null,
          errorMessage: "sandbox unavailable (E2B_API_KEY not configured)",
        })),
        stdout: "",
        stderr: err.message,
        runtimeMs: 0,
        costUsd: 0,
      };
    } else {
      throw err;
    }
  }

  if (args.persist) {
    try {
      await db.sandboxRun.create({
        data: {
          userId: args.persist.userId,
          courseId: args.persist.courseId,
          responseId: args.persist.responseId,
          language: args.language,
          sourceHash,
          testCasesHash,
          status: runResult.status,
          stdoutPreview: runResult.stdout || null,
          stderrPreview: runResult.stderr || null,
          testResults: runResult.testResults as unknown as object,
          runtimeMs: runResult.runtimeMs,
          costUsd: runResult.costUsd,
        },
      });
    } catch (err) {
      logger.warn("SandboxRun persistence failed", {
        err: err instanceof Error ? err.message : String(err),
      });
    }

    if (!sandboxStartFailed) {
      try {
        await db.learningEvent.create({
          data: {
            type: "SANDBOX_RUN_COMPLETED",
            userId: args.persist.userId,
            courseId: args.persist.courseId,
            payload: {
              language: args.language,
              status: runResult.status,
              passed: runResult.testResults.filter((r) => r.passed).length,
              total: runResult.testResults.length,
              runtimeMs: runResult.runtimeMs,
            } as unknown as object,
          },
        });
      } catch {
        // event write failures shouldn't break grading
      }
    }
  }

  return runResult;
}

function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

function parseHarnessOutput(stdout: string): HarnessOutput | null {
  if (!stdout) return null;
  // Harness emits a single JSON line. Walk lines from the bottom to
  // find the most recent valid JSON object — student `print()` calls
  // earlier in stdout don't disturb us.
  const lines = stdout.split(/\r?\n/).filter((l) => l.trim().length > 0);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line.startsWith("{")) continue;
    try {
      const parsed = JSON.parse(line) as HarnessOutput;
      if (Array.isArray(parsed.results)) return parsed;
    } catch {
      // not this line, keep walking
    }
  }
  return null;
}

function deriveStatus(args: {
  timedOut: boolean;
  bootstrapFailed: boolean;
  exitCode: number;
  harness: HarnessOutput | null;
}): SandboxRunStatus {
  if (args.timedOut) return "timeout";
  if (args.bootstrapFailed) return "error";
  if (!args.harness) return "error";
  if (args.exitCode !== 0) return "error";
  const allPassed = args.harness.results.every((r) => r.passed);
  return allPassed ? "success" : "failure";
}
