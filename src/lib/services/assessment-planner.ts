import type { AssessableUnit, AssessableUnitType } from "@/lib/services/assessable-units";
import type {
  ProfessorGuidance,
  PolicyRules,
} from "@/lib/services/assessment-generation";

// ───────────────────────────────────────────────────────────────────────────
//  assessment-planner.ts
//
//  Deterministic slot allocator for the v2 assessment generation pipeline.
//
//  Given the assessable units extracted from course materials + the
//  professor's wizard inputs (ProfessorGuidance + PolicyRules), this
//  produces a QuestionPlan[] where each slot pins:
//
//    • question type (MC / MS / TF / SA / LA)
//    • difficulty (EASY / MEDIUM / HARD)
//    • cognitive level (Bloom's)
//    • rigor boost
//    • points
//    • source unit
//
//  The planner is mostly deterministic: no LLM calls, no `Date.now`.
//  Ties are broken by `unit.id`. The exception is type/difficulty slot
//  ordering: `nextType` and `nextDifficulty` use weighted-random pulls
//  from the remaining quota so question type and difficulty don't end
//  up correlated (e.g. all MC = easy, all SA = hard). Final by-type
//  and by-difficulty totals still match the quota exactly.
//
//  The per-slot generator downstream then calls the LLM once per slot
//  with a type-specific prompt that treats each slot field as a hard
//  constraint, so the professor's wizard controls finally shape the
//  output instead of being soft nudges.
// ───────────────────────────────────────────────────────────────────────────

// ── Types ──────────────────────────────────────────────────────────────────

export type QuestionTypeKey =
  | "MULTIPLE_CHOICE"
  | "MULTIPLE_SELECT"
  | "TRUE_FALSE"
  | "SHORT_ANSWER"
  | "LONG_ANSWER";

export type Difficulty = "EASY" | "MEDIUM" | "HARD";

export type CognitiveLevel =
  | "RECALL"
  | "UNDERSTAND"
  | "APPLY"
  | "ANALYZE"
  | "EVALUATE"
  | "CREATE";

export type EmphasisArea =
  | "RECALL"
  | "CONCEPTUAL"
  | "APPLICATION"
  | "ANALYSIS"
  | "DIAGNOSTIC";

export type SlotAngle =
  | "primary"
  | "distractor-pivot"
  | "contrast"
  | "application";

export interface QuestionPlan {
  slotId: string;
  order: number;
  type: QuestionTypeKey;
  difficulty: Difficulty;
  cognitiveLevel: CognitiveLevel;
  rigorBoost: 0 | 1 | 2 | 3;
  unit: AssessableUnit;
  points: number;
  requiredTopic?: string;
  isImportantTopic: boolean;
  emphasisArea?: EmphasisArea;
  angle: SlotAngle;
  /** TF only. When false, the generator is told to pin the false option as
   *  correct — half of TF slots pin false to kill the "always-true" bias. */
  pinCorrectBool?: boolean;
  /** True when this slot re-uses a unit already assigned to an earlier slot. */
  isReuse: boolean;
}

export interface PlannerDistribution {
  byType: Record<QuestionTypeKey, number>;
  byDifficulty: Record<Difficulty, number>;
  byTopic: Record<string, number>;
  bloomLadder: Record<CognitiveLevel, number>;
  requiredTopicCoverage: { topic: string; covered: boolean }[];
  excludedTopicHits: string[];
}

export interface AssessmentPlan {
  slots: QuestionPlan[];
  distribution: PlannerDistribution;
  warnings: string[];
  unitShortfall: number;
}

export interface PlanAssessmentInput {
  units: AssessableUnit[];
  guidance: ProfessorGuidance;
  policy: PolicyRules;
  assessmentType: "QUIZ" | "EXAM" | "BENCHMARK";
}

// ── Constants ──────────────────────────────────────────────────────────────

/** Unit→QuestionType compatibility. "Y" means the unit type can seed the
 *  question type in a primary slot. "-" means skip during primary passes
 *  and only fall back to if no compatible unit exists. */
const UNIT_TYPE_COMPATIBILITY: Record<
  AssessableUnitType,
  Record<QuestionTypeKey, boolean>
