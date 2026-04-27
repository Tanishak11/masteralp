import { db } from "@/lib/db";
import type { AgentMemoryType } from "@/generated/prisma/client";
import { invalidatePathPlanCache } from "@/lib/agents/path-planner-runner";

const MAX_CONTENT_CHARS = 280;

/**
 * For global memories (courseId === null) we'd need to invalidate every
 * course-scoped cache for this student. Cheap query, so just do it.
 */
async function invalidateForMemoryWrite(
  studentId: string,
  courseId: string | null,
): Promise<void> {
  if (courseId) {
    await invalidatePathPlanCache(studentId, courseId);
    return;
  }
  const enrollments = await db.enrollment.findMany({
    where: { studentId },
    select: { courseId: true },
  });
  await Promise.all(
    enrollments.map((e) => invalidatePathPlanCache(studentId, e.courseId)),
  );
}

/**
 * Write a new memory entry. Performs a substring-based dedup: if a live
 * memory exists for the same (student, course, type) whose content is a
 * substring of the new content (or vice versa), the existing row is updated
 * (longer wording wins; confidence becomes the max).
 *
 * Substring dedup is intentionally simple for MVP. A future iteration can
 * swap in semantic similarity (embeddings + cosine) without changing callers.
 */
export async function writeMemory(opts: {
  studentId: string;
  courseId: string | null;
  type: AgentMemoryType;
  content: string;
  source: string;
  confidence?: number;
  evidenceEventIds?: string[];
}): Promise<{ id: string; created: boolean }> {
  const content = opts.content.trim().slice(0, MAX_CONTENT_CHARS);
  if (content.length === 0) {
    throw new Error("Memory content is empty");
  }

  const existing = await db.agentMemory.findMany({
    where: {
      studentId: opts.studentId,
      courseId: opts.courseId,
      type: opts.type,
      deletedAt: null,
    },
    select: { id: true, content: true, confidence: true },
  });

  const lower = content.toLowerCase();
  const dup = existing.find(
    (e) =>
      lower.includes(e.content.toLowerCase()) ||
      e.content.toLowerCase().includes(lower),
  );

  if (dup) {
    const winner = content.length >= dup.content.length ? content : dup.content;
    const confidence = Math.max(opts.confidence ?? 0.7, dup.confidence);
    await db.agentMemory.update({
      where: { id: dup.id },
      data: {
        content: winner,
        confidence,
        source: opts.source,
        evidenceEventIds: opts.evidenceEventIds ?? [],
      },
    });
    await invalidateForMemoryWrite(opts.studentId, opts.courseId);
    return { id: dup.id, created: false };
  }

  const created = await db.agentMemory.create({
    data: {
      studentId: opts.studentId,
      courseId: opts.courseId,
      type: opts.type,
      content,
      source: opts.source,
      confidence: opts.confidence ?? 0.7,
      evidenceEventIds: opts.evidenceEventIds ?? [],
    },
    select: { id: true },
  });
  await invalidateForMemoryWrite(opts.studentId, opts.courseId);
  return { id: created.id, created: true };
}

/**
 * Soft-delete a memory entry. Used by the student-facing "What Atlas knows"
 * panel and by agent eviction logic when a memory has been contradicted.
 * The row is preserved so the writer's dedup catches it and we don't
 * immediately re-derive the same fact.
 */
export async function softDeleteMemory(opts: {
  id: string;
  studentId: string;
}): Promise<boolean> {
  const target = await db.agentMemory.findFirst({
    where: { id: opts.id, studentId: opts.studentId, deletedAt: null },
    select: { courseId: true },
  });
  const result = await db.agentMemory.updateMany({
    where: { id: opts.id, studentId: opts.studentId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (result.count > 0 && target) {
    await invalidateForMemoryWrite(opts.studentId, target.courseId);
  }
  return result.count > 0;
}

/**
 * Edit a memory's content. Same studentId guard as soft-delete to prevent
 * cross-account writes.
 */
export async function updateMemoryContent(opts: {
  id: string;
  studentId: string;
  content: string;
}): Promise<boolean> {
  const content = opts.content.trim().slice(0, MAX_CONTENT_CHARS);
  if (content.length === 0) return false;
  const target = await db.agentMemory.findFirst({
    where: { id: opts.id, studentId: opts.studentId, deletedAt: null },
    select: { courseId: true },
  });
  const result = await db.agentMemory.updateMany({
    where: { id: opts.id, studentId: opts.studentId, deletedAt: null },
    data: { content, source: "student-edit" },
  });
  if (result.count > 0 && target) {
    await invalidateForMemoryWrite(opts.studentId, target.courseId);
  }
  return result.count > 0;
}
