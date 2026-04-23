import { db } from "@/lib/db";

// ── Types ──

export interface MaterialExploreResult {
  materials: ExploreItem[];
  facets: ExploreFacets;
  totalCount: number;
}

export interface ExploreItem {
  id: string;
  title: string;
  description: string | null;
  materialType: string;
  mimeType: string;
  fileSize: number;
  difficulty: string | null;
  estimatedStudyMins: number | null;
  qualityScore: number | null;
  moduleOrUnit: string | null;
  chapterRef: string | null;
  recommendedUses: string[];
  processingStatus: string;
  analysisStatus: string;
  createdAt: Date;
  courseId: string | null;
  owner: { name: string; role: string } | null;
  insight: {
    shortSummary: string;
    confidenceScore: number;
    difficultyLevel: string;
    contentCategory: string | null;
    contentTags: string[];
    studyPriority: string | null;
    assessmentRelevance: { examLikelihood: string } | null;
    estimatedStudyMins: number | null;
    learningObjectives: string[];
  } | null;
  topics: { name: string; importance: string }[];
  concepts: { name: string; category: string | null }[];
  folder: { name: string; color: string | null } | null;
  _count: { chunks: number; generatedContents: number };
  relevanceScore?: number;
  /** Whether student-side AI may retrieve this material. Shown as an
   *  indicator on the professor materials card. */
  studentUse: boolean;
}

export interface ExploreFacets {
  topics: { name: string; count: number }[];
  concepts: { name: string; count: number }[];
  difficulties: { level: string; count: number }[];
  materialTypes: { type: string; count: number }[];
  modules: { name: string; count: number }[];
  categories: { name: string; count: number }[];
  recommendedUses: { use: string; count: number }[];
}

export interface ExploreOptions {
  topic?: string;
  concept?: string;
  difficulty?: string;
  materialType?: string;
  module?: string;
  category?: string;
  recommendedUse?: string;
  search?: string;
  courseId?: string;
  /** Restrict to materials with `courseId = null` ("General" scope). */
  generalOnly?: boolean;
  assessmentRelevance?: string;
  sortBy?: "relevance" | "difficulty" | "studyTime" | "quality" | "recent";
  limit?: number;
  offset?: number;
}

// ── Content-Intelligent Browsing ──

