/**
 * Shared types for the Phase-12 eval harness. The harness industrializes
 * the verifier-snapshot pattern (scripts/eval/verifier-snapshot.ts) so it
 * can score multiple agents from the same JSON fixture set.
 */

export type Fixture = {
  /// Stable name (matches the JSON file's basename without extension).
  name: string;
  description?: string;
  /// Mode dimension (verifier-style discriminated tag, or simply
  /// "easy"/"medium"/"trick" for examiner). Optional — fixtures may live
  /// flat under scripts/eval/data/fixtures/<agentId>/*.json with no mode.
  mode?: string;
  /// Structured input passed to councilCall(agent, { input }). Opaque to
  /// the runner.
  input: unknown;
  /// Structured expected; opaque to the runner — the agent's scorer
  /// interprets it.
  expected: unknown;
};

export type ScorerResult = {
  passed: boolean;
  failures: string[];
};

export type Scorer = (expected: unknown, output: unknown) => ScorerResult;

export type FixtureResult = {
  fixtureName: string;
  fixtureMode: string | null;
  passed: boolean;
  failures: string[];
  estimatedCostUsd: number;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  promptVersion: string | null;
  model: string;
};

export type EvalSetResult = {
  agentId: string;
  evalRunSetId: string;
  candidateId?: string;
  /// Fraction of fixtures whose observed output passed the scorer (0..1).
  passRate: number;
  /// Mean estimated cost (USD) per fixture across the run.
  avgCostUsd: number;
  /// Total fixtures attempted.
  n: number;
  perFixture: FixtureResult[];
};
