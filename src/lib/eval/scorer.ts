import type {
  ExaminerOutput,
  StrategistOutput,
  VerifierOutput,
  OpenResponseGraderOutput,
  ClassStrategistOutput,
  LectureCopilotOutput,
} from "@/lib/agents/definitions/council";
import type { Scorer, ScorerResult } from "./types";

// ───────────────────────────────────────────────────────────────────────────
//  Scorer registry — one per agent. Each scorer accepts the fixture's
//  `expected` blob (opaque to the runner) and the agent's parsed output
//  (Zod-validated upstream by councilCall) and returns
//  `{ passed, failures: string[] }`.
//
//  PR-1 ships three scorers: verifier (lifted from verifier-snapshot.ts),
//  examiner (answer key + distractor sanity), strategist (milestone shape +
//  weekPlan length). PR-2 adds a `retrieval` scorer.
// ───────────────────────────────────────────────────────────────────────────

const SEVERITY_RANK: Record<"minor" | "moderate" | "blocking", number> = {
  minor: 0,
  moderate: 1,
  blocking: 2,
};

type VerifierExpected = {
  verdict: "pass" | "flag";
  minIssueSeverity?: "minor" | "moderate" | "blocking";
  anyIssueType?: VerifierOutput["issues"][number]["type"][];
};

const verifierScorer: Scorer = (expected, output): ScorerResult => {
  const e = expected as VerifierExpected;
  const o = output as VerifierOutput;
  const failures: string[] = [];
  if (o.verdict !== e.verdict) {
    failures.push(`expected verdict=${e.verdict}, got ${o.verdict}`);
  }
  if (e.minIssueSeverity) {
    const min = SEVERITY_RANK[e.minIssueSeverity];
    const ok = o.issues.some((i) => SEVERITY_RANK[i.severity] >= min);
    if (!ok) {
      failures.push(
        `expected ≥${e.minIssueSeverity} severity issue, got [${o.issues.map((i) => i.severity).join(",") || "none"}]`,
      );
    }
  }
  if (e.anyIssueType?.length) {
    const ok = o.issues.some((i) => e.anyIssueType!.includes(i.type));
    if (!ok) {
      failures.push(
        `expected issue type in [${e.anyIssueType.join(",")}], got [${o.issues.map((i) => i.type).join(",") || "none"}]`,
      );
    }
  }
  return { passed: failures.length === 0, failures };
};

type ExaminerExpected = {
  questionType?: ExaminerOutput["questionType"];
  /// Substring(s) the questionText must contain (case-insensitive).
  questionTextIncludes?: string[];
  minOptions?: number;
  maxOptions?: number;
  answerKeyKind?: "index" | "text";
  /// When set, answerKey.value must equal this (string-compared for text,
  /// number-compared for index).
  answerKeyEquals?: string | number;
  minRubricItems?: number;
  minCitations?: number;
};

