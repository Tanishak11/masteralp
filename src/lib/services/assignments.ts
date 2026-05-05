import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import {
  isAllowedMimeType,
  isAllowedFileSize,
  processMaterial,
} from "@/lib/services/materials";
import { APPROVED_ONLY } from "@/lib/enrollment-filters";
import {
  AssignmentStatus,
  AssignmentMode,
  GroupCreationMode,
  AssignmentSubmissionStatus,
} from "@/generated/prisma/enums";
import type {
  AssignmentSummary,
  AssignmentDetailForStudent,
  AssignmentBreakdown,
  AssignmentBreakdownState,
  AssignmentGroupSummary,
  SubmissionSummary,
} from "@/lib/types/assignments";

// ── Permission helpers ──────────────────────────────────────────────────

async function assertProfessorOwnsCourse(courseId: string, userId: string) {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) throw new AssignmentError("Course not found", 404);
  if (course.professorId !== userId) {
    throw new AssignmentError("Forbidden", 403);
  }
}

async function assertStudentEnrolled(courseId: string, userId: string) {
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: userId } },
    select: { id: true, status: true },
  });
  if (!enrollment || enrollment.status !== "APPROVED") {
    throw new AssignmentError("Not enrolled in this course", 403);
  }
}

async function assertProfessorOwnsAssignment(
  assignmentId: string,
  userId: string
) {
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: {
      id: true,
      courseId: true,
      course: { select: { professorId: true } },
    },
  });
  if (!a) throw new AssignmentError("Assignment not found", 404);
  if (a.course.professorId !== userId) {
    throw new AssignmentError("Forbidden", 403);
  }
  return { courseId: a.courseId };
}

export class AssignmentError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = "AssignmentError";
  }
}

// ── Helper: AI breakdown selector for the student-facing detail view ────

function pickBreakdown(
  insight: {
    shortSummary: string;
    detailedSummary: string;
    keyTakeaways: unknown;
    topicsJson: unknown;
    likelyTestablePoints: unknown;
    learningObjectives: unknown;
    difficultyLevel: string;
    estimatedStudyMins: number | null;
  } | null,
  material: {
    processingStatus: string;
    analysisStatus: string;
  } | null
): AssignmentBreakdown {
  if (!material) {
    return emptyBreakdown("NONE");
  }
  if (
    material.processingStatus === "FAILED" ||
    material.analysisStatus === "FAILED"
  ) {
    return {
      ...emptyBreakdown("FAILED"),
      failureNote:
        "We couldn't analyze the instructions file — see the professor's typed instructions below.",
    };
  }
  if (!insight) {
    return emptyBreakdown("PROCESSING");
  }
  return {
    state: "READY",
    shortSummary: insight.shortSummary,
    detailedSummary: insight.detailedSummary,
    keyTakeaways: jsonArrayOfStrings(insight.keyTakeaways),
    topics: jsonTopics(insight.topicsJson),
    learningObjectives: jsonArrayOfStrings(insight.learningObjectives),
    likelyTestablePoints: jsonArrayOfStrings(insight.likelyTestablePoints),
    difficultyLevel: insight.difficultyLevel ?? null,
    estimatedStudyMins: insight.estimatedStudyMins ?? null,
    failureNote: null,
  };
}

function emptyBreakdown(state: AssignmentBreakdownState): AssignmentBreakdown {
  return {
    state,
    shortSummary: null,
    detailedSummary: null,
    keyTakeaways: [],
    topics: [],
    learningObjectives: [],
    likelyTestablePoints: [],
    difficultyLevel: null,
    estimatedStudyMins: null,
    failureNote: null,
  };
}

function jsonArrayOfStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

function jsonTopics(value: unknown): { name: string; importance?: string }[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (v): v is { name: string; importance?: string } =>
        v !== null && typeof v === "object" && typeof (v as { name?: unknown }).name === "string"
    )
    .map((v) => ({
      name: v.name,
      importance: typeof v.importance === "string" ? v.importance : undefined,
    }));
}

function previewFor(
  insightShort: string | null,
  instructionsText: string
): string {
  if (insightShort && insightShort.length > 0) {
    return insightShort.length > 220
      ? insightShort.slice(0, 217) + "..."
      : insightShort;
  }
  const trimmed = instructionsText.trim();
  if (trimmed.length === 0) return "";
  return trimmed.length > 220 ? trimmed.slice(0, 217) + "..." : trimmed;
}

