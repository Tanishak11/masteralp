import { db } from "@/lib/db";
import { retrieveChunks, type RetrievedChunk } from "@/lib/services/retrieval";

// ───────────────────────────────────────────────────────────────────────────
//  material-grounding.ts
//
//  "Given a topic / concept / weak-area, what specific material sections
//   should power the next piece of generated content?"
//
//  This is the connective tissue between uploaded materials and downstream
//  consumers (assessment generation, study-plan missions, remediation,
//  student explanations). It lets every recommendation be backed by a
//  concrete chunk + section + page, so both professors and students can
//  always answer "why did MasterAlp pick this?".
//
//  The resolver is a multi-pass ranker:
//    1. Exact course-taxonomy link: MaterialTopicEntry with linkSource in
//       (EXACT, MANUAL) whose courseTopicId matches the requested course
//       topic (or name) → pull the chunks that entry claims as provenance.
//    2. Extracted-topic name match: MaterialTopicEntry whose name matches
//       the requested topic (fuzzy, case-insensitive) → pull its chunks.
//    3. Concept name match: MaterialConceptEntry whose name is referenced
//       in the topic description or matches an alias.
//    4. Retrieval v2 fallback: if 1–3 don't produce enough evidence, run
//       the text ranker with topic hints.
//
//  Each returned anchor carries a `matchReason` so the UI can say things
//  like "this page defines the exact concept you missed" rather than a
//  generic "related material".
// ───────────────────────────────────────────────────────────────────────────

export interface MaterialAnchor {
  materialId: string;
  materialTitle: string;
  chunkId: string;
  chunkIndex: number;
  sectionTitle: string | null;
  pageNumber: number | null;
  snippet: string;
  /** 0–1 confidence that this anchor is a good fit for the input topic. */
  confidence: number;
  /** "curriculum-linked", "name match", "text match", etc. */
  matchReason: string;
  /** Provenance of the topic link (EXACT, MANUAL, FUZZY, AI_INFERRED). */
  linkSource?: string;
  /** Owner role ("professor" or "student") — drives the source badge. */
  role: "professor" | "student";
  /** Optional rationale explaining why this anchor is useful for the current
   *  student context ("best for your misconception", "foundational fix"). */
  whyForYou?: string;
  /** If the material has an insight, copy its category/priority through. */
  studyPriority?: string | null;
  materialDifficulty?: string | null;
}

export interface ResolveOptions {
  /** Course the student is in. Topics are filtered to this course first. */
  courseId: string | null;
  /** Users whose materials are readable (the student, plus the course
   *  professors). Omit to fall back to `userId`. */
  allowedUserIds?: string[];
  /** The requesting user. */
  userId: string;
  /** The materialIds to consider. Pass an explicit list when available; the
   *  resolver defaults to "all READY materials the caller can see for this
   *  course" when omitted. */
  materialIds?: string[];
  /** Max anchors per topic. */
  perTopicLimit?: number;
  /** Optional text snippet length (default 240). */
  snippetLength?: number;
  /** When "student", exclude materials whose professor has toggled
   *  `studentUse=false`. Defaults to "professor" so existing professor-side
   *  generators (assessment, syllabus, study-plan preview) still see every
   *  material. Student-facing callers MUST pass "student". */
  audience?: "student" | "professor";
}

export interface TopicResolution {
  topic: string;
  anchors: MaterialAnchor[];
  /** High-level assessment of how well this topic is covered by the
   *  available materials. */
  coverage: "HIGH" | "MEDIUM" | "LOW" | "NONE";
}

// ── Main resolver ──────────────────────────────────────────────────────────

/**
 * Resolve a batch of topic names into concrete material anchors. One call
 * walks all materials once — call this from assessment / study-plan
 * generation instead of looping topic-by-topic, which blows up the DB.
 */
