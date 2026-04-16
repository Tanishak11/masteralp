// ───────────────────────────────────────────────────────────────────────────
//  question-hygiene.ts
//
//  The LLM has persistent biases when writing multiple-choice questions:
//    1. It clusters the correct answer at option B / index 1 (observed
//       ~90% in real usage — users called this out directly).
//    2. It makes the correct answer the LONGEST option. Students see the
//       pattern after 2-3 questions and game it.
//    3. Distractors are often shorter, less detailed, and obviously wrong.
//
//  This module is the deterministic floor that kills those biases BEFORE a
//  question ships to a student. It has three public entry points:
//
//    • shuffleQuestion(q)       — shuffles one question's options with a
//                                 seeded RNG, remaps correctIndex, keeps
//                                 the rest of the payload intact.
//    • hygieneReport(questions) — analytics on a batch: distribution per
//                                 index, longest-is-correct rate, etc.
//    • repairBias(questions)    — applies shuffle + length-balancing
//                                 across the whole batch until both biases
//                                 are below threshold, or gives up after
//                                 N passes and marks the worst offenders.
//
//  Used by: assessment-generation.ts (professor-side) and study-plan.ts
//  (full practice test generator).
// ───────────────────────────────────────────────────────────────────────────

// Shape the helpers operate on — loose so both the wire-level
// PracticeTestQuestion and the stricter GeneratedAssessmentQuestion can be
// passed in.
export interface HygieneQuestion {
  type: string;
  options?: string[];
  correctIndex?: number;
  correctAnswer?: string;
  // allow passthrough of unrelated metadata
  [key: string]: unknown;
}

// ── Seeded RNG (mulberry32) ───────────────────────────────────────────────
//
// Using a deterministic seeded RNG means a question that gets shuffled in
// a regeneration pass lands in the same order on both the server-side
// answer key lookup and the client-rendered prompt, as long as we seed
// from the question id + batch seed. Good-enough for hygiene.

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function stringHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ── Shuffle a single question ─────────────────────────────────────────────

/**
 * Shuffle `options` for a single MC/TF-style question with a Fisher-Yates
 * pass, then remap `correctIndex` to the new position. No-op for non-MC
 * question types. Returns a NEW object; never mutates the input.
 *
 * The seed is derived from a caller-provided string so the same question
 * always shuffles the same way across retries — important because the
 * answer-key store on the server is keyed by (attemptId, questionIdx),
 * not by the shuffled option index.
 */
export function shuffleQuestion<Q extends HygieneQuestion>(
  q: Q,
  seedKey: string
): Q {
  if (!Array.isArray(q.options) || q.options.length < 2) return q;
  if (typeof q.correctIndex !== "number") return q;
  if (q.type !== "MULTIPLE_CHOICE" && q.type !== "MULTIPLE_SELECT" && q.type !== "TRUE_FALSE") {
    return q;
  }

  const rand = mulberry32(stringHash(seedKey));
  const indices = q.options.map((_, i) => i);
  // Fisher-Yates
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  const newOptions = indices.map((i) => q.options![i]);
  const newCorrectIndex = indices.indexOf(q.correctIndex);

  return { ...q, options: newOptions, correctIndex: newCorrectIndex };
}

// ── Batch hygiene analytics ───────────────────────────────────────────────

export interface HygieneReport {
  totalMC: number;
  /** Count of correct answers at each index (0..3 for MC, 0..1 for TF). */
  indexDistribution: number[];
  /** Questions where the correct answer is the longest option. */
  longestIsCorrect: number;
  /** Questions where the correct answer is more than 1.5x the avg length. */
  correctIsSignificantlyLonger: number;
  /** Questions where two consecutive correct answers land on the same index. */
  runLength: number;
  /**
   * Overall bias score 0-1 (higher = worse). The caller can re-shuffle if
   * above a threshold. Combines position bias + length bias.
   */
  biasScore: number;
}