// ── Assignment CRUD (professor) ─────────────────────────────────────────

export interface CreateAssignmentInput {
  title: string;
  instructionsText?: string;
  dueAt?: Date | null;
  mode?: AssignmentMode;
  groupCreationMode?: GroupCreationMode | null;
  maxGroupSize?: number | null;
}

export async function createAssignment(
  courseId: string,
  professorId: string,
  input: CreateAssignmentInput
) {
  await assertProfessorOwnsCourse(courseId, professorId);
  if (!input.title || input.title.trim().length === 0) {
    throw new AssignmentError("Title is required", 400);
  }
  const mode = input.mode ?? AssignmentMode.GROUP;
  const groupCreationMode =
    mode === AssignmentMode.GROUP
      ? input.groupCreationMode ?? GroupCreationMode.PROFESSOR_CREATED
      : null;
  return db.assignment.create({
    data: {
      courseId,
      title: input.title.trim(),
      instructionsText: input.instructionsText ?? "",
      dueAt: input.dueAt ?? null,
      mode,
      groupCreationMode,
      maxGroupSize:
        mode === AssignmentMode.GROUP ? input.maxGroupSize ?? 6 : null,
    },
  });
}

export interface UpdateAssignmentInput {
  title?: string;
  instructionsText?: string;
  dueAt?: Date | null;
  status?: AssignmentStatus;
  mode?: AssignmentMode;
  groupCreationMode?: GroupCreationMode | null;
  maxGroupSize?: number | null;
  submissionsLocked?: boolean;
  chatEnabled?: boolean;
  instructionMaterialVisibleToStudents?: boolean;
}

export async function updateAssignment(
  assignmentId: string,
  professorId: string,
  input: UpdateAssignmentInput
) {
  await assertProfessorOwnsAssignment(assignmentId, professorId);
  const update: Record<string, unknown> = {};
  if (input.title !== undefined) {
    if (input.title.trim().length === 0) {
      throw new AssignmentError("Title cannot be empty", 400);
    }
    update.title = input.title.trim();
  }
  if (input.instructionsText !== undefined)
    update.instructionsText = input.instructionsText;
  if (input.dueAt !== undefined) update.dueAt = input.dueAt;
  if (input.status !== undefined) {
    update.status = input.status;
  }
  if (input.mode !== undefined) {
    update.mode = input.mode;
    if (input.mode === AssignmentMode.INDIVIDUAL) {
      update.groupCreationMode = null;
    } else if (input.groupCreationMode === undefined) {
      // switching to GROUP without explicit mode — default to PROFESSOR_CREATED
      update.groupCreationMode = GroupCreationMode.PROFESSOR_CREATED;
    }
  }
  if (input.groupCreationMode !== undefined) {
    update.groupCreationMode = input.groupCreationMode;
  }
  if (input.maxGroupSize !== undefined) update.maxGroupSize = input.maxGroupSize;
  if (input.submissionsLocked !== undefined)
    update.submissionsLocked = input.submissionsLocked;
  if (input.chatEnabled !== undefined) update.chatEnabled = input.chatEnabled;
  if (input.instructionMaterialVisibleToStudents !== undefined)
    update.instructionMaterialVisibleToStudents =
      input.instructionMaterialVisibleToStudents;

  return db.assignment.update({
    where: { id: assignmentId },
    data: update,
  });
}

export async function deleteAssignment(
  assignmentId: string,
  professorId: string
) {
  await assertProfessorOwnsAssignment(assignmentId, professorId);
  await db.assignment.delete({ where: { id: assignmentId } });
}

// ── Assignment listing ──────────────────────────────────────────────────

export async function listAssignmentsForProfessor(
  courseId: string,
  professorId: string
): Promise<AssignmentSummary[]> {
  await assertProfessorOwnsCourse(courseId, professorId);
  const rows = await db.assignment.findMany({
    where: { courseId },
    orderBy: { createdAt: "desc" },
    include: {
      instructionsMaterial: { select: { insight: { select: { shortSummary: true } } } },
      _count: { select: { submissions: true, groups: true } },
    },
  });
  return rows.map((a) => ({
    id: a.id,
    title: a.title,
    status: a.status,
    mode: a.mode,
    groupCreationMode: a.groupCreationMode,
    dueAt: a.dueAt?.toISOString() ?? null,
    submissionsLocked: a.submissionsLocked,
    chatEnabled: a.chatEnabled,
    preview: previewFor(
      a.instructionsMaterial?.insight?.shortSummary ?? null,
      a.instructionsText
    ),
    submissionCount: a._count.submissions,
    groupCount: a._count.groups,
  }));
}