export async function resolveAnchorsForTopics(
  topics: string[],
  opts: ResolveOptions
): Promise<TopicResolution[]> {
  if (topics.length === 0) return [];
  const perTopicLimit = opts.perTopicLimit ?? 3;
  const snippetLen = opts.snippetLength ?? 240;

  // Default: all READY materials the caller can see for the course.
  const audience = opts.audience ?? "professor";
  let materialIds = opts.materialIds ?? [];
  if (materialIds.length === 0 && opts.courseId) {
    const allowedOwners = opts.allowedUserIds ?? [opts.userId];
    const mats = await db.material.findMany({
      where: {
        courseId: opts.courseId,
        userId: { in: allowedOwners },
        processingStatus: "READY",
        ...(audience === "student" ? { studentUse: true } : {}),
      },
      select: { id: true },
    });
    materialIds = mats.map((m) => m.id);
  } else if (materialIds.length > 0 && audience === "student") {
    // Caller passed an explicit materialIds list — still enforce the
    // student-side opt-out so we never ground a student-facing anchor on a
    // material the professor has marked internal-only.
    const allowed = await db.material.findMany({
      where: { id: { in: materialIds }, studentUse: true },
      select: { id: true },
    });
    materialIds = allowed.map((m) => m.id);
  }

  if (materialIds.length === 0) {
    return topics.map((t) => ({ topic: t, anchors: [], coverage: "NONE" as const }));
  }

  // Load the indices we need once ------------------------------------------
  const [materials, topicEntries, conceptEntries, courseTopics] = await Promise.all([
    db.material.findMany({
      where: { id: { in: materialIds } },
      select: {
        id: true,
        title: true,
        userId: true,
        qualityScore: true,
        difficulty: true,
        moduleOrUnit: true,
        courseId: true,
        insight: {
          select: {
            studyPriority: true,
            difficultyLevel: true,
            confidenceScore: true,
          },
        },
      },
    }),
    db.materialTopicEntry.findMany({
      where: { materialId: { in: materialIds } },
      select: {
        id: true,
        materialId: true,
        name: true,
        description: true,
        importance: true,
        sourceChunks: true,
        courseTopicId: true,
        linkSource: true,
        linkConfidence: true,
      },
    }),
    db.materialConceptEntry.findMany({
      where: { materialId: { in: materialIds } },
      select: {
        id: true,
        materialId: true,
        name: true,
        definition: true,
        sourceChunks: true,
        courseConceptId: true,
        linkSource: true,
        linkConfidence: true,
      },
    }),
    opts.courseId
      ? db.topic.findMany({
          where: { courseId: opts.courseId },
          select: { id: true, name: true },
        })
      : Promise.resolve([] as { id: string; name: string }[]),
  ]);

  const materialById = new Map(materials.map((m) => [m.id, m] as const));

  const courseTopicIdByName = new Map(
    courseTopics.map((t) => [t.name.toLowerCase(), t.id] as const)
  );

  // Pull every chunk ID mentioned by topicEntries/conceptEntries once so we
  // can batch-fetch them.
  const requiredChunkIds = new Set<string>();
  for (const te of topicEntries) {
    for (const cid of extractChunkIds(te.sourceChunks)) requiredChunkIds.add(cid);
  }
  for (const ce of conceptEntries) {
    for (const cid of extractChunkIds(ce.sourceChunks)) requiredChunkIds.add(cid);
  }

  const chunkRows = requiredChunkIds.size
    ? await db.materialChunk.findMany({
        where: { id: { in: Array.from(requiredChunkIds) } },
        select: {
          id: true,
          materialId: true,
          text: true,
          chunkIndex: true,
          pageNumber: true,
          sectionTitle: true,
          semanticLabel: true,
        },
      })
    : [];

  const chunkById = new Map(chunkRows.map((c) => [c.id, c] as const));

  // Resolve each topic -----------------------------------------------------
  const results: TopicResolution[] = [];

  for (const topic of topics) {
    const normalized = topic.trim().toLowerCase();
    const targetCourseTopicId = courseTopicIdByName.get(normalized) ?? null;

    const anchors: MaterialAnchor[] = [];
    const seen = new Set<string>(); // dedupe by chunkId

    // Pass 1: curriculum-linked entries (EXACT / MANUAL) --------------------
    for (const te of topicEntries) {
      if (te.linkSource !== "EXACT" && te.linkSource !== "MANUAL") continue;
      if (targetCourseTopicId && te.courseTopicId !== targetCourseTopicId) continue;
      if (!targetCourseTopicId && !nameOverlap(te.name, topic)) continue;

      for (const cid of extractChunkIds(te.sourceChunks)) {
        if (seen.has(cid)) continue;
        const chunk = chunkById.get(cid);
        if (!chunk) continue;
        const mat = materialById.get(chunk.materialId);
        if (!mat) continue;
        seen.add(cid);
        anchors.push(
          buildAnchor(chunk, mat, {
            confidence: (te.linkConfidence ?? 1) * 1.0,
            matchReason: "curriculum-linked to this topic",
            linkSource: te.linkSource,
            importance: te.importance,
            snippetLen,
            userId: opts.userId,
          })
        );
        if (anchors.length >= perTopicLimit * 2) break;
      }
    }

    // Pass 2: extracted-topic name match (any link source) ------------------
    if (anchors.length < perTopicLimit) {
      for (const te of topicEntries) {
        if (!nameOverlap(te.name, topic)) continue;
        for (const cid of extractChunkIds(te.sourceChunks)) {
          if (seen.has(cid)) continue;
          const chunk = chunkById.get(cid);
          if (!chunk) continue;
          const mat = materialById.get(chunk.materialId);
          if (!mat) continue;
          seen.add(cid);
          anchors.push(
            buildAnchor(chunk, mat, {
              confidence: 0.65 + (te.linkConfidence ?? 0) * 0.2,
              matchReason: `extracted topic "${te.name}" in this material`,
              linkSource: te.linkSource,
              importance: te.importance,
              snippetLen,
              userId: opts.userId,
            })
          );
          if (anchors.length >= perTopicLimit * 2) break;
        }
        if (anchors.length >= perTopicLimit * 2) break;
      }
    }

    // Pass 3: concept match ---------------------------------------------------
    if (anchors.length < perTopicLimit) {
      for (const ce of conceptEntries) {
        if (!nameOverlap(ce.name, topic)) continue;
        for (const cid of extractChunkIds(ce.sourceChunks)) {
          if (seen.has(cid)) continue;
          const chunk = chunkById.get(cid);
          if (!chunk) continue;
          const mat = materialById.get(chunk.materialId);
          if (!mat) continue;
          seen.add(cid);
          anchors.push(
            buildAnchor(chunk, mat, {
              confidence: 0.55,
              matchReason: `defines concept "${ce.name}"`,
              linkSource: ce.linkSource,
              snippetLen,
              userId: opts.userId,
            })
          );
          if (anchors.length >= perTopicLimit * 2) break;
        }
        if (anchors.length >= perTopicLimit * 2) break;
      }
    }

    // Pass 4: retrieval v2 fallback on raw text ------------------------------
    if (anchors.length < perTopicLimit) {
      const retrieved = await retrieveChunks({
        materialIds,
        query: topic,
        topicHints: [topic],
        topK: perTopicLimit,
        userId: opts.userId,
        allowedUserIds: opts.allowedUserIds,
        includeUnmatched: false,
        audience,
      });

      for (const rc of retrieved) {
        if (seen.has(rc.id)) continue;
        const mat = materialById.get(rc.materialId);
        if (!mat) continue;
        seen.add(rc.id);
        anchors.push(
          buildAnchorFromRetrieved(rc, mat, { userId: opts.userId, snippetLen })
        );
        if (anchors.length >= perTopicLimit * 2) break;
      }
    }

    anchors.sort((a, b) => b.confidence - a.confidence);
    const top = anchors.slice(0, perTopicLimit);

    results.push({
      topic,
      anchors: top,
      coverage:
        top.length === 0
          ? "NONE"
          : top[0].confidence >= 0.75
            ? "HIGH"
            : top[0].confidence >= 0.5
              ? "MEDIUM"
              : "LOW",
    });
  }

  return results;
}

