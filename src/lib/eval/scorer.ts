import type {
  ExaminerOutput,
  StrategistOutput,
  VerifierOutput,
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

const REGISTRY: Map<string, Scorer> = new Map([
  ["verifier", verifierScorer],
  ["examiner", examinerScorer],
  ["strategist", strategistScorer],
]);

export function getScorer(agentId: string): Scorer | null {
  return REGISTRY.get(agentId) ?? null;
}

export function listScoredAgents(): string[] {
  return [...REGISTRY.keys()];
}