const examinerScorer: Scorer = (expected, output): ScorerResult => {
  const e = expected as ExaminerExpected;
  const o = output as ExaminerOutput;
  const failures: string[] = [];

  if (!o?.questionText || o.questionText.trim().length === 0) {
    failures.push("questionText is empty");
  }
  if (e.questionType && o.questionType !== e.questionType) {
    failures.push(`expected questionType=${e.questionType}, got ${o.questionType}`);
  }
  if (e.questionTextIncludes?.length) {
    const lower = (o.questionText ?? "").toLowerCase();
    for (const needle of e.questionTextIncludes) {
      if (!lower.includes(needle.toLowerCase())) {
        failures.push(`questionText missing substring "${needle}"`);
      }
    }
  }
  if (o.questionType === "MULTIPLE_CHOICE") {
    const opts = o.options ?? [];
    if (opts.length < 2) {
      failures.push(`MULTIPLE_CHOICE needs ≥2 options, got ${opts.length}`);
    }
    const norm = opts.map((s) => s.trim().toLowerCase());
    if (new Set(norm).size !== norm.length) {
      failures.push("duplicate option texts");
    }
    if (e.minOptions !== undefined && opts.length < e.minOptions) {
      failures.push(`expected ≥${e.minOptions} options, got ${opts.length}`);
    }
    if (e.maxOptions !== undefined && opts.length > e.maxOptions) {
      failures.push(`expected ≤${e.maxOptions} options, got ${opts.length}`);
    }
    if (o.answerKey.kind !== "index") {
      failures.push(`MULTIPLE_CHOICE expects answerKey.kind=index, got ${o.answerKey.kind}`);
    } else if (o.answerKey.value < 0 || o.answerKey.value >= opts.length) {
      failures.push(`answerKey.value=${o.answerKey.value} out of bounds for ${opts.length} options`);
    }
  }
  if (e.answerKeyKind && o.answerKey.kind !== e.answerKeyKind) {
    failures.push(`expected answerKey.kind=${e.answerKeyKind}, got ${o.answerKey.kind}`);
  }
  if (e.answerKeyEquals !== undefined) {
    if (o.answerKey.kind === "index" && typeof e.answerKeyEquals === "number") {
      if (o.answerKey.value !== e.answerKeyEquals) {
        failures.push(`expected answerKey.value=${e.answerKeyEquals}, got ${o.answerKey.value}`);
      }
    } else if (o.answerKey.kind === "text" && typeof e.answerKeyEquals === "string") {
      if (o.answerKey.value.trim() !== e.answerKeyEquals.trim()) {
        failures.push(
          `expected answerKey.value="${e.answerKeyEquals}", got "${o.answerKey.value}"`,
        );
      }
    }
  }
  if (e.minRubricItems !== undefined && (o.rubric?.length ?? 0) < e.minRubricItems) {
    failures.push(`expected ≥${e.minRubricItems} rubric items, got ${o.rubric?.length ?? 0}`);
  }
  if (e.minCitations !== undefined && (o.citations?.length ?? 0) < e.minCitations) {
    failures.push(`expected ≥${e.minCitations} citations, got ${o.citations?.length ?? 0}`);
  }
  return { passed: failures.length === 0, failures };
};

type StrategistExpected = {
  minMilestones?: number;
  maxMilestones?: number;
  weekPlanLengthRange?: [number, number];
  /// When set, riskFlags must include at least one entry whose `kind` is
  /// in this list.
  expectedRiskKinds?: ("behind" | "drifting" | "new" | "overcommitted")[];
};

const strategistScorer: Scorer = (expected, output): ScorerResult => {
  const e = expected as StrategistExpected;
  const o = output as StrategistOutput;
  const failures: string[] = [];

  const milestones = o.milestones ?? [];
  if (e.minMilestones !== undefined && milestones.length < e.minMilestones) {
    failures.push(`expected ≥${e.minMilestones} milestones, got ${milestones.length}`);
  }
  if (e.maxMilestones !== undefined && milestones.length > e.maxMilestones) {
    failures.push(`expected ≤${e.maxMilestones} milestones, got ${milestones.length}`);
  }
  for (const m of milestones) {
    if (Number.isNaN(Date.parse(m.atDate))) {
      failures.push(`milestone "${m.label}" has unparseable atDate "${m.atDate}"`);
    }
    if (m.requiredPKnown < 0 || m.requiredPKnown > 1) {
      failures.push(`milestone "${m.label}" requiredPKnown=${m.requiredPKnown} out of [0,1]`);
    }
  }
  const labels = milestones.map((m) => m.label);
  if (new Set(labels).size !== labels.length) {
    failures.push("duplicate milestone labels");
  }
  if (e.weekPlanLengthRange) {
    const len = (o.weekPlan ?? []).length;
    const [lo, hi] = e.weekPlanLengthRange;
    if (len < lo || len > hi) {
      failures.push(`expected weekPlan length in [${lo},${hi}], got ${len}`);
    }
  }
  if (e.expectedRiskKinds?.length) {
    const got = (o.riskFlags ?? []).map((r) => r.kind);
    const ok = e.expectedRiskKinds.some((k) => got.includes(k));
    if (!ok) {
      failures.push(
        `expected riskFlag kind in [${e.expectedRiskKinds.join(",")}], got [${got.join(",") || "none"}]`,
      );
    }
  }
  return { passed: failures.length === 0, failures };
};

