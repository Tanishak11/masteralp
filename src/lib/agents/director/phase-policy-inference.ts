import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { StateFingerprint } from "./phase-policy";

// ───────────────────────────────────────────────────────────────────────────
//  Phase 12 Pillar 3 — Policy inference engine.
//
//  Loads the active PhasePolicyVersion (60s LRU) and runs a tiny dense
//  network forward pass in pure TypeScript. The trainer side
//  (scripts/jobs/train-phase-policy/train.py) exports weights as JSON in
//  the shape consumed here — no runtime dependency on onnxruntime-node or
//  TensorFlow. Bundle stays under the Vercel hobby-tier ceiling.
//
//  Action space is 3 phases mapped to indices 0..2:
//      0 = "session"
//      1 = "mission"
//      2 = "review"
//
//  Featurization is fixed at 6 normalized scalars derived from the
//  StateFingerprint. The trainer must match this featurization byte-for-
//  byte; train.py imports the same constants from
//  scripts/jobs/train-phase-policy/featurize.json (committed alongside).
//  If featurization changes, bump WEIGHTS_SCHEMA_VERSION and reject any
//  row whose schemaVersion mismatches — guards against an old policy
//  artifact silently running against a new state vector shape.
// ───────────────────────────────────────────────────────────────────────────

export const ACTION_SPACE = ["session", "mission", "review"] as const;
export type PolicyAction = (typeof ACTION_SPACE)[number];

export const INPUT_DIM = 6;
export const OUTPUT_DIM = ACTION_SPACE.length;
export const WEIGHTS_SCHEMA_VERSION = 1;

/**
 * Policy network artifact. The trainer writes this JSON object as the
 * `policyJson` field of a PhasePolicyVersion row. Single hidden layer
 * with ReLU; output logits are softmaxed at inference time.
 */
export type PolicyWeights = {
  schemaVersion: number;
  inputDim: number;
  hiddenDim: number;
  outputDim: number;
  /// W1 has shape [hiddenDim][inputDim].
  W1: number[][];
  b1: number[];
  /// W2 has shape [outputDim][hiddenDim].
  W2: number[][];
  b2: number[];
  /// Free-form metadata for the dashboard / reproducibility.
  meta?: {
    trainedAt?: string;
    framework?: string;
    samplesUsed?: number;
    rewardFunctionVersion?: string;
  };
};

export type PolicyInferenceResult = {
  /// Softmax probabilities aligned to ACTION_SPACE.
  actionProbs: number[];
  /// Argmax action.
  predictedAction: PolicyAction;
  /// Confidence = P(predictedAction).
  confidence: number;
  /// Version number of the policy used (for the row we'll persist).
  policyVersion: number;
};

// ─── Featurization ─────────────────────────────────────────────────────

const HOURS_CAP = 168; // one week
const COUNT_CAP = 10;
const TOUCHED_CAP = 20;

export function featurizeState(fp: StateFingerprint): number[] {
  // 1. recentAccuracy ∈ [0, 1] (null → 0.5 prior)
  const recentAccuracy = fp.recentAccuracy ?? 0.5;
  // 2. consecutiveCorrect, capped + scaled
  const cc = Math.min(COUNT_CAP, fp.consecutiveCorrect) / COUNT_CAP;
  // 3. consecutiveWrong, capped + scaled
  const cw = Math.min(COUNT_CAP, fp.consecutiveWrong) / COUNT_CAP;
  // 4. hours since last session, capped at one week, scaled to [0, 1].
  //    null → 1 (means "no recent activity," far from the model's training data of active students).
  let hoursSinceLast = 1;
  if (fp.lastSessionAt) {
    const ts = Date.parse(fp.lastSessionAt);
    if (Number.isFinite(ts)) {
      const hours = Math.max(0, (Date.now() - ts) / (1000 * 60 * 60));
      hoursSinceLast = Math.min(HOURS_CAP, hours) / HOURS_CAP;
    }
  }
  // 5. has-current-concept indicator (cold start → 0)
  const hasConcept = fp.currentConceptId ? 1 : 0;
  // 6. touchedConceptCount, capped + scaled
  const touched = Math.min(TOUCHED_CAP, fp.touchedConceptCount) / TOUCHED_CAP;
  return [recentAccuracy, cc, cw, hoursSinceLast, hasConcept, touched];
}