/**
 * Convenience: resolve a single topic (calls `resolveAnchorsForTopics`).
 */
export async function resolveAnchorsForTopic(
  topic: string,
  opts: ResolveOptions
): Promise<TopicResolution> {
  const [res] = await resolveAnchorsForTopics([topic], opts);
  return res ?? { topic, anchors: [], coverage: "NONE" };
}

// ── Anchor constructors ────────────────────────────────────────────────────

function buildAnchor(
  chunk: {
    id: string;
    materialId: string;
    text: string;
    chunkIndex: number;
    pageNumber: number | null;
    sectionTitle: string | null;
  },
  mat: {
    id: string;
    title: string;
    userId: string;
    qualityScore: number | null;
    difficulty: string | null;
    insight: { studyPriority: string | null; difficultyLevel: string } | null;
  },
  ctx: {
    confidence: number;
    matchReason: string;
    linkSource?: string;
    importance?: string;
    snippetLen: number;
    userId: string;
  }
): MaterialAnchor {
  const snippet = truncate(chunk.text, ctx.snippetLen);
  const quality = mat.qualityScore ?? 0.5;
  const importanceBoost =
    ctx.importance === "HIGH" ? 0.1 : ctx.importance === "LOW" ? -0.05 : 0;
  const finalConfidence = clamp(ctx.confidence * (0.9 + quality * 0.2) + importanceBoost, 0, 1);
  return {
    materialId: chunk.materialId,
    materialTitle: mat.title,
    chunkId: chunk.id,
    chunkIndex: chunk.chunkIndex,
    sectionTitle: chunk.sectionTitle,
    pageNumber: chunk.pageNumber,
    snippet,
    confidence: finalConfidence,
    matchReason: ctx.matchReason,
    linkSource: ctx.linkSource,
    role: mat.userId === ctx.userId ? "student" : "professor",
    studyPriority: mat.insight?.studyPriority ?? null,
    materialDifficulty: mat.difficulty ?? mat.insight?.difficultyLevel ?? null,
  };
}

