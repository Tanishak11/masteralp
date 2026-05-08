import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { extractText, countWords } from "./text-extraction";
import { chunkText } from "./chunking";
import { analyzeMaterial } from "./material-analysis";
import { logEvent } from "./events";

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
]);

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

export function isAllowedMimeType(mimeType: string): boolean {
  return ALLOWED_MIME_TYPES.has(mimeType);
}

export function isAllowedFileSize(size: number): boolean {
  return size <= MAX_FILE_SIZE;
}

export function getFileExtension(mimeType: string): string {
  const map: Record<string, string> = {
    "application/pdf": ".pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "text/plain": ".txt",
    "text/markdown": ".md",
  };
  return map[mimeType] ?? "";
}

export async function processMaterial(materialId: string): Promise<void> {
  const material = await db.material.findUnique({ where: { id: materialId } });
  if (!material) throw new Error("Material not found");

  const job = await db.materialProcessingJob.create({
    data: {
      materialId,
      status: "PROCESSING",
      startedAt: new Date(),
    },
  });

  await db.material.update({
    where: { id: materialId },
    data: { processingStatus: "PROCESSING" },
  });

  try {
    const startTime = Date.now();

    const fileBuffer = await getStorage().read(material.storagePath);
    const result = await extractText(fileBuffer, material.mimeType);
    const wordCount = countWords(result.text);

    if (!result.text || result.text.trim().length < 10) {
      await db.material.update({
        where: { id: materialId },
        data: {
          processingStatus: "FAILED",
          parsingMetadata: { error: "No extractable text found" },
        },
      });
      await db.materialProcessingJob.update({
        where: { id: job.id },
        data: {
          status: "FAILED",
          errorMessage: "No extractable text found. The file may be a scanned image or empty.",
          completedAt: new Date(),
          extractionTime: Date.now() - startTime,
          parserUsed: result.parserUsed,
        },
      });
      return;
    }

    await db.materialChunk.deleteMany({ where: { materialId } });

    const chunks = chunkText(result.text, result.pageCount);
    let totalTokens = 0;

    for (const chunk of chunks) {
      totalTokens += chunk.tokenCount;
      await db.materialChunk.create({
        data: {
          materialId,
          chunkIndex: chunk.index,
          text: chunk.text,
          tokenCount: chunk.tokenCount,
          pageNumber: chunk.pageNumber,
          sectionTitle: chunk.sectionTitle,
          headingPath: chunk.headingPath,
        },
      });
    }

    await db.material.update({
      where: { id: materialId },
      data: {
        processingStatus: "READY",
        extractedText: result.text.slice(0, 100_000),
        pageCount: result.pageCount,
        wordCount,
        parsingMetadata: {
          ...result.metadata,
          parserUsed: result.parserUsed,
          chunkCount: chunks.length,
          totalTokens,
        },
      },
    });

    await db.materialProcessingJob.update({
      where: { id: job.id },
      data: {
        status: "READY",
        parserUsed: result.parserUsed,
        chunksCreated: chunks.length,
        totalTokens,
        extractionTime: Date.now() - startTime,
        completedAt: new Date(),
      },
    });

    analyzeMaterial(materialId).catch((err) => {
      logger.error("AI analysis failed for material", { materialId, error: err instanceof Error ? err.message : String(err) });
    });

    // Phase 24 — fire SYLLABUS_PARSE_COMPLETED on the *first* material
    // in a course to reach READY, so the Bootstrap runner can spin up.
    // Best-effort: a failure here must not block the upload flow.
    if (material.courseId) {
      try {
        const readyCount = await db.material.count({
          where: { courseId: material.courseId, processingStatus: "READY" },
        });
        if (readyCount === 1) {
          await logEvent({
            type: "SYLLABUS_PARSE_COMPLETED",
            userId: material.userId,
            courseId: material.courseId,
            payload: {
              materialId,
              parserUsed: result.parserUsed,
              chunkCount: chunks.length,
            },
          });
        }
      } catch (err) {
        logger.warn("[materials] SYLLABUS_PARSE_COMPLETED emission failed", {
          materialId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown processing error";

    await db.material.update({
      where: { id: materialId },
      data: {
        processingStatus: "FAILED",
        parsingMetadata: { error: message },
      },
    });

    await db.materialProcessingJob.update({
      where: { id: job.id },
      data: {
        status: "FAILED",
        errorMessage: message,
        completedAt: new Date(),
      },
    });
  }
}

export async function deleteMaterial(materialId: string, userId: string): Promise<boolean> {
  const material = await db.material.findFirst({
    where: { id: materialId, userId },
  });
  if (!material) return false;

  try {
    await getStorage().delete(material.storagePath);
  } catch {
    // File may already be deleted
  }

  await db.material.delete({ where: { id: materialId } });
  return true;
}

export async function reprocessMaterial(materialId: string, userId: string): Promise<boolean> {
  const material = await db.material.findFirst({
    where: { id: materialId, userId },
  });
  if (!material) return false;

  await processMaterial(materialId);
  return true;
}

export async function reanalyzeMaterial(materialId: string, userId: string): Promise<boolean> {
  const material = await db.material.findFirst({
    where: { id: materialId, userId, processingStatus: "READY" },
  });
  if (!material) return false;

  analyzeMaterial(materialId).catch((err) => {
    logger.error("Re-analysis failed for material", { materialId, error: err instanceof Error ? err.message : String(err) });
  });
  return true;
}

export async function getMaterialsForUser(
  userId: string,
  options?: {
    folderId?: string | null;
    search?: string;
    status?: string;
    courseId?: string;
    tag?: string;
  }
) {
  const where: Record<string, unknown> = { userId };

  if (options?.folderId !== undefined) {
    where.folderId = options.folderId;
  }
  if (options?.status) {
    where.processingStatus = options.status;
  }
  if (options?.courseId) {
    where.courseId = options.courseId;
  }
  if (options?.tag) {
    where.tags = { array_contains: [options.tag] };
  }
  if (options?.search) {
    where.OR = [
      { title: { contains: options.search, mode: "insensitive" } },
      { originalFileName: { contains: options.search, mode: "insensitive" } },
      { description: { contains: options.search, mode: "insensitive" } },
      { materialTopics: { some: { name: { contains: options.search, mode: "insensitive" } } } },
      { materialConcepts: { some: { name: { contains: options.search, mode: "insensitive" } } } },
    ];
  }

  return db.material.findMany({
    where,
    include: {
      folder: { select: { id: true, name: true, color: true } },
      insight: {
        select: {
          shortSummary: true, confidenceScore: true, difficultyLevel: true,
          contentCategory: true, contentTags: true, studyPriority: true,
          assessmentRelevance: true, estimatedStudyMins: true, learningObjectives: true,
        },
      },
      materialTopics: { select: { name: true, importance: true }, orderBy: { sortOrder: "asc" }, take: 8 },
      materialConcepts: { select: { name: true, category: true }, take: 8 },
      _count: { select: { chunks: true, generatedContents: true, materialTopics: true, materialConcepts: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getMaterialsForCourse(
  courseId: string,
  requestingUserId: string,
  options?: { search?: string; status?: string },
) {
  // 2026-05 audit P0-14: cross-tenant tightening. Same-university
  // verification keeps a stale courseId from leaking material to a
  // user in another university, even if the route forgets to check.
  const requester = await db.user.findUnique({
    where: { id: requestingUserId },
    select: { universityId: true, role: true },
  });
  if (!requester) return [];

  const course = await db.course.findFirst({
    where: { id: courseId },
    select: {
      professorId: true,
      universityId: true,
      enrollments: {
        where: { studentId: requestingUserId },
        select: { id: true },
      },
    },
  });

  if (!course) return [];

  const sameTenant =
    requester.universityId !== null &&
    requester.universityId === course.universityId;
  const isEnrolled = course.enrollments.length > 0;
  const isProfessor = course.professorId === requestingUserId;
  const isTenantAdmin =
    sameTenant &&
    (requester.role === "UNIVERSITY_ADMIN" ||
      requester.role === "MASTERALP_STAFF");

  if (!isEnrolled && !isProfessor && !isTenantAdmin) return [];

  const where: Record<string, unknown> = {
    courseId,
    userId: course.professorId,
  };

  if (options?.status) {
    where.processingStatus = options.status;
  }
  if (options?.search) {
    where.OR = [
      { title: { contains: options.search, mode: "insensitive" } },
      { originalFileName: { contains: options.search, mode: "insensitive" } },
    ];
  }

  return db.material.findMany({
    where,
    include: {
      folder: { select: { id: true, name: true, color: true } },
      user: { select: { name: true, role: true } },
      insight: {
        select: {
          shortSummary: true, confidenceScore: true, difficultyLevel: true,
          contentCategory: true, contentTags: true, studyPriority: true,
          assessmentRelevance: true, estimatedStudyMins: true, learningObjectives: true,
        },
      },
      materialTopics: { select: { name: true, importance: true }, orderBy: { sortOrder: "asc" }, take: 8 },
      materialConcepts: { select: { name: true, category: true }, take: 8 },
      _count: { select: { chunks: true, generatedContents: true, materialTopics: true, materialConcepts: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getMaterialDetail(materialId: string, userId: string, allowCourseAccess = false) {
  const material = await db.material.findFirst({
    where: { id: materialId },
    include: {
      folder: { select: { id: true, name: true, color: true } },
      user: { select: { id: true, name: true, role: true } },
      chunks: {
        orderBy: { chunkIndex: "asc" },
        select: {
          id: true,
          chunkIndex: true,
          text: true,
          tokenCount: true,
          pageNumber: true,
          sectionTitle: true,
        },
      },
      processingJobs: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      generatedContents: {
        include: {
          generatedContent: {
            select: { id: true, type: true, title: true, createdAt: true },
          },
        },
        orderBy: { generatedContent: { createdAt: "desc" } },
        take: 10,
      },
      insight: true,
      materialTopics: { orderBy: { sortOrder: "asc" } },
      materialConcepts: true,
      _count: { select: { chunks: true, generatedContents: true, materialTopics: true, materialConcepts: true } },
    },
  });

  if (!material) return null;

  if (material.userId === userId) return material;

  if (allowCourseAccess && material.courseId) {
    const course = await db.course.findFirst({
      where: { id: material.courseId },
      select: { professorId: true, enrollments: { where: { studentId: userId }, select: { id: true } } },
    });
    if (course && (course.professorId === userId || course.enrollments.length > 0)) {
      return material;
    }
  }

  return null;
}
