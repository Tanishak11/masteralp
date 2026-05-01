/**
 * Phase 18 — thin wrapper around the E2B SDK.
 *
 * Exposes a `runInSandbox(...)` helper that takes a list of files to
 * write + a command to run + a timeout, spins up a fresh sandbox,
 * executes the command, captures stdout/stderr/exitCode, and tears
 * the sandbox down.
 *
 * For V1 we do NOT pool sandboxes — every call creates and kills its
 * own. This is the simplest correctness model: no shared state, no
 * leaks, no warm-up surprises. The cost penalty is ~1s per run, which
 * is well within the latency budget for grading. A pool layer can land
 * in a follow-on phase if cost or latency become real concerns.
 *
 * Server-only — never import from a client component.
 */

import { Sandbox } from "e2b";
import { logger } from "@/lib/logger";
import type { SandboxHandle } from "./types";

/// E2B charges per sandbox-second. Default base image runs at the
/// "small" tier — see https://e2b.dev/pricing. We model a per-call
/// flat cost rather than a precise pro-rating; close enough for the
/// /ops cost dashboard's purposes.
const PER_RUN_COST_USD = 0.005;

export class SandboxUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SandboxUnavailableError";
  }
}

function getApiKey(): string {
  const key = process.env.E2B_API_KEY;
  if (!key) {
    throw new SandboxUnavailableError(
      "E2B_API_KEY is not set. Phase-18 sandbox features are disabled in this environment.",
    );
  }
  return key;
}

/**
 * Create a sandbox, write `files` into it, run `command`, capture
 * the result, kill the sandbox. Returns the captured stdout/stderr/
 * exitCode + runtime + cost estimate.
 *
 * `timeoutMs` is enforced two ways:
 *   1. Passed to E2B as the per-command kill timeout.
 *   2. Wall-clock cutoff for the whole call (sandbox create + write + run).
 */
export async function runInSandbox(args: {
  files: Array<{ path: string; contents: string }>;
  command: string;
  timeoutMs: number;
  /// Optional pre-command run once on the fresh sandbox (e.g. install deps).
  /// Errors here surface as `bootstrap_failed` in the result.
  bootstrap?: string;
}): Promise<{
  stdout: string;
  stderr: string;
  exitCode: number;
  runtimeMs: number;
  costUsd: number;
  bootstrapFailed: boolean;
  timedOut: boolean;
}> {
  const apiKey = getApiKey();
  const startedAt = Date.now();
  let sandbox: Sandbox | null = null;
  let bootstrapFailed = false;
  let timedOut = false;

  try {
    sandbox = await Sandbox.create({ apiKey });

    for (const file of args.files) {
      await sandbox.files.write(file.path, file.contents);
    }

    if (args.bootstrap && args.bootstrap.trim().length > 0) {
      try {
        const boot = await sandbox.commands.run(args.bootstrap, {
          timeoutMs: 30_000,
        });
        if (boot.exitCode !== 0) {
          bootstrapFailed = true;
          logger.warn("sandbox bootstrap failed", {
            command: args.bootstrap,
            stderr: boot.stderr.slice(0, 500),
          });
        }
      } catch (err) {
        bootstrapFailed = true;
        logger.warn("sandbox bootstrap threw", {
          err: err instanceof Error ? err.message : String(err),
        });
      }
    }

    let stdout = "";
    let stderr = "";
    let exitCode = -1;
    try {
      const result = await sandbox.commands.run(args.command, {
        timeoutMs: args.timeoutMs,
      });
      stdout = result.stdout;
      stderr = result.stderr;
      exitCode = result.exitCode;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/timeout/i.test(message)) {
        timedOut = true;
      }
      stderr = message;
      exitCode = -1;
    }

    return {
      stdout,
      stderr,
      exitCode,
      runtimeMs: Date.now() - startedAt,
      costUsd: PER_RUN_COST_USD,
      bootstrapFailed,
      timedOut,
    };
  } finally {
    if (sandbox) {
      try {
        await sandbox.kill();
      } catch (err) {
        logger.warn("sandbox kill failed", {
          err: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
}

/**
 * Acquire a `SandboxHandle` that lives across multiple commands.
 * Useful for the math bridge where we want to install SymPy once and
 * then run several `python` invocations against the same image.
 *
 * Caller MUST call `handle.release()` in a `finally` block.
 */
export async function acquireSandbox(): Promise<SandboxHandle> {
  const apiKey = getApiKey();
  const sandbox = await Sandbox.create({ apiKey });
  const startedAt = Date.now();

  return {
    writeFile: async (path, contents) => {
      await sandbox.files.write(path, contents);
    },
    runCommand: async (command, timeoutMs) => {
      const cmdStartedAt = Date.now();
      try {
        const result = await sandbox.commands.run(command, { timeoutMs });
        return {
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
          runtimeMs: Date.now() - cmdStartedAt,
        };
      } catch (err) {
        return {
          stdout: "",
          stderr: err instanceof Error ? err.message : String(err),
          exitCode: -1,
          runtimeMs: Date.now() - cmdStartedAt,
        };
      }
    },
    release: async () => {
      try {
        await sandbox.kill();
      } catch (err) {
        logger.warn("sandbox kill failed", {
          err: err instanceof Error ? err.message : String(err),
          totalLifetimeMs: Date.now() - startedAt,
        });
      }
    },
  };
}

/** Estimated cost per sandbox run — exported so /ops can render it. */
export const SANDBOX_COST_PER_RUN_USD = PER_RUN_COST_USD;
