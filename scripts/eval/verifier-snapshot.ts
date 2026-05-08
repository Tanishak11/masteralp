/**
 * Verifier Snapshot Eval — Phase 26 entry.
 *
 * Replays Verifier fixtures through `councilCall(verifierAgent, ...)` and
 * checks each output against per-fixture expectations + a per-mode aggregate
 * disagreement-rate guard ("baseline ± 2σ").
 *
 * Live eval (LLM in the loop). Non-deterministic — run with a model pin and
 * an n ≥ ~10 per mode for the 2σ band to be meaningful. Disabled in CI by
 * default; opts in only when both fixtures and a committed baseline exist.
 *
 * Run:
 *   pnpm tsx scripts/eval/verifier-snapshot.ts
 *   pnpm tsx scripts/eval/verifier-snapshot.ts --mode=examiner
 *   pnpm tsx scripts/eval/verifier-snapshot.ts --update-baseline
 *
 * Exit codes:
 *   0 — all per-fixture expectations passed AND no mode breached the 2σ guard
 *   0 — baseline file missing (disabled-in-CI by default)
 *   1 — any per-fixture failure or any mode breached its 2σ guard
 */

import fs from "node:fs";
import path from "node:path";
import { z } from "zod/v4";
import { councilCall } from "../../src/lib/agents/council/dispatch";
import {
  verifierAgent,
  verifierInputSchema,
  type VerifierOutput,
} from "../../src/lib/agents/definitions/council";
import type { AgentTool } from "../../src/lib/agents/types";

const MODES = ["strategist", "examiner", "diagnostician"] as const;
type Mode = (typeof MODES)[number];

type Expected = {
  verdict: "pass" | "flag";
  /// When set, at least one issue must meet or exceed this severity ranking.
  minIssueSeverity?: "minor" | "moderate" | "blocking";
  /// When set, at least one issue must have a `type` in this list.
  anyIssueType?: VerifierOutput["issues"][number]["type"][];
};

type Fixture = {
  name: string;
  mode: "verify_strategist_plan" | "verify_examiner_question" | "verify_diagnostician_inference";
  description?: string;
  input: z.infer<typeof verifierInputSchema>;
  expected: Expected;
};

type FixtureResult = {
  fixture: string;
  mode: Mode;
  expectedVerdict: Expected["verdict"];
  observedVerdict: VerifierOutput["verdict"] | "error";
  passed: boolean;
  failures: string[];
  durationMs: number;
};

type ModeStats = {
  mode: Mode;
  n: number;
  /// Fraction of fixtures whose observed verdict matched the expected
  /// verdict (and any minIssueSeverity / anyIssueType assertions).
  agreementRate: number;
};

type Baseline = {
  /// ISO date the baseline was last refreshed.
  generatedAt: string;
  /// Locked model id at the time of baseline (informational; the agent's
  /// own model pin governs execution).
  model?: string | null;
  modes: Record<Mode, { agreementRate: number; n: number }>;
};

const SEVERITY_RANK: Record<"minor" | "moderate" | "blocking", number> = {
  minor: 0,
  moderate: 1,
  blocking: 2,
};

const FIXTURE_ROOT = path.join(__dirname, "data", "fixtures", "verifier");
const BASELINE_PATH = path.join(
  __dirname,
  "data",
  "baselines",
  "verifier-baseline.json",
);

// ─── Fixture loading ────────────────────────────────────────────────────────

function loadFixturesForMode(mode: Mode): Fixture[] {
  const dir = path.join(FIXTURE_ROOT, mode);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const raw = JSON.parse(
        fs.readFileSync(path.join(dir, f), "utf8"),
      ) as Fixture;
      return raw;
    });
}

// ─── Tool registry stub ─────────────────────────────────────────────────────
// The Verifier may attempt get_concept_graph / retrieve_material / get_knowledge_state.
// For fixture-driven eval we don't want to depend on real DB rows, so we stub
// the registry with no-op responses. The agent's prompt encourages it to
// answer without tool calls when the input is internally sufficient — these
// stubs exist as a fallback so a tool call doesn't crash the eval.

function buildStubRegistry(): Map<string, AgentTool> {
  const registry = new Map<string, AgentTool>();

  registry.set("get_concept_graph", {
    name: "get_concept_graph",
    description: "Stub for eval — returns empty prereq graph.",
    schema: z.object({ conceptId: z.string().optional() }).passthrough(),
    execute: async () => ({ prereqs: [], successors: [] }),
  });

  registry.set("retrieve_material", {
    name: "retrieve_material",
    description: "Stub for eval — returns empty corpus hits.",
    schema: z.object({ query: z.string().optional() }).passthrough(),
    execute: async () => ({ chunks: [] }),
  });

  registry.set("get_knowledge_state", {
    name: "get_knowledge_state",
    description: "Stub for eval — returns neutral pKnown=0.5.",
    schema: z.object({ conceptId: z.string().optional() }).passthrough(),
    execute: async () => ({ pKnown: 0.5, recentTrace: [] }),
  });

  return registry;
}