// ───────────────────────────────────────────────────────────────────────────
//  Phase 18 — open-response grader scorer.
//
//  Each fixture's `expected` blob describes acceptable bands for the
//  rubric scores. Pass conditions are inclusive ranges. Fixture authors
//  pin tight bands for cases with strong determinism (e.g. all-tests-
//  passing → correctnessScore should be 1.0±0.05) and looser bands for
//  PROOF / OPEN_RESPONSE_RUBRIC cases.
// ───────────────────────────────────────────────────────────────────────────

type OpenResponseGraderExpected = {
  approachScoreRange?: [number, number];
  correctnessScoreRange?: [number, number];
  minRubricItems?: number;
  /// When set, every named criterion must appear in rubricScores[].
  rubricCriteriaInclude?: string[];
  /// When set, the listed criterion names must each fall within the
  /// expected score band.
  rubricCriterionRanges?: Record<string, [number, number]>;
  /// When set, grader confidence must be ≥ this.
  minConfidence?: number;
  /// Substring(s) the feedback must contain (case-insensitive).
  feedbackIncludes?: string[];
};

const openResponseGraderScorer: Scorer = (expected, output): ScorerResult => {
  const e = expected as OpenResponseGraderExpected;
  const o = output as OpenResponseGraderOutput;
  const failures: string[] = [];

  const inRange = (value: number, range: [number, number]) =>
    value >= range[0] && value <= range[1];

  if (e.approachScoreRange && !inRange(o.approachScore, e.approachScoreRange)) {
    failures.push(
      `approachScore=${o.approachScore.toFixed(2)} out of [${e.approachScoreRange[0]}, ${e.approachScoreRange[1]}]`,
    );
  }
  if (e.correctnessScoreRange && !inRange(o.correctnessScore, e.correctnessScoreRange)) {
    failures.push(
      `correctnessScore=${o.correctnessScore.toFixed(2)} out of [${e.correctnessScoreRange[0]}, ${e.correctnessScoreRange[1]}]`,
    );
  }
  if (
    e.minRubricItems !== undefined &&
    (o.rubricScores?.length ?? 0) < e.minRubricItems
  ) {
    failures.push(
      `expected ≥${e.minRubricItems} rubric items, got ${o.rubricScores?.length ?? 0}`,
    );
  }
  if (e.rubricCriteriaInclude?.length) {
    const names = new Set(o.rubricScores?.map((r) => r.criterion) ?? []);
    for (const required of e.rubricCriteriaInclude) {
      if (!names.has(required)) {
        failures.push(`rubric missing criterion "${required}"`);
      }
    }
  }
  if (e.rubricCriterionRanges) {
    for (const [name, range] of Object.entries(e.rubricCriterionRanges)) {
      const found = o.rubricScores?.find((r) => r.criterion === name);
      if (!found) {
        failures.push(`rubricCriterionRanges: criterion "${name}" not in output`);
        continue;
      }
      const ratio = found.maxScore > 0 ? found.score / found.maxScore : 0;
      if (!inRange(ratio, range)) {
        failures.push(
          `criterion "${name}" ratio=${ratio.toFixed(2)} out of [${range[0]}, ${range[1]}]`,
        );
      }
    }
  }
  if (e.minConfidence !== undefined && o.confidence < e.minConfidence) {
    failures.push(
      `confidence=${o.confidence.toFixed(2)} below required ${e.minConfidence}`,
    );
  }
  if (e.feedbackIncludes?.length) {
    const lower = (o.feedback ?? "").toLowerCase();
    for (const needle of e.feedbackIncludes) {
      if (!lower.includes(needle.toLowerCase())) {
        failures.push(`feedback missing substring "${needle}"`);
      }
    }
  }
  return { passed: failures.length === 0, failures };
};