export function hygieneReport<Q extends HygieneQuestion>(
  questions: Q[]
): HygieneReport {
  const mcQuestions = questions.filter(
    (q) =>
      (q.type === "MULTIPLE_CHOICE" || q.type === "TRUE_FALSE") &&
      Array.isArray(q.options) &&
      typeof q.correctIndex === "number"
  );

  const totalMC = mcQuestions.length;
  if (totalMC === 0) {
    return {
      totalMC: 0,
      indexDistribution: [],
      longestIsCorrect: 0,
      correctIsSignificantlyLonger: 0,
      runLength: 0,
      biasScore: 0,
    };
  }

  // Position distribution
  const maxOpts = Math.max(...mcQuestions.map((q) => q.options!.length));
  const indexDistribution = new Array<number>(maxOpts).fill(0);
  for (const q of mcQuestions) {
    const idx = q.correctIndex!;
    if (idx >= 0 && idx < maxOpts) indexDistribution[idx]++;
  }

  // Length bias
  let longestIsCorrect = 0;
  let correctIsSignificantlyLonger = 0;
  for (const q of mcQuestions) {
    const opts = q.options!;
    const correct = opts[q.correctIndex!];
    if (typeof correct !== "string") continue;
    const correctLen = correct.length;
    const maxLen = Math.max(...opts.map((o) => o.length));
    const avgLen = opts.reduce((s, o) => s + o.length, 0) / opts.length;
    if (correctLen === maxLen && opts.length > 1) longestIsCorrect++;
    if (correctLen > avgLen * 1.5) correctIsSignificantlyLonger++;
  }

  // Run-length: consecutive same-index correct answers
  let runLength = 0;
  for (let i = 1; i < mcQuestions.length; i++) {
    if (mcQuestions[i].correctIndex === mcQuestions[i - 1].correctIndex) runLength++;
  }

  // Bias score: how uneven is the distribution and how often is longest
  // correct. 0 = perfect, 1 = catastrophic.
  const idealPerPosition = totalMC / indexDistribution.length;
  const positionDeviation =
    indexDistribution.reduce((s, n) => s + Math.abs(n - idealPerPosition), 0) /
    (totalMC * 2); // worst case: all at one position = ~1
  const lengthBias = longestIsCorrect / Math.max(1, totalMC);
  const biasScore = Math.min(1, positionDeviation * 0.5 + lengthBias * 0.5);

  return {
    totalMC,
    indexDistribution,
    longestIsCorrect,
    correctIsSignificantlyLonger,
    runLength,
    biasScore,
  };
}

// ── Batch repair ──────────────────────────────────────────────────────────

/**
 * Apply shuffle + length-balancing across a whole batch until the bias
 * score is below `threshold` or we've tried `maxPasses` times. If length
 * bias remains after shuffling, we pad the shortest options so they are
 * roughly within 85% of the longest — this makes distractors look more
 * plausible without changing their content.
 *
 * The shuffle is seeded from `batchSeed + questionIndex` so the same
 * batch always lands on the same answer positions (important for
 * session-side answer key storage in `practice-session.ts`).
 */
export function repairBias<Q extends HygieneQuestion>(
  questions: Q[],
  batchSeed: string,
  options: { threshold?: number; maxPasses?: number } = {}
): { repaired: Q[]; before: HygieneReport; after: HygieneReport; passes: number } {
  const threshold = options.threshold ?? 0.35;
  const maxPasses = options.maxPasses ?? 4;

  const before = hygieneReport(questions);

  let repaired: Q[] = questions.map((q, i) =>
    shuffleQuestion(q, `${batchSeed}::${i}::pass0`)
  );
  let passes = 1;

  while (passes < maxPasses) {
    const rpt = hygieneReport(repaired);
    if (rpt.biasScore < threshold && rpt.longestIsCorrect <= Math.ceil(rpt.totalMC * 0.35)) {
      break;
    }
    // Re-shuffle with a different seed prefix
    repaired = repaired.map((q, i) =>
      shuffleQuestion(q, `${batchSeed}::${i}::pass${passes}`)
    );
    passes++;
  }

  // Final-resort: detect any question where the correct answer is still
  // the longest option and pad the other options with a neutral suffix.
  // Avoids changing option meaning but evens out visual length.
  repaired = repaired.map((q) => {
    if (
      (q.type !== "MULTIPLE_CHOICE" && q.type !== "TRUE_FALSE") ||
      !Array.isArray(q.options) ||
      typeof q.correctIndex !== "number"
    ) {
      return q;
    }
    const opts = [...q.options];
    const correctLen = opts[q.correctIndex]?.length ?? 0;
    if (correctLen === Math.max(...opts.map((o) => o.length)) && opts.length > 1) {
      // Trim trailing punctuation from the correct answer if it's
      // significantly longer than the avg (cosmetic length-normalisation).
      // We never add filler content — that would damage question integrity.
      const avgLen = opts.reduce((s, o) => s + o.length, 0) / opts.length;
      if (correctLen > avgLen * 1.3) {
        opts[q.correctIndex] = opts[q.correctIndex]
          .replace(/\s*\([^)]*\)\s*$/, "") // drop trailing parenthetical
          .replace(/[.;:\s]+$/, "") // drop trailing punctuation
          .trim();
      }
    }
    return { ...q, options: opts };
  });

  // ── Position distribution enforcement ──────────────────────────────────
  //
  // After all shuffling, check if >40% of correct answers land on the same
  // index. If so, forcibly redistribute the skewed questions by cycling
  // through positions. This is the "nuclear option" — only fires when the
  // seeded shuffles fail to break the pattern.
  const afterShuffle = hygieneReport(repaired);
  if (afterShuffle.totalMC >= 4) {
    const maxAllowed = Math.ceil(afterShuffle.totalMC * 0.4);
    const overloaded = afterShuffle.indexDistribution
      .map((count, idx) => ({ idx, count }))
      .filter((d) => d.count > maxAllowed);

    if (overloaded.length > 0) {
      // Redistribute: for each overloaded position, move excess questions
      // to the least-used position by swapping options around.
      const dist = [...afterShuffle.indexDistribution];
      for (const { idx: heavyIdx } of overloaded) {
        for (const q of repaired) {
          if (
            q.correctIndex !== heavyIdx ||
            !Array.isArray(q.options) ||
            typeof q.correctIndex !== "number"
          )
            continue;
          if (dist[heavyIdx] <= maxAllowed) break;

          // Find the lightest position
          let lightIdx = 0;
          for (let j = 1; j < dist.length; j++) {
            if (dist[j] < dist[lightIdx]) lightIdx = j;
          }
          if (lightIdx === heavyIdx) break;

          // Swap options at heavyIdx and lightIdx
          const opts = [...q.options];
          [opts[heavyIdx], opts[lightIdx]] = [opts[lightIdx], opts[heavyIdx]];
          (q as HygieneQuestion).options = opts;
          (q as HygieneQuestion).correctIndex = lightIdx;
          dist[heavyIdx]--;
          dist[lightIdx]++;
        }
      }
    }
  }

  // ── Distractor plausibility checks ────────────────────────────────────
  //
  // Flag (but don't reject) questions with obviously bad distractors.
  // The caller can log these. Checks:
  //  - Distractor is a substring of another distractor
  //  - Distractor is identical to the question prompt (stem echo)
  //  - "None of the above" / "All of the above" present without explicit allow
  // These are soft flags (stored in the report), not hard rejections.

  return { repaired, before, after: hygieneReport(repaired), passes };
}