// ─── Forward pass ──────────────────────────────────────────────────────

function relu(x: number): number {
  return x > 0 ? x : 0;
}

function softmax(logits: number[]): number[] {
  const max = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  if (sum === 0) return logits.map(() => 1 / logits.length);
  return exps.map((e) => e / sum);
}

function matVec(W: number[][], v: number[]): number[] {
  // W[outDim][inDim] · v[inDim] → [outDim]
  const out = new Array<number>(W.length).fill(0);
  for (let i = 0; i < W.length; i++) {
    let acc = 0;
    const row = W[i];
    for (let j = 0; j < row.length; j++) acc += row[j] * v[j];
    out[i] = acc;
  }
  return out;
}

function addVec(a: number[], b: number[]): number[] {
  return a.map((x, i) => x + b[i]);
}

export function runInference(state: number[], w: PolicyWeights): PolicyInferenceResult {
  const h = addVec(matVec(w.W1, state), w.b1).map(relu);
  const logits = addVec(matVec(w.W2, h), w.b2);
  const probs = softmax(logits);
  let argmax = 0;
  for (let i = 1; i < probs.length; i++) if (probs[i] > probs[argmax]) argmax = i;
  return {
    actionProbs: probs,
    predictedAction: ACTION_SPACE[argmax],
    confidence: probs[argmax],
    policyVersion: 0, // filled in by the cache layer
  };
}

// ─── Active-policy cache ───────────────────────────────────────────────

const TTL_MS = 60_000;

type CacheEntry = {
  at: number;
  loaded: { weights: PolicyWeights; version: number } | null;
};

let cache: CacheEntry | null = null;

export async function getActivePolicy(): Promise<{ weights: PolicyWeights; version: number } | null> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.loaded;

  let loaded: CacheEntry["loaded"] = null;
  try {
    const row = await db.phasePolicyVersion.findFirst({
      where: { promotedAt: { not: null }, retiredAt: null },
      orderBy: { promotedAt: "desc" },
      select: { version: true, policyJson: true },
    });
    if (row) {
      const weights = row.policyJson as unknown as PolicyWeights;
      if (validateWeights(weights)) {
        loaded = { weights, version: row.version };
      } else {
        logger.warn("getActivePolicy: row failed weights validation; ignoring", {
          version: row.version,
        });
      }
    }
  } catch (err) {
    logger.warn("getActivePolicy: DB read failed; falling back to no-policy", {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  cache = { at: Date.now(), loaded };
  return loaded;
}

export function invalidateActivePolicy(): void {
  cache = null;
}

function validateWeights(w: unknown): w is PolicyWeights {
  if (!w || typeof w !== "object") return false;
  const x = w as Partial<PolicyWeights>;
  if (x.schemaVersion !== WEIGHTS_SCHEMA_VERSION) return false;
  if (x.inputDim !== INPUT_DIM) return false;
  if (x.outputDim !== OUTPUT_DIM) return false;
  if (typeof x.hiddenDim !== "number" || x.hiddenDim <= 0) return false;
  if (!Array.isArray(x.W1) || x.W1.length !== x.hiddenDim) return false;
  if (!x.W1.every((row) => Array.isArray(row) && row.length === x.inputDim)) return false;
  if (!Array.isArray(x.b1) || x.b1.length !== x.hiddenDim) return false;
  if (!Array.isArray(x.W2) || x.W2.length !== x.outputDim) return false;
  if (!x.W2.every((row) => Array.isArray(row) && row.length === x.hiddenDim)) return false;
  if (!Array.isArray(x.b2) || x.b2.length !== x.outputDim) return false;
  return true;
}
