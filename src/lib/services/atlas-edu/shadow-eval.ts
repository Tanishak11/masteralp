import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { Prisma } from "@/generated/prisma/client";
import type { AgentContext, AgentTool } from "@/lib/agents/types";
import { councilCall } from "@/lib/agents/council/dispatch";
import { getCouncilAgent, buildEvalToolRegistry } from "@/lib/eval/runner";
import { getScorer } from "@/lib/eval/scorer";
import { loadFixtures } from "@/lib/eval/fixtures";
import { estimateCostUsd } from "@/lib/ai/pricing";
import { DEFAULT_AGENT_MODEL } from "@/lib/agents/client";
import type { ShadowEvalSummary } from "@/lib/types/atlas-edu";
import type { Fixture } from "@/lib/eval/types";
import { outputAgreement } from "./agreement";
import { getById } from "./version-registry";

/**
 * Phase 20 — shadow eval. For each fixture in `fixtures` (or the agent's
 * full fixture set), call the council twice — once with the incumbent
 * (gpt-4o) model and once with the distilled model (whose name routes via
 * `getModelClient` to Modal) — and persist a side-by-side row.
 *
 * V1 limitations:
 *   - All distilled versions share the env-configured Modal endpoint
 *     (`MODAL_ATLAS_EDU_ENDPOINT`). Evaluating a v1.1 candidate against the
 *     live v1 means flipping that env var; concurrent A/B routing is 20b.
 *   - Distilled-side errors don't fail the run — we persist the row with
 *     `errorMessage` set and `distilledOutput=null` and continue. This
 *     keeps the harness honest: a Modal outage shows up as "98% of fixtures
 *     errored" rather than as a thrown 500.
 */

export type RunShadowEvalArgs = {
  modelVersionId: string;
  /// Restrict to a subset of agent ids; default = every scored agent that
  /// has fixtures present.
  agentIds?: string[];
  /// Override fixture set. When omitted, fixtures are loaded from
  /// `scripts/eval/data/fixtures/atlas-edu-shadow/<agentId>/*.json`,
  /// falling back to the agent's primary fixture set.
  fixtures?: Record<string, Fixture[]>;
  /// Override the stub tool registry (used by the smoke test).
  registry?: Map<string, AgentTool>;
  /// Hard cap on total fixtures evaluated across all agents. Defaults to 50.
  limit?: number;
};

const SHADOW_FIXTURE_ROOT = "atlas-edu-shadow";

