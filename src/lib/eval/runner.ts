import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { DEFAULT_AGENT_MODEL } from "@/lib/agents/client";
import { councilCall } from "@/lib/agents/council/dispatch";
import {
  classStrategistAgent,
  examinerAgent,
  lectureCopilotAgent,
  openResponseGraderAgent,
  strategistAgent,
  syntheticPeerAgent,
  verifierAgent,
} from "@/lib/agents/definitions/council";
import type { CouncilAgentDef } from "@/lib/agents/council/types";
import type { AgentTool, AgentContext } from "@/lib/agents/types";
import { estimateCostUsd } from "@/lib/ai/pricing";
import { getScorer, listScoredAgents } from "./scorer";
import type { EvalSetResult, Fixture, FixtureResult } from "./types";

// ───────────────────────────────────────────────────────────────────────────
//  runEvalSet — replays a fixture set through councilCall(agent, …) with an
//  optional systemPromptOverride and persists one eval_runs row per fixture.
//
//  Mirrors the verifier-snapshot.ts pattern (scripts/eval/verifier-snapshot.ts:191)
//  but generalized so the same machinery works across all scored agents.
//
//  Eval calls always run with a stub tool registry so:
//   • no real DB rows / LearningEvents are written by tool side effects;
//   • fixtures don't depend on cohort state that drifts day-over-day.
//
//  The runner does not throw on per-fixture failure — it captures the error
//  on the FixtureResult and continues. The aggregate `passRate` reflects
//  exception failures as 0 for that fixture.
// ───────────────────────────────────────────────────────────────────────────

const AGENT_REGISTRY: Record<string, CouncilAgentDef> = {
  verifier: verifierAgent,
  examiner: examinerAgent,
  strategist: strategistAgent,
  // Phase 18 — registered so the nightly eval cron picks it up. Prompt
  // tuning is gated until ≥200 fixtures accumulate (see plan).
  "open-response-grader": openResponseGraderAgent,
  // Phase 13 — Class Brain reasoning agent. Same gating policy as the
  // Phase 18 grader — tuning waits until enough fixtures accumulate.
  "class-strategist": classStrategistAgent,
  // Phase 14 — real-time whisper-card advisor. Tuning gated until a
  // baseline of accept-rate fixtures accumulates.
  "lecture-copilot": lectureCopilotAgent,
  // Phase 19 — synthetic peer for /student/peer/synthetic. Tuning
  // gated until ≥200 fixture entries accumulate (mirrors P14).
  "synthetic-peer": syntheticPeerAgent,
};

export function getCouncilAgent(agentId: string): CouncilAgentDef | null {
  return AGENT_REGISTRY[agentId] ?? null;
}

export type RunEvalSetOptions = {
  agentId: string;
  fixtures: Fixture[];
  /// Phase 12 — overrides agent.systemPrompt for every fixture in this set.
  /// Used when scoring a candidate prompt before promotion.
  systemPromptOverride?: string;
  /// Attribution label written to eval_runs.model + AgentTrace.promptVersion.
  /// Defaults to "incumbent" when no override is supplied.
  promptVersion?: string;
  /// Required grouping key. Multiple agents share an evalRunSetId during a
  /// single nightly cron pass.
  evalRunSetId: string;
  /// When set, the eval is scoring a specific PromptCandidate; the row's id
  /// is recorded on every eval_runs entry.
  candidateId?: string;
  /// Override the default stub tool registry (used by tests).
  registry?: Map<string, AgentTool>;
  /// When false, no eval_runs rows are written — useful for ad-hoc dry runs.
  /// Default true.
  persist?: boolean;
};