export async function listAssignmentsForStudent(
  courseId: string,
  studentId: string
): Promise<AssignmentSummary[]> {
  await assertStudentEnrolled(courseId, studentId);
  const rows = await db.assignment.findMany({
    where: { courseId, status: AssignmentStatus.PUBLISHED },
    orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
    include: {
      instructionsMaterial: {
        select: { insight: { select: { shortSummary: true } } },
      },
      _count: { select: { submissions: true, groups: true } },
    },
  });
  return rows.map((a) => ({
    id: a.id,
    title: a.title,
    status: a.status,
    mode: a.mode,
    groupCreationMode: a.groupCreationMode,
    dueAt: a.dueAt?.toISOString() ?? null,
    submissionsLocked: a.submissionsLocked,
    chatEnabled: a.chatEnabled,
    preview: previewFor(
      a.instructionsMaterial?.insight?.shortSummary ?? null,
      a.instructionsText
    ),
    submissionCount: a._count.submissions,
    groupCount: a._count.groups,
  }));
}

// ── Assignment detail (student) ─────────────────────────────────────────

export async function getAssignmentDetailForStudent(
  assignmentId: string,
  studentId: string
): Promise<AssignmentDetailForStudent> {
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      instructionsMaterial: {
        select: {
          id: true,
          title: true,
          originalFileName: true,
          mimeType: true,
          storagePath: true,
          processingStatus: true,
          analysisStatus: true,
          insight: {
            select: {
              shortSummary: true,
              detailedSummary: true,
              keyTakeaways: true,
              topicsJson: true,
              likelyTestablePoints: true,
              learningObjectives: true,
              difficultyLevel: true,
              estimatedStudyMins: true,
            },
          },
        },
      },
    },
  });
  if (!a) throw new AssignmentError("Assignment not found", 404);
  await assertStudentEnrolled(a.courseId, studentId);
  if (a.status !== AssignmentStatus.PUBLISHED) {
    throw new AssignmentError("Assignment not found", 404);
  }

  const breakdown = pickBreakdown(
    a.instructionsMaterial?.insight ?? null,
    a.instructionsMaterial
      ? {
          processingStatus: a.instructionsMaterial.processingStatus,
          analysisStatus: a.instructionsMaterial.analysisStatus,
        }
      : null
  );

  let instructionsFile: AssignmentDetailForStudent["instructionsFile"] = null;
  if (a.instructionMaterialVisibleToStudents && a.instructionsMaterial) {
    instructionsFile = {
      id: a.instructionsMaterial.id,
      title: a.instructionsMaterial.title,
      originalFileName: a.instructionsMaterial.originalFileName,
      mimeType: a.instructionsMaterial.mimeType,
      downloadUrl: await getStorage().getSignedUrl(
        a.instructionsMaterial.storagePath,
        3600
      ),
    };
  }

  return {
    id: a.id,
    courseId: a.courseId,
    title: a.title,
    instructionsText: a.instructionsText,
    instructionsFile,
    breakdown,
    status: a.status,
    mode: a.mode,
    groupCreationMode: a.groupCreationMode,
    maxGroupSize: a.maxGroupSize,
    dueAt: a.dueAt?.toISOString() ?? null,
    submissionsLocked: a.submissionsLocked,
    chatEnabled: a.chatEnabled,
  };
}

// ── Instructions PDF upload ─────────────────────────────────────────────