export async function runShadowEval(args: RunShadowEvalArgs): Promise<ShadowEvalSummary> {
  const version = await getById(args.modelVersionId);
  if (!version) {
    throw new Error(`runShadowEval: AtlasEduModelVersion not found: ${args.modelVersionId}`);
  }
  const registry = args.registry ?? buildEvalToolRegistry();
  const limit = args.limit ?? 50;

  const agentIds: string[] =
    args.agentIds ??
    [
      "verifier",
      "examiner",
      "strategist",
      "open-response-grader",
      "class-strategist",
      "lecture-copilot",
      "synthetic-peer",
    ].filter((id) => getCouncilAgent(id) !== null);

  let totalRun = 0;
  let councilPasses = 0;
  let distilledPasses = 0;
  let agreementSum = 0;
  let agreementCount = 0;
  let totalCouncilCost = 0;
  let totalDistilledCost = 0;
  let councilLatencySum = 0;
  let distilledLatencySum = 0;
  let distilledLatencyCount = 0;
  let errorCount = 0;

  outer: for (const agentId of agentIds) {
    const agent = getCouncilAgent(agentId);
    if (!agent) continue;
    const scorer = getScorer(agentId);
    if (!scorer) continue;

    const supplied = args.fixtures?.[agentId];
    const fixtures =
      supplied ??
      // Prefer phase-20 specific fixtures when present, else fall back to
      // the agent's primary fixture set.
      (loadFixtures(`${SHADOW_FIXTURE_ROOT}/${agentId}`).length > 0
        ? loadFixtures(`${SHADOW_FIXTURE_ROOT}/${agentId}`)
        : loadFixtures(agentId));

    for (const fx of fixtures) {
      if (totalRun >= limit) break outer;
      totalRun += 1;

      const ctx: AgentContext = {
        studentId: `shadow-${agentId}-${args.modelVersionId}`,
        courseId: `shadow-course-${agentId}`,
        universityId: null,
      };

      // Council (incumbent) run.
      const t0 = Date.now();
      let councilOutput: unknown = null;
      let councilFailures: string[] = [];
      let councilPassed = false;
      let councilTokensIn = 0;
      let councilTokensOut = 0;
      try {
        const result = await councilCall({
          agent,
          ctx,
          input: fx.input as never,
          registry,
          promptVersion: "shadow-council",
        });
        councilOutput = result.output;
        const scored = scorer(fx.expected, result.output);
        councilPassed = scored.passed;
        councilFailures = scored.failures;
        councilTokensIn = result.trace.inputTokens;
        councilTokensOut = result.trace.outputTokens;
      } catch (err) {
        councilFailures = [`council threw: ${err instanceof Error ? err.message : String(err)}`];
      }
      const councilLatencyMs = Date.now() - t0;
      const councilModel = agent.model ?? DEFAULT_AGENT_MODEL;
      const councilCost = estimateCostUsd(councilModel, councilTokensIn, councilTokensOut);
      councilLatencySum += councilLatencyMs;
      totalCouncilCost += councilCost;
      if (councilPassed) councilPasses += 1;

      // Distilled run — same agent, model swapped to the version name. Routes
      // through `getModelClient(model)` to the Modal-hosted Atlas-Edu-LM.
      const t1 = Date.now();
      let distilledOutput: unknown = null;
      let distilledFailures: string[] = [];
      let distilledPassed: boolean | null = null;
      let distilledTokensIn = 0;
      let distilledTokensOut = 0;
      let errorMessage: string | null = null;
      try {
        const distilledAgent = { ...agent, model: version.name };
        const result = await councilCall({
          agent: distilledAgent,
          ctx,
          input: fx.input as never,
          registry,
          promptVersion: `shadow-${version.name}`,
        });
        distilledOutput = result.output;
        const scored = scorer(fx.expected, result.output);
        distilledPassed = scored.passed;
        distilledFailures = scored.failures;
        distilledTokensIn = result.trace.inputTokens;
        distilledTokensOut = result.trace.outputTokens;
      } catch (err) {
        errorMessage = err instanceof Error ? err.message : String(err);
        errorCount += 1;
      }
      const distilledLatencyMs = errorMessage ? null : Date.now() - t1;
      const distilledCost =
        errorMessage || !distilledPassed
          ? errorMessage
            ? null
            : estimateCostUsd(version.name, distilledTokensIn, distilledTokensOut)
          : estimateCostUsd(version.name, distilledTokensIn, distilledTokensOut);

      const agreement =
        councilOutput !== null && distilledOutput !== null
          ? outputAgreement(councilOutput, distilledOutput)
          : null;
      if (agreement !== null) {
        agreementSum += agreement;
        agreementCount += 1;
      }
      if (distilledPassed === true) distilledPasses += 1;
      if (distilledLatencyMs !== null) {
        distilledLatencySum += distilledLatencyMs;
        distilledLatencyCount += 1;
      }
      if (distilledCost !== null && distilledCost !== undefined) {
        totalDistilledCost += distilledCost;
      }

      try {
        await db.atlasEduShadowEvalRun.create({
          data: {
            modelVersionId: version.id,
            agentId,
            fixtureName: fx.name,
            councilOutput: (councilOutput ?? null) as object,
            councilScore: councilPassed ? 1 : 0,
            councilFailures: councilFailures as unknown as object,
            councilLatencyMs,
            councilCostUsd: new Prisma.Decimal(councilCost.toFixed(6)),
            distilledOutput: (distilledOutput ?? null) as object,
            distilledScore:
              distilledPassed === null ? null : distilledPassed ? 1 : 0,
            distilledFailures: distilledFailures as unknown as object,
            distilledLatencyMs,
            distilledCostUsd:
              distilledCost === null || distilledCost === undefined
                ? null
                : new Prisma.Decimal(distilledCost.toFixed(6)),
            agreementJaccard: agreement,
            passDelta:
              distilledPassed === null
                ? null
                : (distilledPassed ? 1 : 0) - (councilPassed ? 1 : 0),
            errorMessage,
          },
        });
      } catch (err) {
        // Persistence failure must not abort the run — log and continue.
        logger.warn("runShadowEval: persist failed", {
          agentId,
          fixtureName: fx.name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  return {
    modelVersionId: version.id,
    modelVersionName: version.name,
    fixturesRun: totalRun,
    fixturesPassedCouncil: councilPasses,
    fixturesPassedDistilled: distilledPasses,
    meanAgreement: agreementCount > 0 ? agreementSum / agreementCount : 0,
    totalCouncilCostUsd: Number(totalCouncilCost.toFixed(6)),
    totalDistilledCostUsd: Number(totalDistilledCost.toFixed(6)),
    meanCouncilLatencyMs: totalRun > 0 ? Math.round(councilLatencySum / totalRun) : 0,
    meanDistilledLatencyMs:
      distilledLatencyCount > 0 ? Math.round(distilledLatencySum / distilledLatencyCount) : null,
    errorCount,
  };
}