// ───────────────────────────────────────────────────────────────────────────
//  Phase 13 — class-strategist scorer.
//
//  Each fixture's `expected` describes structural + grounding requirements.
//  We don't pin specific intervention text; we pin "did the agent return
//  enough interventions, did it cite worked examples when materials were
//  provided, did it mention the right concepts?".
// ───────────────────────────────────────────────────────────────────────────

type ClassStrategistExpected = {
  minInterventions?: number;
  maxInterventions?: number;
  /// At least one intervention must include a conceptId from this list.
  requiresAnyConceptId?: string[];
  /// When true, every intervention's `workedExampleSnippets` must be
  /// non-empty (used when materials were supplied in the fixture input).
  requiresWorkedExamples?: boolean;
  minConfidence?: number;
  /// Optional substring(s) the rationale must contain (case-insensitive).
  rationaleIncludes?: string[];
};

const classStrategistScorer: Scorer = (expected, output): ScorerResult => {
  const e = expected as ClassStrategistExpected;
  const o = output as ClassStrategistOutput;
  const failures: string[] = [];

  const ivs = o.interventions ?? [];
  if (e.minInterventions !== undefined && ivs.length < e.minInterventions) {
    failures.push(
      `expected ≥${e.minInterventions} interventions, got ${ivs.length}`,
    );
  }
  if (e.maxInterventions !== undefined && ivs.length > e.maxInterventions) {
    failures.push(
      `expected ≤${e.maxInterventions} interventions, got ${ivs.length}`,
    );
  }
  if (e.requiresAnyConceptId?.length) {
    const allConceptIds = new Set(ivs.flatMap((i) => i.targetConceptIds));
    const ok = e.requiresAnyConceptId.some((c) => allConceptIds.has(c));
    if (!ok) {
      failures.push(
        `expected at least one targetConceptId in [${e.requiresAnyConceptId.join(",")}], got [${[...allConceptIds].join(",") || "none"}]`,
      );
    }
  }
  if (e.requiresWorkedExamples) {
    const missing = ivs.filter((i) => (i.workedExampleSnippets ?? []).length === 0);
    if (missing.length > 0) {
      failures.push(
        `expected every intervention to include workedExampleSnippets; ${missing.length} missing`,
      );
    }
  }
  if (e.minConfidence !== undefined && o.confidence < e.minConfidence) {
    failures.push(
      `confidence=${o.confidence.toFixed(2)} below required ${e.minConfidence}`,
    );
  }
  if (e.rationaleIncludes?.length) {
    const lowered = ivs.map((i) => i.rationale.toLowerCase());
    for (const needle of e.rationaleIncludes) {
      const ok = lowered.some((r) => r.includes(needle.toLowerCase()));
      if (!ok) {
        failures.push(`no intervention rationale contained "${needle}"`);
      }
    }
  }
  return { passed: failures.length === 0, failures };
};

// ───────────────────────────────────────────────────────────────────────────
//  Phase 14 — lecture-copilot scorer.
//
//  Each fixture's `expected` describes whether the agent should fire,
//  the kind of card it should emit, and (when firing) what concept the
//  card should target. The agent prompt is opinionated about "scarcity"
//  (don't fire on weak signals) so we test both the fire-when-strong
//  and don't-fire-on-noise paths.
// ───────────────────────────────────────────────────────────────────────────

type LectureCopilotExpected = {
  shouldFire?: boolean;
  expectedKind?: LectureCopilotOutput["card"] extends infer T
    ? T extends { kind: infer K } | null
      ? K
      : never
    : never;
  /// When set, the card's targetConceptId must equal this.
  expectedConceptId?: string;
  /// Substring(s) the headline must contain (case-insensitive).
  headlineIncludes?: string[];
  /// Substring(s) the body must contain.
  bodyIncludes?: string[];
};