> = {
  DEFINITION: { MULTIPLE_CHOICE: true, MULTIPLE_SELECT: false, TRUE_FALSE: true, SHORT_ANSWER: true, LONG_ANSWER: false },
  PROCEDURE:  { MULTIPLE_CHOICE: true, MULTIPLE_SELECT: false, TRUE_FALSE: false, SHORT_ANSWER: true, LONG_ANSWER: true },
  FORMULA:    { MULTIPLE_CHOICE: true, MULTIPLE_SELECT: false, TRUE_FALSE: false, SHORT_ANSWER: true, LONG_ANSWER: false },
  CLAIM:      { MULTIPLE_CHOICE: true, MULTIPLE_SELECT: true,  TRUE_FALSE: true,  SHORT_ANSWER: false, LONG_ANSWER: true },
  MECHANISM:  { MULTIPLE_CHOICE: true, MULTIPLE_SELECT: false, TRUE_FALSE: false, SHORT_ANSWER: true, LONG_ANSWER: true },
  CONTRAST:   { MULTIPLE_CHOICE: true, MULTIPLE_SELECT: true,  TRUE_FALSE: false, SHORT_ANSWER: true, LONG_ANSWER: true },
  EXAMPLE:    { MULTIPLE_CHOICE: true, MULTIPLE_SELECT: false, TRUE_FALSE: false, SHORT_ANSWER: true, LONG_ANSWER: true },
};

/** Tie-break order for distributing remainder slots when N doesn't divide
 *  evenly by the number of requested types. MC first because it's the most
 *  reliably-generated type. LA last because it's the most expensive and
 *  highest-variance to grade. */
const TYPE_PREFERENCE: QuestionTypeKey[] = [
  "MULTIPLE_CHOICE",
  "SHORT_ANSWER",
  "MULTIPLE_SELECT",
  "TRUE_FALSE",
  "LONG_ANSWER",
];

const ALL_TYPES: QuestionTypeKey[] = [
  "MULTIPLE_CHOICE",
  "MULTIPLE_SELECT",
  "TRUE_FALSE",
  "SHORT_ANSWER",
  "LONG_ANSWER",
];

const ALL_DIFFICULTIES: Difficulty[] = ["EASY", "MEDIUM", "HARD"];

const ALL_COG_LEVELS: CognitiveLevel[] = [
  "RECALL",
  "UNDERSTAND",
  "APPLY",
  "ANALYZE",
  "EVALUATE",
  "CREATE",
];

const DIFF_RANK: Record<Difficulty, number> = { EASY: 0, MEDIUM: 1, HARD: 2 };

const ANGLE_CYCLE: SlotAngle[] = [
  "primary",
  "distractor-pivot",
  "contrast",
  "application",
];

// ── Entry point ────────────────────────────────────────────────────────────