// ─── Per-fixture replay ─────────────────────────────────────────────────────

function modeOf(fixture: Fixture): Mode {
  switch (fixture.mode) {
    case "verify_strategist_plan":
      return "strategist";
    case "verify_examiner_question":
      return "examiner";
    case "verify_diagnostician_inference":
      return "diagnostician";
  }
}

function checkExpectations(
  expected: Expected,
  output: VerifierOutput,
): string[] {
  const failures: string[] = [];
  if (output.verdict !== expected.verdict) {
    failures.push(
      `expected verdict=${expected.verdict}, got ${output.verdict}`,
    );
  }
  if (expected.minIssueSeverity) {
    const minRank = SEVERITY_RANK[expected.minIssueSeverity];
    const anyAtMin = output.issues.some(
      (i) => SEVERITY_RANK[i.severity] >= minRank,
    );
    if (!anyAtMin) {
      failures.push(
        `expected at least one issue with severity≥${expected.minIssueSeverity}, got [${output.issues.map((i) => i.severity).join(",") || "none"}]`,
      );
    }
  }
  if (expected.anyIssueType && expected.anyIssueType.length > 0) {
    const hit = output.issues.some((i) =>
      expected.anyIssueType!.includes(i.type),
    );
    if (!hit) {
      failures.push(
        `expected any issue type in [${expected.anyIssueType.join(",")}], got [${output.issues.map((i) => i.type).join(",") || "none"}]`,
      );
    }
  }
  return failures;
}

async function replayFixture(
  fx: Fixture,
  registry: Map<string, AgentTool>,
): Promise<FixtureResult> {
  const t0 = Date.now();
  const mode = modeOf(fx);
  // Best-effort: pull studentId/courseId off the input when the mode carries
  // them (strategist + diagnostician); else use a synthetic eval id.
  const ctxStudent =
    "studentId" in fx.input ? fx.input.studentId : "eval-student";
  const ctxCourse =
    "courseId" in fx.input ? fx.input.courseId : "eval-course";

  try {
    const result = await councilCall({
      agent: verifierAgent,
      ctx: {
        studentId: ctxStudent,
        courseId: ctxCourse,
        universityId: null,
      },
      input: fx.input,
      registry,
    });
    const failures = checkExpectations(fx.expected, result.output);
    return {
      fixture: fx.name,
      mode,
      expectedVerdict: fx.expected.verdict,
      observedVerdict: result.output.verdict,
      passed: failures.length === 0,
      failures,
      durationMs: Date.now() - t0,
    };
  } catch (err) {
    return {
      fixture: fx.name,
      mode,
      expectedVerdict: fx.expected.verdict,
      observedVerdict: "error",
      passed: false,
      failures: [
        `councilCall threw: ${err instanceof Error ? err.message : String(err)}`,
      ],
      durationMs: Date.now() - t0,
    };
  }
}

// ─── Aggregate stats + 2σ guard ─────────────────────────────────────────────

function summarize(results: FixtureResult[]): ModeStats[] {
  return MODES.map((mode) => {
    const rows = results.filter((r) => r.mode === mode);
    if (rows.length === 0) {
      return { mode, n: 0, agreementRate: 0 };
    }
    const matched = rows.filter((r) => r.passed).length;
    return { mode, n: rows.length, agreementRate: matched / rows.length };
  });
}

function bernoulliSigma(p: number, n: number): number {
  if (n <= 0) return 1;
  return Math.sqrt(Math.max(0, p * (1 - p)) / n);
}

function checkAgainstBaseline(
  stats: ModeStats[],
  baseline: Baseline,
): { mode: Mode; observedDisagreement: number; threshold: number; breached: boolean }[] {
  return stats.map((s) => {
    const b = baseline.modes[s.mode];
    if (!b || b.n === 0) {
      return {
        mode: s.mode,
        observedDisagreement: 1 - s.agreementRate,
        threshold: Number.POSITIVE_INFINITY,
        breached: false,
      };
    }
    const baselineDisagreement = 1 - b.agreementRate;
    const sigma = bernoulliSigma(baselineDisagreement, b.n);
    const threshold = baselineDisagreement + 2 * sigma;
    const observed = 1 - s.agreementRate;
    return {
      mode: s.mode,
      observedDisagreement: observed,
      threshold,
      breached: observed > threshold,
    };
  });
}

