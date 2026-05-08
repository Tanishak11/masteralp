/**
 * Phase 20 — token-set Jaccard between two council outputs.
 *
 * The shadow eval uses this as an unsupervised "did the distilled model say
 * roughly the same thing?" signal complementary to the per-agent scorer's
 * pass/fail. Object keys are sorted before stringification so semantically
 * identical JSON shapes produce identical token streams; arrays preserve
 * order because order matters for things like `milestones[]` and
 * `weekPlan[]`.
 */

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => [k, canonicalize(v)] as const);
    const out: Record<string, unknown> = {};
    for (const [k, v] of entries) out[k] = v;
    return out;
  }
  return value;
}

export function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_]+/gu, " ")
      .split(/\s+/)
      .filter((t) => t.length > 0),
  );
}

export function outputAgreement(a: unknown, b: unknown): number {
  const sa = JSON.stringify(canonicalize(a));
  const sb = JSON.stringify(canonicalize(b));
  if (sa === sb) return 1;
  const ta = tokenize(sa);
  const tb = tokenize(sb);
  if (ta.size === 0 && tb.size === 0) return 1;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter += 1;
  const union = ta.size + tb.size - inter;
  return union === 0 ? 0 : inter / union;
}