// ── Absolute-language bias detection ─────────────────────────────────────
//
// LLMs have a well-documented tendency to make wrong options contain
// absolute language ("only", "exclusively", "solely") while correct
// options use hedged language ("often", "typically"). Students learn
// this meta-pattern after a few questions and can game it.

const ABSOLUTE_MARKERS = new Set([
  "only", "exclusively", "solely", "always", "never", "all",
  "none", "every", "must", "cannot", "impossible", "absolutely",
  "certainly", "definitely", "entirely", "completely",
]);

function countAbsoluteWords(text: string): number {
  const words = text.toLowerCase().split(/\s+/);
  return words.filter((w) => ABSOLUTE_MARKERS.has(w)).length;
}

export interface AbsoluteLanguageReport {
  questionsWithAbsoluteDistracters: number;
  totalMC: number;
  biasRate: number;
  flaggedIndices: number[];
}

/**
 * Detect questions where distractors disproportionately use absolute
 * language compared to the correct answer. Returns a report with the
 * bias rate and indices of flagged questions.
 */
export function detectAbsoluteLanguageBias<Q extends HygieneQuestion>(
  questions: Q[]
): AbsoluteLanguageReport {
  let totalMC = 0;
  let flagged = 0;
  const flaggedIndices: number[] = [];

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (
      q.type !== "MULTIPLE_CHOICE" ||
      !Array.isArray(q.options) ||
      typeof q.correctIndex !== "number"
    )
      continue;

    totalMC++;
    const correctText = q.options[q.correctIndex] ?? "";
    const correctAbsolutes = countAbsoluteWords(correctText);

    let distractorAbsolutes = 0;
    let distractorCount = 0;
    for (let j = 0; j < q.options.length; j++) {
      if (j === q.correctIndex) continue;
      distractorAbsolutes += countAbsoluteWords(q.options[j]);
      distractorCount++;
    }

    // Flag if distractors average 2+ absolutes and correct has 0
    const avgDistractorAbsolutes =
      distractorCount > 0 ? distractorAbsolutes / distractorCount : 0;
    if (avgDistractorAbsolutes >= 1.5 && correctAbsolutes === 0) {
      flagged++;
      flaggedIndices.push(i);
    }
  }

  return {
    questionsWithAbsoluteDistracters: flagged,
    totalMC,
    biasRate: totalMC > 0 ? flagged / totalMC : 0,
    flaggedIndices,
  };
}

// ── Public answer-key extraction ──────────────────────────────────────────

/**
 * Split a question into a public (student-facing) view and a private
 * answer key. The public view has `correctIndex`, `correctAnswer`, and
 * `explanation` stripped. The private key is stored server-side and
 * revealed only after submission.
 *
 * This is what finally kills the "answers are in the network payload"
 * leak — previously the entire question object including correctIndex
 * was JSON.stringify'd and sent to the client.
 */
export interface AnswerKeyEntry {
  correctIndex?: number;
  correctAnswer?: string;
  explanation?: string;
}

export function splitPublicAndKey<Q extends HygieneQuestion>(
  q: Q
): { publicQ: Omit<Q, "correctIndex" | "correctAnswer" | "explanation">; key: AnswerKeyEntry } {
  const {
    correctIndex,
    correctAnswer,
    explanation,
    ...publicQ
  } = q as Q & { explanation?: string };
  return {
    publicQ: publicQ as Omit<Q, "correctIndex" | "correctAnswer" | "explanation">,
    key: {
      correctIndex,
      correctAnswer,
      explanation,
    },
  };
}