function readBaseline(): Baseline | null {
  if (!fs.existsSync(BASELINE_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8")) as Baseline;
  } catch (err) {
    console.error(
      `[eval] failed to parse baseline at ${BASELINE_PATH}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}

function writeBaseline(stats: ModeStats[], model: string | null): void {
  const next: Baseline = {
    generatedAt: new Date().toISOString(),
    model,
    modes: {
      strategist: { agreementRate: 0, n: 0 },
      examiner: { agreementRate: 0, n: 0 },
      diagnostician: { agreementRate: 0, n: 0 },
    },
  };
  for (const s of stats) {
    next.modes[s.mode] = { agreementRate: s.agreementRate, n: s.n };
  }
  fs.mkdirSync(path.dirname(BASELINE_PATH), { recursive: true });
  fs.writeFileSync(BASELINE_PATH, JSON.stringify(next, null, 2) + "\n");
}

// ─── CLI ────────────────────────────────────────────────────────────────────

function parseArgs(argv: string[]): {
  modes: Mode[];
  updateBaseline: boolean;
} {
  let modes: Mode[] = [...MODES];
  let updateBaseline = false;
  for (const arg of argv) {
    if (arg === "--update-baseline") {
      updateBaseline = true;
      continue;
    }
    const m = arg.match(/^--mode=(.+)$/);
    if (m) {
      const v = m[1] as Mode;
      if (!MODES.includes(v)) {
        console.error(`[eval] unknown mode "${v}"; expected one of ${MODES.join(",")}`);
        process.exit(2);
      }
      modes = [v];
    }
  }
  return { modes, updateBaseline };
}

async function main(): Promise<number> {
  const { modes, updateBaseline } = parseArgs(process.argv.slice(2));

  const allFixtures: Fixture[] = modes.flatMap((m) => loadFixturesForMode(m));
  if (allFixtures.length === 0) {
    console.warn(
      `[eval] no fixtures found under ${FIXTURE_ROOT}/{${modes.join(",")}}; skipping`,
    );
    return 0;
  }

  const registry = buildStubRegistry();
  const results: FixtureResult[] = [];

  for (const fx of allFixtures) {
    process.stdout.write(`  · ${fx.name} … `);
    const r = await replayFixture(fx, registry);
    results.push(r);
    if (r.passed) {
      console.log(`PASS (${r.durationMs}ms)`);
    } else {
      console.log(`FAIL (${r.durationMs}ms)`);
      r.failures.forEach((f) => console.log(`      - ${f}`));
    }
  }

  const stats = summarize(results);

  console.log("\n[eval] per-mode agreement:");
  for (const s of stats) {
    console.log(
      `  ${s.mode.padEnd(14)} n=${s.n}  agreement=${(s.agreementRate * 100).toFixed(1)}%`,
    );
  }

  if (updateBaseline) {
    writeBaseline(stats, process.env.VERIFIER_MODEL ?? null);
    console.log(`\n[eval] wrote baseline → ${BASELINE_PATH}`);
    return 0;
  }

  const baseline = readBaseline();
  if (!baseline) {
    console.warn(
      `\n[eval] no baseline at ${BASELINE_PATH}; skipping 2σ guard. Run with --update-baseline to seed.`,
    );
    const failed = results.filter((r) => !r.passed).length;
    return failed === 0 ? 0 : 1;
  }

  const guardResults = checkAgainstBaseline(stats, baseline);
  console.log("\n[eval] 2σ guard vs. baseline:");
  for (const g of guardResults) {
    const status = g.breached ? "BREACH" : "ok";
    console.log(
      `  ${g.mode.padEnd(14)} disagreement=${(g.observedDisagreement * 100).toFixed(1)}%  threshold=${(g.threshold * 100).toFixed(1)}%  [${status}]`,
    );
  }

  const fixtureFailures = results.filter((r) => !r.passed).length;
  const guardBreaches = guardResults.filter((g) => g.breached).length;
  const totalFailures = fixtureFailures + guardBreaches;

  console.log(
    `\n[eval] ${totalFailures === 0 ? "PASS" : "FAIL"}  (${results.length - fixtureFailures}/${results.length} fixtures, ${guardBreaches} mode(s) breached)`,
  );

  return totalFailures === 0 ? 0 : 1;
}

if (require.main === module) {
  main()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error("[eval] fatal:", err);
      process.exit(1);
    });
}

export { replayFixture, loadFixturesForMode, summarize, checkAgainstBaseline };