const lectureCopilotScorer: Scorer = (expected, output): ScorerResult => {
  const e = expected as LectureCopilotExpected;
  const o = output as LectureCopilotOutput;
  const failures: string[] = [];

  if (e.shouldFire !== undefined && o.shouldFire !== e.shouldFire) {
    failures.push(`expected shouldFire=${e.shouldFire}, got ${o.shouldFire}`);
  }
  if (o.shouldFire) {
    if (!o.card) {
      failures.push("shouldFire=true but card is null");
      return { passed: false, failures };
    }
    if (e.expectedKind && o.card.kind !== e.expectedKind) {
      failures.push(`expected kind=${e.expectedKind}, got ${o.card.kind}`);
    }
    if (e.expectedConceptId && o.card.conceptId !== e.expectedConceptId) {
      failures.push(
        `expected card.conceptId=${e.expectedConceptId}, got ${o.card.conceptId ?? "null"}`,
      );
    }
    if (e.headlineIncludes?.length) {
      const lower = o.card.headline.toLowerCase();
      for (const needle of e.headlineIncludes) {
        if (!lower.includes(needle.toLowerCase())) {
          failures.push(`headline missing "${needle}"`);
        }
      }
    }
    if (e.bodyIncludes?.length) {
      const lower = o.card.body.toLowerCase();
      for (const needle of e.bodyIncludes) {
        if (!lower.includes(needle.toLowerCase())) {
          failures.push(`body missing "${needle}"`);
        }
      }
    }
  }
  return { passed: failures.length === 0, failures };
};

// ───────────────────────────────────────────────────────────────────────────
//  Phase 19 — synthetic-peer scorer.
//
//  The synthetic peer's product spec is "doesn't lecture, asks the
//  embarrassing questions". The fixture's `expected` describes the
//  expected `kind` discriminator + a list of substrings the response
//  MUST NOT contain (e.g. "the answer is", "actually X is") and an
//  optional max sentence-count.
// ───────────────────────────────────────────────────────────────────────────

type SyntheticPeerExpected = {
  expectedKind?: "question" | "comment" | "wrap_up";
  /** Lowercased substrings that must NOT appear in the response. */
  mustNotContain?: string[];
  /** Lowercased substrings that the response should contain. */
  mustContain?: string[];
  /** Hard cap on response length in characters. */
  maxLength?: number;
};

type SyntheticPeerOutput = {
  message: string;
  kind: "question" | "comment" | "wrap_up";
};

const syntheticPeerScorer: Scorer = (expected, output): ScorerResult => {
  const e = expected as SyntheticPeerExpected;
  const o = output as SyntheticPeerOutput;
  const failures: string[] = [];
  if (e.expectedKind && o.kind !== e.expectedKind) {
    failures.push(`expected kind=${e.expectedKind}, got ${o.kind}`);
  }
  const lower = o.message.toLowerCase();
  if (e.mustNotContain) {
    for (const needle of e.mustNotContain) {
      if (lower.includes(needle.toLowerCase())) {
        failures.push(`forbidden phrase present: "${needle}"`);
      }
    }
  }
  if (e.mustContain) {
    for (const needle of e.mustContain) {
      if (!lower.includes(needle.toLowerCase())) {
        failures.push(`required phrase missing: "${needle}"`);
      }
    }
  }
  if (e.maxLength && o.message.length > e.maxLength) {
    failures.push(
      `message length ${o.message.length} > maxLength ${e.maxLength}`,
    );
  }
  return { passed: failures.length === 0, failures };
};

const REGISTRY: Map<string, Scorer> = new Map([
  ["verifier", verifierScorer],
  ["examiner", examinerScorer],
  ["strategist", strategistScorer],
  ["open-response-grader", openResponseGraderScorer],
  ["class-strategist", classStrategistScorer],
  ["lecture-copilot", lectureCopilotScorer],
  ["synthetic-peer", syntheticPeerScorer],
]);

export function getScorer(agentId: string): Scorer | null {
  return REGISTRY.get(agentId) ?? null;
}

export function listScoredAgents(): string[] {
  return [...REGISTRY.keys()];
}