export async function runEvalSet(opts: RunEvalSetOptions): Promise<EvalSetResult> {
  const agent = getCouncilAgent(opts.agentId);
  if (!agent) {
    throw new Error(
      `runEvalSet: no CouncilAgentDef registered for agentId "${opts.agentId}"`,
    );
  }
  const scorer = getScorer(opts.agentId);
  if (!scorer) {
    throw new Error(
      `runEvalSet: no scorer registered for agentId "${opts.agentId}". Known: [${listScoredAgents().join(",")}]`,
    );
  }

  const persist = opts.persist ?? true;
  const registry = opts.registry ?? buildEvalToolRegistry();
  const model = agent.model ?? DEFAULT_AGENT_MODEL;
  const promptVersion = opts.promptVersion ?? (opts.systemPromptOverride ? "candidate" : "incumbent");

  const ctx: AgentContext = {
    studentId: `eval-${opts.agentId}-${opts.evalRunSetId}`,
    courseId: `eval-course-${opts.agentId}`,
    universityId: null,
  };

  const perFixture: FixtureResult[] = [];
  for (const fx of opts.fixtures) {
    const t0 = Date.now();
    let result: Awaited<ReturnType<typeof councilCall>> | null = null;
    let runError: string | null = null;
    try {
      result = await councilCall({
        agent,
        ctx,
        input: fx.input as never,
        registry,
        systemPromptOverride: opts.systemPromptOverride,
        promptVersion,
      });
    } catch (err) {
      runError = err instanceof Error ? err.message : String(err);
    }

    const durationMs = Date.now() - t0;

    let passed = false;
    let failures: string[] = [];
    let inputTokens = 0;
    let outputTokens = 0;
    let estimatedCostUsd = 0;

    if (runError || !result) {
      passed = false;
      failures = [`councilCall threw: ${runError ?? "unknown"}`];
    } else {
      const scored = scorer(fx.expected, result.output);
      passed = scored.passed;
      failures = scored.failures;
      inputTokens = result.trace.inputTokens;
      outputTokens = result.trace.outputTokens;
      estimatedCostUsd = estimateCostUsd(model, inputTokens, outputTokens);
    }

    const fixtureResult: FixtureResult = {
      fixtureName: fx.name,
      fixtureMode: fx.mode ?? null,
      passed,
      failures,
      estimatedCostUsd,
      inputTokens,
      outputTokens,
      durationMs,
      promptVersion,
      model,
    };
    perFixture.push(fixtureResult);

    if (persist) {
      try {
        await db.evalRun.create({
          data: {
            agentId: opts.agentId,
            candidateId: opts.candidateId ?? null,
            fixtureName: fx.name,
            fixtureMode: fx.mode ?? null,
            passed,
            failures: failures as object,
            model,
            inputTokens,
            outputTokens,
            estimatedCost: estimatedCostUsd,
            durationMs,
            evalRunSetId: opts.evalRunSetId,
          },
        });
      } catch (err) {
        // Persistence failures must not bring down the eval cycle. Log
        // and keep going — the aggregate result is still useful.
        logger.warn("runEvalSet: persist failed for fixture", {
          agentId: opts.agentId,
          fixtureName: fx.name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  const n = perFixture.length;
  const passed = perFixture.filter((f) => f.passed).length;
  const passRate = n > 0 ? passed / n : 0;
  const totalCost = perFixture.reduce((acc, f) => acc + f.estimatedCostUsd, 0);
  const avgCostUsd = n > 0 ? totalCost / n : 0;

  return {
    agentId: opts.agentId,
    evalRunSetId: opts.evalRunSetId,
    candidateId: opts.candidateId,
    passRate,
    avgCostUsd,
    n,
    perFixture,
  };
}

// ───────────────────────────────────────────────────────────────────────────
//  Stub tool registry — every tool returns deterministic empty data so the
//  agent's behavior depends only on its prompt + the fixture input. Mirrors
//  the verifier-snapshot's buildStubRegistry() but covers all 10 tools so
//  any scored agent can run.
// ───────────────────────────────────────────────────────────────────────────

const passthroughSchema = z.object({}).passthrough();

function stubTool(name: string, response: unknown): AgentTool {
  return {
    name,
    description: `Stub for eval — ${name} returns deterministic empty data.`,
    schema: passthroughSchema,
    execute: async () => response,
  };
}

export function buildEvalToolRegistry(): Map<string, AgentTool> {
  const tools: AgentTool[] = [
    stubTool("get_mastery_snapshot", { conceptStates: [] }),
    stubTool("get_concept_graph", { prereqs: [], successors: [] }),
    stubTool("get_today_mission", { mission: null }),
    stubTool("memory_read", { entries: [] }),
    stubTool("memory_write", { ok: true }),
    stubTool("log_event", { ok: true }),
    stubTool("retrieve_material", { chunks: [] }),
    stubTool("get_knowledge_state", { pKnown: 0.5, recentTrace: [] }),
    stubTool("get_coverage_gaps", { gaps: [] }),
    stubTool("analyze_student_work", { findings: [] }),
    // Phase 18 — sandbox tools are stubbed during eval so fixtures
    // don't depend on E2B availability. Real sandbox runs happen in
    // scripts/eval/sandbox-smoke.ts which gates on E2B_API_KEY.
    stubTool("run_code_sandbox", {
      status: "success",
      passed: 0,
      total: 0,
      runtimeMs: 0,
      tests: [],
      stdoutPreview: "",
      stderrPreview: "",
    }),
    stubTool("eval_math_expression", {
      status: "success",
      equal: true,
      simplifiedDiff: "0",
      errorMessage: null,
      runtimeMs: 0,
    }),
  ];
  return new Map(tools.map((t) => [t.name, t]));
}