function buildAnchorFromRetrieved(
  rc: RetrievedChunk,
  mat: {
    id: string;
    title: string;
    userId: string;
    qualityScore: number | null;
    difficulty: string | null;
    insight: { studyPriority: string | null; difficultyLevel: string } | null;
  },
  ctx: { userId: string; snippetLen: number }
): MaterialAnchor {
  const snippet = truncate(rc.text, ctx.snippetLen);
  return {
    materialId: rc.materialId,
    materialTitle: mat.title,
    chunkId: rc.id,
    chunkIndex: rc.chunkIndex,
    sectionTitle: rc.sectionTitle,
    pageNumber: rc.pageNumber,
    snippet,
    confidence: Math.min(0.65, 0.3 + rc.relevanceScore / 20),
    matchReason: rc.matchReasons[0] ?? "text match",
    role: mat.userId === ctx.userId ? "student" : "professor",
    studyPriority: mat.insight?.studyPriority ?? null,
    materialDifficulty: mat.difficulty ?? mat.insight?.difficultyLevel ?? null,
  };
}

// ── Helpers ────────────────────────────────────────────────────────────────

function nameOverlap(a: string, b: string): boolean {
  const la = a.trim().toLowerCase();
  const lb = b.trim().toLowerCase();
  if (!la || !lb) return false;
  if (la === lb) return true;
  if (la.includes(lb) || lb.includes(la)) return true;
  const aTokens = new Set(la.split(/\s+/).filter((t) => t.length > 3));
  const bTokens = new Set(lb.split(/\s+/).filter((t) => t.length > 3));
  if (aTokens.size === 0 || bTokens.size === 0) return false;
  let overlap = 0;
  for (const t of aTokens) if (bTokens.has(t)) overlap++;
  return overlap / Math.min(aTokens.size, bTokens.size) >= 0.5;
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).trimEnd() + "…";
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function extractChunkIds(sourceChunks: unknown): string[] {
  if (!sourceChunks) return [];
  if (Array.isArray(sourceChunks)) {
    const ids: string[] = [];
    for (const item of sourceChunks) {
      if (typeof item === "string") {
        if (/^[a-z0-9]{20,}$/i.test(item)) ids.push(item);
      } else if (item && typeof item === "object" && "id" in item) {
        const rec = item as { id?: unknown };
        if (typeof rec.id === "string") ids.push(rec.id);
      }
    }
    return ids;
  }
  return [];
}

// ── Coverage diagnostic for professor dashboard ─────────────────────────────

export interface TopicCoverageDiagnostic {
  courseId: string;
  totalWeakTopics: number;
  topicsWithAnchors: number;
  uncoveredTopics: string[];
  gapSeverity: "HIGH" | "MEDIUM" | "LOW";
}

/**
 * For a given course, check which course topics have ANY material evidence.
 * Drives the "your course has content gaps in X, Y, Z" professor alert.
 */
export async function computeCourseMaterialCoverage(
  courseId: string
): Promise<TopicCoverageDiagnostic> {
  const [courseTopics, materialTopicsCount] = await Promise.all([
    db.topic.findMany({
      where: { courseId },
      select: { id: true, name: true },
    }),
    db.materialTopicEntry.findMany({
      where: { material: { courseId } },
      select: { courseTopicId: true, name: true },
    }),
  ]);

  const linkedTopicIds = new Set<string>();
  const fuzzyMatchByName = new Map<string, Set<string>>();
  for (const mt of materialTopicsCount) {
    if (mt.courseTopicId) linkedTopicIds.add(mt.courseTopicId);
    const lowered = mt.name.toLowerCase();
    for (const ct of courseTopics) {
      if (nameOverlap(lowered, ct.name)) {
        const set = fuzzyMatchByName.get(ct.id) ?? new Set();
        set.add(mt.name);
        fuzzyMatchByName.set(ct.id, set);
      }
    }
  }

  const coveredIds = new Set([...linkedTopicIds, ...fuzzyMatchByName.keys()]);
  const uncoveredTopics = courseTopics
    .filter((t) => !coveredIds.has(t.id))
    .map((t) => t.name);

  const ratio =
    courseTopics.length > 0 ? coveredIds.size / courseTopics.length : 1;
  const gapSeverity = ratio >= 0.8 ? "LOW" : ratio >= 0.5 ? "MEDIUM" : "HIGH";

  return {
    courseId,
    totalWeakTopics: courseTopics.length,
    topicsWithAnchors: coveredIds.size,
    uncoveredTopics,
    gapSeverity,
  };
}