export function planAssessment(input: PlanAssessmentInput): AssessmentPlan {
  const { units, guidance, policy, assessmentType } = input;
  const N = Math.max(1, Math.floor(guidance.questionCount || 1));

  const excluded = parseTopicList(guidance.excludedTopics);
  const required = parseTopicList(guidance.requiredTopics);
  const important = parseTopicList(guidance.importantTopics);

  // ── Filter + weight pool ──
  const excludedHits: string[] = [];
  const pool: WeightedUnit[] = [];
  for (const u of units) {
    const excludedMatch = excluded.find((t) => unitMatchesTopic(u, t));
    if (excludedMatch) {
      excludedHits.push(`${u.title} (matched exclude: ${excludedMatch})`);
      continue;
    }
    pool.push({
      unit: u,
      weight:
        1 +
        (important.some((t) => unitMatchesTopic(u, t)) ? 0.8 : 0) +
        (required.some((t) => unitMatchesTopic(u, t)) ? 0.4 : 0) +
        u.worthiness * 0.5,
    });
  }

  // Determinism: sort pool by (weight desc, unit.id asc) once. All subsequent
  // picks walk this ordering.
  pool.sort((a, b) => b.weight - a.weight || strcmp(a.unit.id, b.unit.id));

  // ── Compute quotas ──
  const requestedTypes = normalizeQuestionTypes(guidance.questionTypes);
  const typeQuota = computeTypeQuota(N, requestedTypes);
  const diffQuota = computeDifficultyQuota(N, guidance.difficultyDistribution);

  const warnings: string[] = [];

  // ── Build slots ──
  const slots: QuestionPlan[] = [];
  const usedUnitIds = new Set<string>();
  const reuseCount = new Map<string, number>();

  // 1. Reserve one slot per required topic, if possible.
  const requiredCoverage: { topic: string; covered: boolean }[] = [];
  for (const topic of required) {
    if (slots.length >= N) break;
    const candidate = pool.find(
      (p) => !usedUnitIds.has(p.unit.id) && unitMatchesTopic(p.unit, topic)
    );
    if (!candidate) {
      requiredCoverage.push({ topic, covered: false });
      warnings.push(
        `Required topic "${topic}" had no matching unit — no slot reserved for it.`
      );
      continue;
    }
    const wantType = peekType(typeQuota, candidate.unit.type);
    if (!wantType) {
      requiredCoverage.push({ topic, covered: false });
      continue;
    }
    const wantDiff = peekDifficulty(diffQuota);
    const slot = buildSlot({
      order: slots.length,
      unit: candidate.unit,
      type: wantType,
      difficulty: wantDiff,
      guidance,
      isImportant: important.some((t) => unitMatchesTopic(candidate.unit, t)),
      requiredTopic: topic,
      emphasisAreaIndex: slots.length,
      angle: "primary",
      isReuse: false,
    });
    slots.push(slot);
    usedUnitIds.add(candidate.unit.id);
    decType(typeQuota, wantType);
    decDifficulty(diffQuota, wantDiff);
    requiredCoverage.push({ topic, covered: true });
  }

  // 2. Fill the rest in descending weight order, honoring quotas.
  while (slots.length < N) {
    const wantType = nextType(typeQuota);
    const wantDiff = nextDifficulty(diffQuota);
    if (!wantType || !wantDiff) break;

    const pick = pickBestCompatibleUnit(pool, wantType, wantDiff, usedUnitIds);

    if (pick) {
      const slot = buildSlot({
        order: slots.length,
        unit: pick.unit,
        type: wantType,
        difficulty: wantDiff,
        guidance,
        isImportant: important.some((t) => unitMatchesTopic(pick.unit, t)),
        emphasisAreaIndex: slots.length,
        angle: "primary",
        isReuse: false,
      });
      slots.push(slot);
      usedUnitIds.add(pick.unit.id);
      decType(typeQuota, wantType);
      decDifficulty(diffQuota, wantDiff);
      continue;
    }

    // No fresh compatible unit. Try relaxations in order.
    const relaxDiff = pickBestCompatibleUnit(pool, wantType, null, usedUnitIds);
    if (relaxDiff) {
      const slot = buildSlot({
        order: slots.length,
        unit: relaxDiff.unit,
        type: wantType,
        difficulty: wantDiff, // keep quota difficulty
        guidance,
        isImportant: important.some((t) => unitMatchesTopic(relaxDiff.unit, t)),
        emphasisAreaIndex: slots.length,
        angle: "primary",
        isReuse: false,
      });
      slots.push(slot);
      usedUnitIds.add(relaxDiff.unit.id);
      decType(typeQuota, wantType);
      decDifficulty(diffQuota, wantDiff);
      continue;
    }

    const relaxType = pickBestCompatibleUnit(pool, null, wantDiff, usedUnitIds);
    if (relaxType) {
      const slot = buildSlot({
        order: slots.length,
        unit: relaxType.unit,
        type: wantType,
        difficulty: wantDiff,
        guidance,
        isImportant: important.some((t) => unitMatchesTopic(relaxType.unit, t)),
        emphasisAreaIndex: slots.length,
        angle: "primary",
        isReuse: false,
      });
      slots.push(slot);
      usedUnitIds.add(relaxType.unit.id);
      decType(typeQuota, wantType);
      decDifficulty(diffQuota, wantDiff);
      continue;
    }

    // No fresh unit at all — reuse the highest-weighted unit with a new angle.
    const reuseCandidate = pool.find(
      (p) => (reuseCount.get(p.unit.id) ?? 0) < 2
    );
    if (!reuseCandidate) {
      warnings.push(
        `Stopped at ${slots.length}/${N} slots — no more units available to seed questions.`
      );
      break;
    }
    const count = reuseCount.get(reuseCandidate.unit.id) ?? 0;
    reuseCount.set(reuseCandidate.unit.id, count + 1);
    const slot = buildSlot({
      order: slots.length,
      unit: reuseCandidate.unit,
      type: wantType,
      difficulty: wantDiff,
      guidance,
      isImportant: important.some((t) =>
        unitMatchesTopic(reuseCandidate.unit, t)
      ),
      emphasisAreaIndex: slots.length,
      angle: ANGLE_CYCLE[(count + 1) % ANGLE_CYCLE.length],
      isReuse: true,
    });
    slots.push(slot);
    decType(typeQuota, wantType);
    decDifficulty(diffQuota, wantDiff);
  }

  // 3. PROGRESSIVE: sort slots by difficulty ladder after allocation so the
  //    assessment literally walks easy → medium → hard.
  if (guidance.difficultyDistribution === "PROGRESSIVE") {
    slots.sort((a, b) => {
      const d = DIFF_RANK[a.difficulty] - DIFF_RANK[b.difficulty];
      if (d !== 0) return d;
      return a.order - b.order;
    });
    slots.forEach((s, i) => {
      s.order = i;
      s.slotId = buildSlotId(i);
    });
  }

  // 4. Assign pinCorrectBool for half of TF slots to kill "always true" bias.
  //    Deterministic: alternate starting with the first TF slot in order.
  let tfIdx = 0;
  for (const s of slots) {
    if (s.type === "TRUE_FALSE") {
      s.pinCorrectBool = tfIdx % 2 === 0;
      tfIdx++;
    }
  }

  // 5. Benchmark tweak — add a small diagnostic bias: slots whose unit has a
  //    commonMisconception are nudged toward DIAGNOSTIC emphasis. This runs
  //    AFTER emphasis is set so it doesn't disrupt the main cycle for
  //    non-BENCHMARK assessments.
  if (assessmentType === "BENCHMARK") {
    for (const s of slots) {
      if (s.unit.commonMisconception && !s.emphasisArea) {
        s.emphasisArea = "DIAGNOSTIC";
      }
    }
  }

  // Policy overrides: difficultyConstraints free-text currently doesn't
  // change slot picks (it's passed through to the prompt), but if a
  // constraint hint is provided we at least surface it as a warning so
  // the professor notices when slots conflict with it.
  if (policy.difficultyConstraints) {
    warnings.push(
      `Policy difficulty hint present — will be passed to the generator: "${policy.difficultyConstraints.slice(0, 120)}"`
    );
  }

  // ── Distribution summary ──
  const distribution: PlannerDistribution = {
    byType: countByKey(slots, (s) => s.type, ALL_TYPES),
    byDifficulty: countByKey(slots, (s) => s.difficulty, ALL_DIFFICULTIES),
    byTopic: countByTopic(slots),
    bloomLadder: countByKey(slots, (s) => s.cognitiveLevel, ALL_COG_LEVELS),
    requiredTopicCoverage: requiredCoverage,
    excludedTopicHits: excludedHits,
  };

  const unitShortfall = N - slots.length;

  return { slots, distribution, warnings, unitShortfall };
}