export async function uploadInstructionsFile(
  assignmentId: string,
  professorId: string,
  file: File
) {
  const { courseId } = await assertProfessorOwnsAssignment(
    assignmentId,
    professorId
  );
  if (!isAllowedMimeType(file.type)) {
    throw new AssignmentError(
      "Unsupported file type. Use PDF, DOCX, TXT, or Markdown.",
      400
    );
  }
  if (!isAllowedFileSize(file.size)) {
    throw new AssignmentError("File exceeds 50MB limit", 400);
  }

  const safeFileName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const relativePath = `assignments/${assignmentId}/instructions/${safeFileName}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  await getStorage().save(relativePath, buffer, file.type);

  // Replace any prior instructions material for this assignment.
  const existing = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: { instructionsMaterialId: true },
  });

  const titleFromName = file.name
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]/g, " ");

  const material = await db.material.create({
    data: {
      userId: professorId,
      courseId,
      title: titleFromName,
      originalFileName: file.name,
      mimeType: file.type,
      fileSize: file.size,
      storagePath: relativePath,
      processingStatus: "PENDING",
      // Excluded from student tutor by default — assignment chat scopes
      // explicitly when needed.
      studentUse: false,
    },
  });

  await db.assignment.update({
    where: { id: assignmentId },
    data: { instructionsMaterialId: material.id },
  });

  if (existing?.instructionsMaterialId) {
    // best-effort cleanup of the old material
    try {
      const oldMat = await db.material.findUnique({
        where: { id: existing.instructionsMaterialId },
        select: { id: true, storagePath: true },
      });
      if (oldMat) {
        await getStorage().delete(oldMat.storagePath).catch(() => {});
        await db.material.delete({ where: { id: oldMat.id } });
      }
    } catch (err) {
      logger.warn("[assignments] failed to clean prior instructions material", {
        assignmentId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Fire-and-forget — same pattern as /api/materials/upload.
  processMaterial(material.id).catch((err) => {
    logger.error("Background processing failed for assignment instructions", {
      materialId: material.id,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  return { materialId: material.id };
}

export async function deleteInstructionsFile(
  assignmentId: string,
  professorId: string
) {
  await assertProfessorOwnsAssignment(assignmentId, professorId);
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: { instructionsMaterialId: true },
  });
  if (!a?.instructionsMaterialId) return;
  const mat = await db.material.findUnique({
    where: { id: a.instructionsMaterialId },
    select: { storagePath: true },
  });
  await db.assignment.update({
    where: { id: assignmentId },
    data: { instructionsMaterialId: null },
  });
  if (mat) {
    await getStorage().delete(mat.storagePath).catch(() => {});
    await db.material.delete({ where: { id: a.instructionsMaterialId } });
  }
}

// ── Groups ──────────────────────────────────────────────────────────────

function generateJoinCode(): string {
  // 6 chars, no ambiguous 0/O/1/I.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export async function listGroupsForProfessor(
  assignmentId: string,
  professorId: string
): Promise<AssignmentGroupSummary[]> {
  await assertProfessorOwnsAssignment(assignmentId, professorId);
  const groups = await db.assignmentGroup.findMany({
    where: { assignmentId },
    orderBy: { createdAt: "asc" },
    include: {
      members: {
        include: { student: { select: { id: true, name: true, email: true } } },
      },
      submission: { select: { id: true } },
    },
  });
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    joinCode: g.joinCode,
    memberCount: g.members.length,
    members: g.members.map((m) => ({
      id: m.student.id,
      name: m.student.name,
      email: m.student.email,
    })),
    hasSubmission: g.submission !== null,
  }));
}

export async function professorCreateGroup(
  assignmentId: string,
  professorId: string,
  name: string,
  studentIds: string[]
) {
  await assertProfessorOwnsAssignment(assignmentId, professorId);
  if (!name.trim()) {
    throw new AssignmentError("Group name is required", 400);
  }
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: { mode: true, groupCreationMode: true, maxGroupSize: true, courseId: true },
  });
  if (!a || a.mode !== AssignmentMode.GROUP) {
    throw new AssignmentError("Assignment is not a group assignment", 400);
  }
  if (a.maxGroupSize && studentIds.length > a.maxGroupSize) {
    throw new AssignmentError(
      `Group size exceeds limit of ${a.maxGroupSize}`,
      400
    );
  }

  // Validate all students are enrolled in the course.
  const enrolled = await db.enrollment.findMany({
    where: { courseId: a.courseId, studentId: { in: studentIds }, ...APPROVED_ONLY },
    select: { studentId: true },
  });
  if (enrolled.length !== studentIds.length) {
    throw new AssignmentError(
      "One or more students are not enrolled in this course",
      400
    );
  }

  // Ensure none are already in another group for this assignment.
  await assertNoExistingMembership(assignmentId, studentIds);

  return db.assignmentGroup.create({
    data: {
      assignmentId,
      name: name.trim(),
      joinCode:
        a.groupCreationMode === GroupCreationMode.SELF_ASSIGN
          ? generateJoinCode()
          : null,
      members: {
        create: studentIds.map((studentId) => ({ studentId })),
      },
    },
  });
}

async function assertNoExistingMembership(
  assignmentId: string,
  studentIds: string[]
) {
  if (studentIds.length === 0) return;
  const existing = await db.assignmentGroupMember.findMany({
    where: {
      studentId: { in: studentIds },
      group: { assignmentId },
    },
    select: { studentId: true },
  });
  if (existing.length > 0) {
    const names = existing.map((m) => m.studentId).join(", ");
    throw new AssignmentError(
      `Some students are already in a group for this assignment: ${names}`,
      400
    );
  }
}

export async function autoGenerateGroups(
  assignmentId: string,
  professorId: string
) {
  await assertProfessorOwnsAssignment(assignmentId, professorId);
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: { courseId: true, mode: true, maxGroupSize: true },
  });
  if (!a || a.mode !== AssignmentMode.GROUP) {
    throw new AssignmentError("Assignment is not a group assignment", 400);
  }
  const targetSize = a.maxGroupSize ?? 6;

  // Pull the enrolled student list, sorted alphabetically for determinism.
  const enrollments = await db.enrollment.findMany({
    where: { courseId: a.courseId, ...APPROVED_ONLY },
    include: { student: { select: { id: true, name: true } } },
  });
  const students = enrollments
    .map((e) => e.student)
    .sort((a, b) => a.name.localeCompare(b.name));

  // Anyone already in a group for this assignment is excluded.
  const existing = await db.assignmentGroupMember.findMany({
    where: { group: { assignmentId } },
    select: { studentId: true },
  });
  const taken = new Set(existing.map((m) => m.studentId));
  const remaining = students.filter((s) => !taken.has(s.id));

  if (remaining.length === 0) return [];

  // Shuffle for fairness — deterministic across calls is not important here.
  for (let i = remaining.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
  }

  const created: { id: string; name: string }[] = [];
  // Find next group number to extend numbering.
  const baseCount = await db.assignmentGroup.count({ where: { assignmentId } });
  let n = baseCount + 1;
  for (let i = 0; i < remaining.length; i += targetSize) {
    const slice = remaining.slice(i, i + targetSize);
    const g = await db.assignmentGroup.create({
      data: {
        assignmentId,
        name: `Group ${n}`,
        members: { create: slice.map((s) => ({ studentId: s.id })) },
      },
      select: { id: true, name: true },
    });
    created.push(g);
    n++;
  }
  return created;
}

export async function studentJoinGroupByCode(
  assignmentId: string,
  studentId: string,
  code: string
) {
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: {
      courseId: true,
      mode: true,
      groupCreationMode: true,
      maxGroupSize: true,
      status: true,
    },
  });
  if (!a || a.status !== AssignmentStatus.PUBLISHED) {
    throw new AssignmentError("Assignment not found", 404);
  }
  await assertStudentEnrolled(a.courseId, studentId);
  if (a.mode !== AssignmentMode.GROUP) {
    throw new AssignmentError("This assignment is individual", 400);
  }
  if (a.groupCreationMode !== GroupCreationMode.SELF_ASSIGN) {
    throw new AssignmentError(
      "Join codes are not enabled for this assignment",
      400
    );
  }
  const normalized = code.trim().toUpperCase();
  const group = await db.assignmentGroup.findUnique({
    where: { joinCode: normalized },
    include: { _count: { select: { members: true } } },
  });
  if (!group || group.assignmentId !== assignmentId) {
    throw new AssignmentError("Invalid join code", 400);
  }
  if (a.maxGroupSize && group._count.members >= a.maxGroupSize) {
    throw new AssignmentError("This group is full", 400);
  }
  await assertNoExistingMembership(assignmentId, [studentId]);
  await db.assignmentGroupMember.create({
    data: { groupId: group.id, studentId },
  });
  return { groupId: group.id };
}

export async function studentCreateSelfAssignGroup(
  assignmentId: string,
  studentId: string,
  name: string
) {
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: { courseId: true, mode: true, groupCreationMode: true, status: true },
  });
  if (!a || a.status !== AssignmentStatus.PUBLISHED) {
    throw new AssignmentError("Assignment not found", 404);
  }
  await assertStudentEnrolled(a.courseId, studentId);
  if (a.mode !== AssignmentMode.GROUP) {
    throw new AssignmentError("This assignment is individual", 400);
  }
  if (a.groupCreationMode !== GroupCreationMode.SELF_ASSIGN) {
    throw new AssignmentError(
      "Self-assign groups are not enabled for this assignment",
      400
    );
  }
  if (!name.trim()) {
    throw new AssignmentError("Group name is required", 400);
  }
  await assertNoExistingMembership(assignmentId, [studentId]);
  const group = await db.assignmentGroup.create({
    data: {
      assignmentId,
      name: name.trim(),
      joinCode: generateJoinCode(),
      members: { create: [{ studentId }] },
    },
  });
  return group;
}

export async function getMyGroup(
  assignmentId: string,
  studentId: string
): Promise<AssignmentGroupSummary | null> {
  const member = await db.assignmentGroupMember.findFirst({
    where: { studentId, group: { assignmentId } },
    include: {
      group: {
        include: {
          members: {
            include: {
              student: { select: { id: true, name: true, email: true } },
            },
          },
          submission: { select: { id: true } },
        },
      },
    },
  });
  if (!member) return null;
  const g = member.group;
  return {
    id: g.id,
    name: g.name,
    joinCode: g.joinCode,
    memberCount: g.members.length,
    members: g.members.map((m) => ({
      id: m.student.id,
      name: m.student.name,
      email: m.student.email,
    })),
    hasSubmission: g.submission !== null,
  };
}

export async function professorDeleteGroup(
  assignmentId: string,
  groupId: string,
  professorId: string
) {
  await assertProfessorOwnsAssignment(assignmentId, professorId);
  const g = await db.assignmentGroup.findUnique({
    where: { id: groupId },
    select: { assignmentId: true },
  });
  if (!g || g.assignmentId !== assignmentId) {
    throw new AssignmentError("Group not found", 404);
  }
  await db.assignmentGroup.delete({ where: { id: groupId } });
}

export async function professorAddGroupMember(
  assignmentId: string,
  groupId: string,
  studentId: string,
  professorId: string
) {
  await assertProfessorOwnsAssignment(assignmentId, professorId);
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: { mode: true, maxGroupSize: true, courseId: true },
  });
  if (!a || a.mode !== AssignmentMode.GROUP) {
    throw new AssignmentError("Assignment is not a group assignment", 400);
  }
  const g = await db.assignmentGroup.findUnique({
    where: { id: groupId },
    select: { assignmentId: true, _count: { select: { members: true } } },
  });
  if (!g || g.assignmentId !== assignmentId) {
    throw new AssignmentError("Group not found", 404);
  }
  if (a.maxGroupSize && g._count.members >= a.maxGroupSize) {
    throw new AssignmentError(
      `Group is full (limit ${a.maxGroupSize})`,
      400
    );
  }
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId: a.courseId, studentId } },
    select: { status: true },
  });
  if (!enrollment || enrollment.status !== "APPROVED") {
    throw new AssignmentError("Student is not enrolled in this course", 400);
  }
  await assertNoExistingMembership(assignmentId, [studentId]);
  await db.assignmentGroupMember.create({
    data: { groupId, studentId },
  });
}

// ── Submission upload + listing ─────────────────────────────────────────

export async function getMySubmission(
  assignmentId: string,
  studentId: string
): Promise<SubmissionSummary | null> {
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: { mode: true, status: true, courseId: true },
  });
  if (!a) throw new AssignmentError("Assignment not found", 404);
  await assertStudentEnrolled(a.courseId, studentId);

  let submission;
  if (a.mode === AssignmentMode.INDIVIDUAL) {
    submission = await db.assignmentSubmission.findUnique({
      where: {
        uniq_assignment_individual_submission: {
          assignmentId,
          submitterId: studentId,
        },
      },
      include: submissionInclude(),
    });
  } else {
    const member = await db.assignmentGroupMember.findFirst({
      where: { studentId, group: { assignmentId } },
      select: { groupId: true },
    });
    if (!member) return null;
    submission = await db.assignmentSubmission.findUnique({
      where: { groupId: member.groupId },
      include: submissionInclude(),
    });
  }
  return submission ? await mapSubmission(submission) : null;
}

function submissionInclude() {
  return {
    submitter: { select: { id: true, name: true } },
    group: { select: { id: true, name: true } },
    files: {
      include: {
        material: {
          select: {
            id: true,
            title: true,
            originalFileName: true,
            fileSize: true,
            processingStatus: true,
            analysisStatus: true,
            createdAt: true,
            storagePath: true,
          },
        },
      },
    },
    generatedQuizzes: { select: { id: true, title: true, status: true } },
  };
}

type SubmissionRow = NonNullable<
  Awaited<ReturnType<typeof db.assignmentSubmission.findFirst>>
> & {
  submitter: { id: string; name: string };
  group: { id: string; name: string } | null;
  files: Array<{
    id: string;
    materialId: string;
    material: {
      id: string;
      title: string;
      originalFileName: string;
      fileSize: number;
      processingStatus: string;
      analysisStatus: string;
      createdAt: Date;
      storagePath: string;
    };
  }>;
  generatedQuizzes: { id: string; title: string; status: string }[];
};

async function mapSubmission(s: SubmissionRow): Promise<SubmissionSummary> {
  const storage = getStorage();
  const files = await Promise.all(
    s.files.map(async (f) => {
      let downloadUrl: string | null = null;
      try {
        downloadUrl = await storage.getSignedUrl(f.material.storagePath, 3600);
      } catch (err) {
        logger.warn("assignments.mapSubmission: getSignedUrl failed", {
          submissionId: s.id,
          fileId: f.id,
          materialId: f.materialId,
          err: err instanceof Error ? err.message : String(err),
        });
      }
      return {
        id: f.id,
        materialId: f.materialId,
        title: f.material.title,
        originalFileName: f.material.originalFileName,
        fileSize: f.material.fileSize,
        processingStatus: f.material.processingStatus as never,
        analysisStatus: f.material.analysisStatus as never,
        uploadedAt: f.material.createdAt.toISOString(),
        downloadUrl,
      };
    })
  );
  return {
    id: s.id,
    assignmentId: s.assignmentId,
    status: s.status as AssignmentSubmissionStatus,
    submittedAt: s.submittedAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
    group: s.group ? { id: s.group.id, name: s.group.name } : null,
    submitter: { id: s.submitter.id, name: s.submitter.name },
    files,
    generatedQuizzes: s.generatedQuizzes.map((q) => ({
      id: q.id,
      title: q.title,
      status: q.status,
    })),
  };
}

export async function submitOrReplaceFile(
  assignmentId: string,
  studentId: string,
  file: File
) {
  // PDF only for the hackathon MVP.
  if (file.type !== "application/pdf") {
    throw new AssignmentError("Submissions must be PDF", 400);
  }
  if (!isAllowedFileSize(file.size)) {
    throw new AssignmentError("File exceeds 50MB limit", 400);
  }

  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: {
      courseId: true,
      mode: true,
      submissionsLocked: true,
      status: true,
    },
  });
  if (!a || a.status !== AssignmentStatus.PUBLISHED) {
    throw new AssignmentError("Assignment not found", 404);
  }
  await assertStudentEnrolled(a.courseId, studentId);
  if (a.submissionsLocked) {
    throw new AssignmentError("Submissions are locked", 400);
  }

  let groupId: string | null = null;
  if (a.mode === AssignmentMode.GROUP) {
    const member = await db.assignmentGroupMember.findFirst({
      where: { studentId, group: { assignmentId } },
      select: { groupId: true },
    });
    if (!member) {
      throw new AssignmentError(
        "Join a group before submitting this assignment",
        400
      );
    }
    groupId = member.groupId;
  }

  // Find or create the submission row first so file storage paths can use
  // the submission id.
  let submission;
  if (a.mode === AssignmentMode.INDIVIDUAL) {
    submission = await db.assignmentSubmission.upsert({
      where: {
        uniq_assignment_individual_submission: {
          assignmentId,
          submitterId: studentId,
        },
      },
      create: { assignmentId, submitterId: studentId },
      update: { updatedAt: new Date() },
    });
  } else {
    submission = await db.assignmentSubmission.upsert({
      where: { groupId: groupId! },
      create: { assignmentId, submitterId: studentId, groupId: groupId! },
      update: { updatedAt: new Date(), submitterId: studentId },
    });
  }

  // Replace prior file (one-file-per-submission for MVP).
  const priorFiles = await db.assignmentSubmissionFile.findMany({
    where: { submissionId: submission.id },
    include: { material: { select: { id: true, storagePath: true } } },
  });
  for (const prior of priorFiles) {
    await getStorage().delete(prior.material.storagePath).catch(() => {});
    await db.assignmentSubmissionFile.delete({ where: { id: prior.id } });
    await db.material
      .delete({ where: { id: prior.materialId } })
      .catch(() => {});
  }

  const safeFileName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const relativePath = `assignments/${assignmentId}/submissions/${submission.id}/${safeFileName}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  await getStorage().save(relativePath, buffer, file.type);

  const titleFromName = file.name
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]/g, " ");

  const material = await db.material.create({
    data: {
      userId: studentId,
      courseId: a.courseId,
      title: titleFromName,
      originalFileName: file.name,
      mimeType: file.type,
      fileSize: file.size,
      storagePath: relativePath,
      processingStatus: "PENDING",
      // Keep submissions out of the student-tutor pool unless professor
      // explicitly opens them up later.
      studentUse: false,
    },
  });

  await db.assignmentSubmissionFile.create({
    data: { submissionId: submission.id, materialId: material.id },
  });

  processMaterial(material.id).catch((err) => {
    logger.error("Background processing failed for assignment submission", {
      materialId: material.id,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  return { submissionId: submission.id, materialId: material.id };
}

// ── Professor: list submissions ─────────────────────────────────────────

export async function listSubmissionsForProfessor(
  assignmentId: string,
  professorId: string
): Promise<{
  submissions: SubmissionSummary[];
  missingGroups: { id: string; name: string }[];
  missingStudents: { id: string; name: string }[];
}> {
  await assertProfessorOwnsAssignment(assignmentId, professorId);
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: { mode: true, courseId: true },
  });
  if (!a) throw new AssignmentError("Assignment not found", 404);

  const subs = await db.assignmentSubmission.findMany({
    where: { assignmentId },
    include: submissionInclude(),
    orderBy: { submittedAt: "desc" },
  });
  const submissions = await Promise.all(subs.map(mapSubmission));

  if (a.mode === AssignmentMode.GROUP) {
    const allGroups = await db.assignmentGroup.findMany({
      where: { assignmentId },
      select: {
        id: true,
        name: true,
        submission: { select: { id: true } },
      },
    });
    const missingGroups = allGroups
      .filter((g) => g.submission === null)
      .map((g) => ({ id: g.id, name: g.name }));
    return { submissions, missingGroups, missingStudents: [] };
  }

  // INDIVIDUAL mode — derive missing students from enrollment.
  const enrolled = await db.enrollment.findMany({
    where: { courseId: a.courseId, ...APPROVED_ONLY },
    include: { student: { select: { id: true, name: true } } },
  });
  const submitted = new Set(submissions.map((s) => s.submitter.id));
  const missingStudents = enrolled
    .filter((e) => !submitted.has(e.student.id))
    .map((e) => ({ id: e.student.id, name: e.student.name }));
  return { submissions, missingGroups: [], missingStudents };
}

export async function lockSubmissions(
  assignmentId: string,
  professorId: string,
  locked: boolean
) {
  await assertProfessorOwnsAssignment(assignmentId, professorId);
  return db.assignment.update({
    where: { id: assignmentId },
    data: { submissionsLocked: locked },
  });
}

// ── Generated quizzes (student list view) ───────────────────────────────

export async function listPublishedQuizzesForAssignment(
  assignmentId: string,
  studentId: string
) {
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: { courseId: true, status: true },
  });
  if (!a || a.status !== AssignmentStatus.PUBLISHED) {
    throw new AssignmentError("Assignment not found", 404);
  }
  await assertStudentEnrolled(a.courseId, studentId);
  const quizzes = await db.assessment.findMany({
    where: {
      status: "PUBLISHED",
      assignmentSubmission: { assignmentId },
    },
    select: {
      id: true,
      title: true,
      publishedAt: true,
      _count: { select: { questions: true } },
      assignmentSubmission: {
        select: {
          group: { select: { id: true, name: true } },
          submitter: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { publishedAt: "desc" },
  });
  return quizzes.map((q) => ({
    id: q.id,
    title: q.title,
    publishedAt: q.publishedAt?.toISOString() ?? null,
    questionCount: q._count.questions,
    sourceLabel:
      q.assignmentSubmission?.group?.name ??
      q.assignmentSubmission?.submitter?.name ??
      "Unknown",
  }));
}
