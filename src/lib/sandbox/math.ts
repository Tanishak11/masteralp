/**
 * Phase 18 — `checkSymbolicEquality` for MATH_DERIVATION grading.
 *
 * Spins up a sandbox, installs SymPy (and antlr4 for LaTeX parsing) as
 * a one-time bootstrap, then runs `math-bridge.py` with a JSON spec on
 * stdin. Parses the JSON line on stdout into a `MathCheckResult`.
 *
 * Cost ~$0.01 per call (one sandbox + ~5s of pip install on cold start).
 * For pilots we accept this; if it becomes a hot-path issue we cache a
 * pre-warmed sandbox image with SymPy baked in.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { logger } from "@/lib/logger";
import type { MathCheckResult } from "@/lib/types/sandbox";
import { runInSandbox, SandboxUnavailableError } from "./e2b";

const BRIDGE_PATH = join(process.cwd(), "src/lib/sandbox/math-bridge.py");

let cachedBridgeSource: string | null = null;
function loadBridgeSource(): string {
  if (cachedBridgeSource === null) {
    cachedBridgeSource = readFileSync(BRIDGE_PATH, "utf8");
  }
  return cachedBridgeSource;
}

export interface CheckSymbolicEqualityArgs {
  studentInput: string;
  expectedExpression: string;
  variables: string[];
  /// True when `studentInput` is LaTeX; false when raw sympy syntax.
  isLatex: boolean;
  timeLimitMs: number;
}

export async function checkSymbolicEquality(
  args: CheckSymbolicEqualityArgs,
): Promise<MathCheckResult> {
  const startedAt = Date.now();
  const spec = JSON.stringify({
    studentInput: args.studentInput,
    expectedExpression: args.expectedExpression,
    variables: args.variables,
    isLatex: args.isLatex,
  });

  try {
    const result = await runInSandbox({
      files: [
        { path: "/tmp/math-bridge.py", contents: loadBridgeSource() },
        { path: "/tmp/spec.json", contents: spec },
      ],
      command: "python3 /tmp/math-bridge.py < /tmp/spec.json",
      timeoutMs: args.timeLimitMs,
      // SymPy + antlr4 (latex parser dep) — cheap when installed; pip
      // is a no-op on warm images. For V1 we accept the ~5s cold-start
      // cost rather than maintaining a custom image.
      bootstrap: "pip install -q sympy antlr4-python3-runtime==4.11",
    });

    const parsed = parseMathOutput(result.stdout);
    if (!parsed) {
      return {
        status: result.timedOut ? "timeout" : "error",
        equal: false,
        simplifiedDiff: null,
        latex: null,
        errorMessage: result.stderr.slice(0, 500) || "math bridge produced no output",
        runtimeMs: Date.now() - startedAt,
        costUsd: result.costUsd,
      };
    }

    return {
      status: parsed.errorMessage ? "error" : parsed.equal ? "success" : "failure",
      equal: parsed.equal,
      simplifiedDiff: parsed.simplifiedDiff,
      latex: parsed.studentLatex,
      errorMessage: parsed.errorMessage,
      runtimeMs: Date.now() - startedAt,
      costUsd: result.costUsd,
    };
  } catch (err) {
    if (err instanceof SandboxUnavailableError) {
      return {
        status: "error",
        equal: false,
        simplifiedDiff: null,
        latex: null,
        errorMessage: "sandbox unavailable (E2B_API_KEY not configured)",
        runtimeMs: Date.now() - startedAt,
        costUsd: 0,
      };
    }
    logger.error("checkSymbolicEquality threw", {
      err: err instanceof Error ? err.message : String(err),
    });
    return {
      status: "error",
      equal: false,
      simplifiedDiff: null,
      latex: null,
      errorMessage: err instanceof Error ? err.message : String(err),
      runtimeMs: Date.now() - startedAt,
      costUsd: 0,
    };
  }
}

interface BridgeOutput {
  equal: boolean;
  simplifiedDiff: string | null;
  studentLatex: string | null;
  errorMessage: string | null;
}

function parseMathOutput(stdout: string): BridgeOutput | null {
  if (!stdout) return null;
  const lines = stdout.split(/\r?\n/).filter((l) => l.trim().length > 0);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line.startsWith("{")) continue;
    try {
      const parsed = JSON.parse(line) as BridgeOutput;
      if (typeof parsed.equal === "boolean") return parsed;
    } catch {
      // try the previous line
    }
  }
  return null;
}