// ── Slot builder ───────────────────────────────────────────────────────────

interface BuildSlotArgs {
  order: number;
  unit: AssessableUnit;
  type: QuestionTypeKey;
  difficulty: Difficulty;
  guidance: ProfessorGuidance;
  isImportant: boolean;
  requiredTopic?: string;
  emphasisAreaIndex: number;
  angle: SlotAngle;
  isReuse: boolean;
}

function buildSlot(args: BuildSlotArgs): QuestionPlan {
  const { order, unit, type, difficulty, guidance, isImportant, requiredTopic, emphasisAreaIndex, angle, isReuse } = args;
  const rigorBoost = mapRigorBoost(guidance.rigorLevel);
  const emphasisArea = pickEmphasisArea(
    guidance.emphasisAreas as EmphasisArea[],
    emphasisAreaIndex
  );
  const cognitiveLevel = mapCognitiveLevel(difficulty, emphasisArea);
  const points = computePoints(difficulty, rigorBoost);

  return {
    slotId: buildSlotId(order),
    order,
    type,
    difficulty,
    cognitiveLevel,
    rigorBoost,
    unit,
    points,
    requiredTopic,
    isImportantTopic: isImportant,
    emphasisArea,
    angle,
    isReuse,
  };
}

function buildSlotId(order: number): string {
  return `slot-${String(order).padStart(4, "0")}`;
}

// ── Quota math ─────────────────────────────────────────────────────────────

type TypeQuota = Record<QuestionTypeKey, number>;
type DiffQuota = Record<Difficulty, number>;