export async function exploreMaterials(
  userId: string,
  role: string,
  options: ExploreOptions = {}
): Promise<MaterialExploreResult> {
  const limit = Math.min(options.limit ?? 50, 100);
  const offset = options.offset ?? 0;

  const accessibleMaterialIds = await getAccessibleMaterialIds(userId, role, options.courseId);

  // PREVIOUSLY this filter REQUIRED processingStatus=READY AND
  // analysisStatus=COMPLETED, which meant any material that was still
  // processing or whose analysis had failed was INVISIBLE. The symptom
  // was "I uploaded a material, it never shows up." The fix: show all
  // materials the professor owns, regardless of pipeline status. The UI
  // already renders per-material badges for PROCESSING / FAILED /
  // ANALYZING, so there's no value in hiding them at the data layer.
  const where: Record<string, unknown> = {
    id: { in: accessibleMaterialIds },
  };

  if (options.difficulty) where.difficulty = options.difficulty;
  if (options.materialType) where.materialType = options.materialType;
  if (options.module) where.moduleOrUnit = { contains: options.module, mode: "insensitive" };
  if (options.courseId) where.courseId = options.courseId;
  if (options.generalOnly) where.courseId = null;

  if (options.search) {
    where.OR = [
      { title: { contains: options.search, mode: "insensitive" } },
      { description: { contains: options.search, mode: "insensitive" } },
      { moduleOrUnit: { contains: options.search, mode: "insensitive" } },
      { materialTopics: { some: { name: { contains: options.search, mode: "insensitive" } } } },
      { materialConcepts: { some: { name: { contains: options.search, mode: "insensitive" } } } },
    ];
  }

  if (options.topic) {
    where.materialTopics = { some: { name: { equals: options.topic, mode: "insensitive" } } };
  }

  if (options.concept) {
    where.materialConcepts = { some: { name: { equals: options.concept, mode: "insensitive" } } };
  }

  if (options.category) {
    where.insight = { contentCategory: { equals: options.category, mode: "insensitive" } };
  }

  const orderBy = getOrderBy(options.sortBy);

  const [materials, totalCount] = await Promise.all([
    db.material.findMany({
      where,
      include: {
        user: { select: { name: true, role: true } },
        insight: {
          select: {
            shortSummary: true, confidenceScore: true, difficultyLevel: true,
            contentCategory: true, contentTags: true, studyPriority: true,
            assessmentRelevance: true, estimatedStudyMins: true, learningObjectives: true,
          },
        },
        materialTopics: { select: { name: true, importance: true }, orderBy: { sortOrder: "asc" }, take: 10 },
        materialConcepts: { select: { name: true, category: true }, take: 10 },
        folder: { select: { name: true, color: true } },
        _count: { select: { chunks: true, generatedContents: true } },
      },
      orderBy,
      take: limit,
      skip: offset,
    }),
    db.material.count({ where }),
  ]);

  const facets = await computeFacets(accessibleMaterialIds);

  const items: ExploreItem[] = materials.map((m) => ({
    id: m.id,
    title: m.title,
    description: m.description,
    materialType: m.materialType,
    mimeType: m.mimeType,
    fileSize: m.fileSize,
    difficulty: m.difficulty,
    estimatedStudyMins: m.estimatedStudyMins,
    qualityScore: m.qualityScore,
    moduleOrUnit: m.moduleOrUnit,
    chapterRef: m.chapterRef,
    recommendedUses: (m.recommendedUses as string[]) ?? [],
    processingStatus: m.processingStatus,
    analysisStatus: m.analysisStatus,
    createdAt: m.createdAt,
    courseId: m.courseId,
    owner: m.user ? { name: m.user.name, role: m.user.role } : null,
    insight: m.insight ? {
      shortSummary: m.insight.shortSummary,
      confidenceScore: m.insight.confidenceScore,
      difficultyLevel: m.insight.difficultyLevel,
      contentCategory: m.insight.contentCategory,
      contentTags: (m.insight.contentTags as string[]) ?? [],
      studyPriority: m.insight.studyPriority,
      assessmentRelevance: m.insight.assessmentRelevance as { examLikelihood: string } | null,
      estimatedStudyMins: m.insight.estimatedStudyMins,
      learningObjectives: (m.insight.learningObjectives as string[]) ?? [],
    } : null,
    topics: m.materialTopics,
    concepts: m.materialConcepts,
    folder: m.folder,
    _count: m._count,
    studentUse: m.studentUse,
  }));

  if (options.recommendedUse) {
    const filtered = items.filter((m) => m.recommendedUses.includes(options.recommendedUse!));
    return { materials: filtered, facets, totalCount: filtered.length };
  }

  if (options.assessmentRelevance) {
    const filtered = items.filter((m) => {
      const rel = m.insight?.assessmentRelevance as { examLikelihood?: string } | null;
      return rel?.examLikelihood === options.assessmentRelevance;
    });
    return { materials: filtered, facets, totalCount: filtered.length };
  }

  return { materials: items, facets, totalCount };
}

// ── Student Recommendations ──