function normalizeQuestionTypes(raw: string[] | undefined): QuestionTypeKey[] {
  const list = (raw ?? []).filter((t): t is QuestionTypeKey =>
    (ALL_TYPES as string[]).includes(t)
  );
  return list.length > 0 ? list : ["MULTIPLE_CHOICE"];
}

function computeTypeQuota(N: number, types: QuestionTypeKey[]): TypeQuota {
  const quota: TypeQuota = {
    MULTIPLE_CHOICE: 0,
    MULTIPLE_SELECT: 0,
    TRUE_FALSE: 0,
    SHORT_ANSWER: 0,
    LONG_ANSWER: 0,
  };
  const k = types.length;
  const floor = Math.floor(N / k);
  for (const t of types) quota[t] = floor;
  let remainder = N - floor * k;
  // Distribute remainder along TYPE_PREFERENCE but only to allowed types.
  const preferred = TYPE_PREFERENCE.filter((t) => types.includes(t));
  for (const t of preferred) {
    if (remainder <= 0) break;
    quota[t] += 1;
    remainder -= 1;
  }
  return quota;
}

function computeDifficultyQuota(
  N: number,
  dist: ProfessorGuidance["difficultyDistribution"]
): DiffQuota {
  let easy = 0;
  let hard = 0;
  switch (dist) {
    case "MOSTLY_EASY":
      easy = Math.round(0.7 * N);
      hard = Math.round(0.1 * N);
      break;
    case "MOSTLY_HARD":
      easy = Math.round(0.1 * N);
      hard = Math.round(0.6 * N);
      break;
    case "BALANCED":
    case "PROGRESSIVE":
    default:
      easy = Math.round(0.3 * N);
      hard = Math.round(0.3 * N);
      break;
  }
  // Clamp so easy + hard never exceeds N - 1 (keep at least 1 for medium).
  if (easy + hard > N - 1) {
    const over = easy + hard - (N - 1);
    hard = Math.max(0, hard - over);
  }
  const medium = Math.max(0, N - easy - hard);
  return { EASY: easy, MEDIUM: medium, HARD: hard };
}

/** Pop the next type slot from the quota using a weighted-random pick by
 *  remaining quota. Keeps the final by-type distribution exactly equal to
 *  the quota while decoupling type order from difficulty order — this is
 *  what stops "all MC end up easy, all SA end up hard." Returns null when
 *  the total quota is exhausted. */
function nextType(quota: TypeQuota): QuestionTypeKey | null {
  const available = (Object.entries(quota) as [QuestionTypeKey, number][])
    .filter(([, n]) => n > 0);
  if (available.length === 0) return null;
  const total = available.reduce((s, [, n]) => s + n, 0);
  let r = Math.random() * total;
  for (const [t, n] of available) {
    r -= n;
    if (r < 0) return t;
  }
  return available[available.length - 1][0];
}

/** Peek a type without decrementing, preferring one compatible with the
 *  unit type if possible. Used for required-topic slots where we want the
 *  picked unit to drive the type when both are constrained. Intentionally
 *  deterministic — required-topic slots must be reproducible. */
function peekType(
  quota: TypeQuota,
  unitType: AssessableUnitType
): QuestionTypeKey | null {
  for (const t of TYPE_PREFERENCE) {
    if (quota[t] > 0 && UNIT_TYPE_COMPATIBILITY[unitType]?.[t]) return t;
  }
  // Fall back to any available.
  return nextType(quota);
}

function decType(quota: TypeQuota, t: QuestionTypeKey) {
  if (quota[t] > 0) quota[t] -= 1;
}

/** Weighted-random difficulty pull by remaining quota. Same rationale as
 *  `nextType` — sequential EASY→MEDIUM→HARD scanning correlated difficulty
 *  with type via the lockstep loop. PROGRESSIVE distribution still walks
 *  easy→hard because slots are post-sorted at lines ~351–361. */
function nextDifficulty(quota: DiffQuota): Difficulty | null {
  const available = (Object.entries(quota) as [Difficulty, number][])
    .filter(([, n]) => n > 0);
  if (available.length === 0) return null;
  const total = available.reduce((s, [, n]) => s + n, 0);
  let r = Math.random() * total;
  for (const [d, n] of available) {
    r -= n;
    if (r < 0) return d;
  }
  return available[available.length - 1][0];
}