export async function getStudentRecommendations(
  studentId: string,
  courseId?: string
): Promise<{
  weakTopicMaterials: ExploreItem[];
  preAssessmentMaterials: ExploreItem[];
  remediationMaterials: ExploreItem[];
  recentlyRelevant: ExploreItem[];
}> {
  const enrollments = await db.enrollment.findMany({
    where: { studentId, ...(courseId ? { courseId } : {}) },
    select: { courseId: true, course: { select: { professorId: true } } },
  });

  if (enrollments.length === 0) {
    return { weakTopicMaterials: [], preAssessmentMaterials: [], remediationMaterials: [], recentlyRelevant: [] };
  }

  const courseIds = enrollments.map((e) => e.courseId);
  const professorIds = [...new Set(enrollments.map((e) => e.course.professorId))];

  const [weakTopics, upcomingAssessments] = await Promise.all([
    db.topicReadiness.findMany({
      where: {
        studentId,
        courseId: { in: courseIds },
        readinessScore: { lt: 0.5 },
      },
      select: { topicName: true, readinessScore: true, courseId: true },
      orderBy: { readinessScore: "asc" },
      take: 10,
    }),
    db.assessment.findMany({
      where: {
        courseId: { in: courseIds },
        status: "PUBLISHED",
        closesAt: { gt: new Date() },
      },
      include: {
        questions: {
          include: {
            topics: { include: { topic: { select: { name: true } } } },
          },
        },
      },
      take: 5,
    }),
  ]);

  const allMaterials = await db.material.findMany({
    where: {
      OR: [
        { userId: studentId, processingStatus: "READY", analysisStatus: "COMPLETED" },
        { userId: { in: professorIds }, courseId: { in: courseIds }, processingStatus: "READY", analysisStatus: "COMPLETED" },
      ],
    },
    include: {
      user: { select: { name: true, role: true } },
      insight: {
        select: {
          shortSummary: true, confidenceScore: true, difficultyLevel: true,
          contentCategory: true, contentTags: true, studyPriority: true,
          assessmentRelevance: true, estimatedStudyMins: true, learningObjectives: true,
        },
      },
      materialTopics: { select: { name: true, importance: true }, orderBy: { sortOrder: "asc" }, take: 10 },
      materialConcepts: { select: { name: true, category: true }, take: 10 },
      folder: { select: { name: true, color: true } },
      _count: { select: { chunks: true, generatedContents: true } },
    },
  });

  const toExploreItem = (m: typeof allMaterials[0], relevance?: number): ExploreItem => ({
    id: m.id,
    title: m.title,
    description: m.description,
    materialType: m.materialType,
    mimeType: m.mimeType,
    fileSize: m.fileSize,
    difficulty: m.difficulty,
    estimatedStudyMins: m.estimatedStudyMins,
    qualityScore: m.qualityScore,
    moduleOrUnit: m.moduleOrUnit,
    chapterRef: m.chapterRef,
    recommendedUses: (m.recommendedUses as string[]) ?? [],
    processingStatus: m.processingStatus,
    analysisStatus: m.analysisStatus,
    createdAt: m.createdAt,
    courseId: m.courseId,
    owner: m.user ? { name: m.user.name, role: m.user.role } : null,
    insight: m.insight ? {
      shortSummary: m.insight.shortSummary,
      confidenceScore: m.insight.confidenceScore,
      difficultyLevel: m.insight.difficultyLevel,
      contentCategory: m.insight.contentCategory,
      contentTags: (m.insight.contentTags as string[]) ?? [],
      studyPriority: m.insight.studyPriority,
      assessmentRelevance: m.insight.assessmentRelevance as { examLikelihood: string } | null,
      estimatedStudyMins: m.insight.estimatedStudyMins,
      learningObjectives: (m.insight.learningObjectives as string[]) ?? [],
    } : null,
    topics: m.materialTopics,
    concepts: m.materialConcepts,
    folder: m.folder,
    _count: m._count,
    studentUse: m.studentUse,
    relevanceScore: relevance,
  });

  // Weak-topic materials: match materials whose topics overlap with student's weak topics
  const weakTopicNames = weakTopics.map((wt) => wt.topicName.toLowerCase());
  const weakTopicMaterials = allMaterials
    .map((m) => {
      const topicNames = m.materialTopics.map((t) => t.name.toLowerCase());
      const overlap = topicNames.filter((t) => weakTopicNames.some((wt) => t.includes(wt) || wt.includes(t))).length;
      return { material: m, overlap };
    })
    .filter((x) => x.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, 8)
    .map((x) => toExploreItem(x.material, x.overlap));

  // Pre-assessment materials: match materials to upcoming assessment topics
  const assessmentTopicNames = new Set<string>();
  for (const assessment of upcomingAssessments) {
    for (const q of assessment.questions) {
      for (const qt of q.topics) {
        assessmentTopicNames.add(qt.topic.name.toLowerCase());
      }
    }
  }
  const preAssessmentMaterials = allMaterials
    .map((m) => {
      const topicNames = m.materialTopics.map((t) => t.name.toLowerCase());
      const overlap = topicNames.filter((t) => [...assessmentTopicNames].some((at) => t.includes(at) || at.includes(t))).length;
      const hasHighExamRelevance = (m.insight?.assessmentRelevance as { examLikelihood?: string } | null)?.examLikelihood === "HIGH";
      return { material: m, score: overlap + (hasHighExamRelevance ? 2 : 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((x) => toExploreItem(x.material, x.score));

  // Remediation materials: materials with REMEDIATION recommended use
  const remediationMaterials = allMaterials
    .filter((m) => {
      const uses = (m.recommendedUses as string[]) ?? [];
      return uses.includes("REMEDIATION") || uses.includes("FOUNDATIONAL");
    })
    .slice(0, 8)
    .map((m) => toExploreItem(m));

  // Recently relevant: recently uploaded/analyzed materials in enrolled courses
  const recentlyRelevant = allMaterials
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 6)
    .map((m) => toExploreItem(m));

  return { weakTopicMaterials, preAssessmentMaterials, remediationMaterials, recentlyRelevant };
}

// ── Professor Coverage Analysis ──

export async function getCourseCoverageAnalysis(courseId: string, professorId: string) {
  const [courseTopics, courseConcepts, materials] = await Promise.all([
    db.topic.findMany({ where: { courseId }, select: { id: true, name: true } }),
    db.concept.findMany({ where: { courseId }, select: { id: true, name: true } }),
    db.material.findMany({
      where: { courseId, userId: professorId, processingStatus: "READY", analysisStatus: "COMPLETED" },
      include: {
        materialTopics: { select: { name: true, courseTopicId: true } },
        materialConcepts: { select: { name: true, courseConceptId: true } },
        insight: { select: { difficultyLevel: true, contentCategory: true } },
      },
    }),
  ]);

  const coveredTopicIds = new Set<string>();
  const coveredConceptIds = new Set<string>();
  const topicMaterialCount = new Map<string, number>();
  const conceptMaterialCount = new Map<string, number>();

  for (const mat of materials) {
    for (const mt of mat.materialTopics) {
      if (mt.courseTopicId) {
        coveredTopicIds.add(mt.courseTopicId);
        topicMaterialCount.set(mt.courseTopicId, (topicMaterialCount.get(mt.courseTopicId) ?? 0) + 1);
      }
    }
    for (const mc of mat.materialConcepts) {
      if (mc.courseConceptId) {
        coveredConceptIds.add(mc.courseConceptId);
        conceptMaterialCount.set(mc.courseConceptId, (conceptMaterialCount.get(mc.courseConceptId) ?? 0) + 1);
      }
    }
  }

  const uncoveredTopics = courseTopics.filter((t) => !coveredTopicIds.has(t.id));
  const uncoveredConcepts = courseConcepts.filter((c) => !coveredConceptIds.has(c.id));

  const topicCoverage = courseTopics.map((t) => ({
    id: t.id,
    name: t.name,
    materialCount: topicMaterialCount.get(t.id) ?? 0,
    covered: coveredTopicIds.has(t.id),
  }));

  const conceptCoverage = courseConcepts.map((c) => ({
    id: c.id,
    name: c.name,
    materialCount: conceptMaterialCount.get(c.id) ?? 0,
    covered: coveredConceptIds.has(c.id),
  }));

  const coverageScore = courseTopics.length > 0
    ? coveredTopicIds.size / courseTopics.length
    : 0;

  return {
    coverageScore,
    totalTopics: courseTopics.length,
    coveredTopics: coveredTopicIds.size,
    totalConcepts: courseConcepts.length,
    coveredConcepts: coveredConceptIds.size,
    uncoveredTopics,
    uncoveredConcepts,
    topicCoverage,
    conceptCoverage,
    materialCount: materials.length,
  };
}

// ── Helpers ──

async function getAccessibleMaterialIds(userId: string, role: string, courseId?: string): Promise<string[]> {
  if (role === "PROFESSOR" || role === "TEACHING_ASSISTANT" || role === "UNIVERSITY_ADMIN") {
    const where: Record<string, unknown> = { userId };
    if (courseId) where.courseId = courseId;
    const materials = await db.material.findMany({ where, select: { id: true } });
    return materials.map((m) => m.id);
  }

  const enrollments = await db.enrollment.findMany({
    where: { studentId: userId, ...(courseId ? { courseId } : {}) },
    select: { courseId: true, course: { select: { professorId: true } } },
  });

  const courseIds = enrollments.map((e) => e.courseId);
  const professorIds = [...new Set(enrollments.map((e) => e.course.professorId))];

  // Students only see professor materials that the professor has opted-in
  // for student-side use. Their own uploads stay visible regardless of the
  // flag (not that the browse surface exposes them after this refactor, but
  // back-end callers that still use this helper behave sensibly).
  const materials = await db.material.findMany({
    where: {
      OR: [
        { userId },
        {
          userId: { in: professorIds },
          courseId: { in: courseIds },
          studentUse: true,
        },
      ],
    },
    select: { id: true },
  });
  return materials.map((m) => m.id);
}

function getOrderBy(sortBy?: string): Record<string, unknown>[] {
  switch (sortBy) {
    case "difficulty":
      return [{ difficulty: { sort: "asc", nulls: "last" } }];
    case "studyTime":
      return [{ estimatedStudyMins: { sort: "asc", nulls: "last" } }];
    case "quality":
      return [{ qualityScore: { sort: "desc", nulls: "last" } }];
    case "recent":
      return [{ createdAt: "desc" }];
    default:
      return [{ qualityScore: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }];
  }
}

async function computeFacets(materialIds: string[]): Promise<ExploreFacets> {
  if (materialIds.length === 0) {
    return { topics: [], concepts: [], difficulties: [], materialTypes: [], modules: [], categories: [], recommendedUses: [] };
  }

  const [topics, concepts, materials] = await Promise.all([
    db.materialTopicEntry.groupBy({
      by: ["name"],
      where: { materialId: { in: materialIds } },
      _count: true,
      orderBy: { _count: { name: "desc" } },
      take: 30,
    }),
    db.materialConceptEntry.groupBy({
      by: ["name"],
      where: { materialId: { in: materialIds } },
      _count: true,
      orderBy: { _count: { name: "desc" } },
      take: 30,
    }),
    db.material.findMany({
      where: { id: { in: materialIds }, processingStatus: "READY" },
      select: {
        difficulty: true,
        materialType: true,
        moduleOrUnit: true,
        recommendedUses: true,
        insight: { select: { contentCategory: true } },
      },
    }),
  ]);

  const difficultyMap = new Map<string, number>();
  const typeMap = new Map<string, number>();
  const moduleMap = new Map<string, number>();
  const categoryMap = new Map<string, number>();
  const useMap = new Map<string, number>();

  for (const m of materials) {
    if (m.difficulty) difficultyMap.set(m.difficulty, (difficultyMap.get(m.difficulty) ?? 0) + 1);
    typeMap.set(m.materialType, (typeMap.get(m.materialType) ?? 0) + 1);
    if (m.moduleOrUnit) moduleMap.set(m.moduleOrUnit, (moduleMap.get(m.moduleOrUnit) ?? 0) + 1);
    if (m.insight?.contentCategory) categoryMap.set(m.insight.contentCategory, (categoryMap.get(m.insight.contentCategory) ?? 0) + 1);
    const uses = (m.recommendedUses as string[]) ?? [];
    for (const u of uses) useMap.set(u, (useMap.get(u) ?? 0) + 1);
  }

  return {
    topics: topics.map((t) => ({ name: t.name, count: t._count })),
    concepts: concepts.map((c) => ({ name: c.name, count: c._count })),
    difficulties: [...difficultyMap.entries()].map(([level, count]) => ({ level, count })).sort((a, b) => b.count - a.count),
    materialTypes: [...typeMap.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    modules: [...moduleMap.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    categories: [...categoryMap.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    recommendedUses: [...useMap.entries()].map(([use, count]) => ({ use, count })).sort((a, b) => b.count - a.count),
  };
}