/** Deterministic peek for required-topic slots. Mirrors the original
 *  EASY → MEDIUM → HARD priority so required topics get reproducible
 *  difficulty. */
function peekDifficulty(quota: DiffQuota): Difficulty {
  if (quota.EASY > 0) return "EASY";
  if (quota.MEDIUM > 0) return "MEDIUM";
  if (quota.HARD > 0) return "HARD";
  return "MEDIUM";
}

function decDifficulty(quota: DiffQuota, d: Difficulty) {
  if (quota[d] > 0) quota[d] -= 1;
}

// ── Unit selection ─────────────────────────────────────────────────────────

interface WeightedUnit {
  unit: AssessableUnit;
  weight: number;
}

function pickBestCompatibleUnit(
  pool: WeightedUnit[],
  type: QuestionTypeKey | null,
  difficulty: Difficulty | null,
  used: Set<string>
): WeightedUnit | null {
  for (const p of pool) {
    if (used.has(p.unit.id)) continue;
    if (type && !UNIT_TYPE_COMPATIBILITY[p.unit.type]?.[type]) continue;
    if (difficulty && p.unit.suggestedDifficulty !== difficulty) continue;
    return p;
  }
  return null;
}

// ── Mapping helpers ────────────────────────────────────────────────────────

function mapRigorBoost(
  rigor: ProfessorGuidance["rigorLevel"]
): 0 | 1 | 2 | 3 {
  switch (rigor) {
    case "LOW":
      return 0;
    case "MEDIUM":
      return 1;
    case "HIGH":
      return 2;
    case "VERY_HIGH":
      return 3;
    default:
      return 1;
  }
}

function pickEmphasisArea(
  areas: EmphasisArea[],
  index: number
): EmphasisArea | undefined {
  if (!areas || areas.length === 0) return undefined;
  return areas[index % areas.length];
}

function mapCognitiveLevel(
  difficulty: Difficulty,
  emphasis?: EmphasisArea
): CognitiveLevel {
  // DIAGNOSTIC always probes misconceptions — it's an analytical act.
  if (emphasis === "DIAGNOSTIC") return "ANALYZE";

  if (emphasis === "RECALL") {
    return difficulty === "HARD" ? "ANALYZE" : "RECALL";
  }
  if (emphasis === "APPLICATION") {
    if (difficulty === "HARD") return "EVALUATE";
    if (difficulty === "MEDIUM") return "APPLY";
    return "UNDERSTAND";
  }
  if (emphasis === "ANALYSIS") {
    if (difficulty === "HARD") return "EVALUATE";
    return "ANALYZE";
  }
  if (emphasis === "CONCEPTUAL") {
    if (difficulty === "HARD") return "EVALUATE";
    if (difficulty === "MEDIUM") return "ANALYZE";
    return "UNDERSTAND";
  }

  // No emphasis: default ladder.
  switch (difficulty) {
    case "EASY":
      return "UNDERSTAND";
    case "MEDIUM":
      return "APPLY";
    case "HARD":
      return "EVALUATE";
  }
}

function computePoints(difficulty: Difficulty, rigorBoost: 0 | 1 | 2 | 3): number {
  const base = difficulty === "EASY" ? 1 : difficulty === "MEDIUM" ? 2 : 3;
  return base + (rigorBoost >= 2 ? 1 : 0);
}

// ── Text helpers ───────────────────────────────────────────────────────────

export function parseTopicList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function unitMatchesTopic(unit: AssessableUnit, topic: string): boolean {
  const needle = topic.toLowerCase().trim();
  if (!needle) return false;
  const haystacks = [unit.topic ?? "", unit.concept ?? "", unit.title]
    .map((s) => s.toLowerCase());
  return haystacks.some(
    (h) => h === needle || h.includes(needle) || needle.includes(h)
  );
}

function strcmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function countByKey<K extends string>(
  slots: QuestionPlan[],
  key: (s: QuestionPlan) => K,
  universe: K[]
): Record<K, number> {
  const out = {} as Record<K, number>;
  for (const k of universe) out[k] = 0;
  for (const s of slots) {
    const k = key(s);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

function countByTopic(slots: QuestionPlan[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of slots) {
    const label = s.unit.topic ?? s.unit.concept ?? s.unit.title;
    out[label] = (out[label] ?? 0) + 1;
  }
  return out;
}
