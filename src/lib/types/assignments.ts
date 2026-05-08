import type {
  AssignmentStatus,
  AssignmentMode,
  GroupCreationMode,
  AssignmentSubmissionStatus,
  MaterialProcessingStatus,
  MaterialAnalysisStatus,
} from "@/generated/prisma/enums";

// ── Assignment summary (list views) ─────────────────────────────────────

export interface AssignmentSummary {
  id: string;
  title: string;
  status: AssignmentStatus;
  mode: AssignmentMode;
  groupCreationMode: GroupCreationMode | null;
  dueAt: string | null;
  submissionsLocked: boolean;
  chatEnabled: boolean;
  /** Best short blurb for the list — AI insight when available, falls back
   *  to the first ~160 chars of professor-typed instructions. */
  preview: string;
  submissionCount: number;
  groupCount: number;
}

// ── Student-facing detail (with AI breakdown when available) ────────────

export type AssignmentBreakdownState =
  | "READY"
  | "PROCESSING"
  | "FAILED"
  | "NONE";

export interface AssignmentBreakdown {
  /** Overall state for the student-facing instructions card. */
  state: AssignmentBreakdownState;
  shortSummary: string | null;
  detailedSummary: string | null;
  keyTakeaways: string[];
  learningObjectives: string[];
  likelyTestablePoints: string[];
  topics: { name: string; importance?: string }[];
  difficultyLevel: string | null;
  estimatedStudyMins: number | null;
  /** Set when state is FAILED — short, non-technical reason. */
  failureNote: string | null;
}

export interface AssignmentDetailForStudent {
  id: string;
  courseId: string;
  title: string;
  instructionsText: string;
  /** Only populated when `instructionMaterialVisibleToStudents=true` AND
   *  the file actually exists. Otherwise null — students never see file
   *  metadata they aren't allowed to see. */
  instructionsFile:
    | {
        id: string;
        title: string;
        originalFileName: string;
        mimeType: string;
        downloadUrl: string;
      }
    | null;
  breakdown: AssignmentBreakdown;
  status: AssignmentStatus;
  mode: AssignmentMode;
  groupCreationMode: GroupCreationMode | null;
  maxGroupSize: number | null;
  dueAt: string | null;
  submissionsLocked: boolean;
  chatEnabled: boolean;
}

// ── Group views ─────────────────────────────────────────────────────────

export interface AssignmentGroupSummary {
  id: string;
  name: string;
  /** Hidden from students who aren't members of this group. The professor-
   *  side endpoint always returns it. */
  joinCode: string | null;
  memberCount: number;
  members: { id: string; name: string; email: string }[];
  hasSubmission: boolean;
}

// ── Submission views ────────────────────────────────────────────────────

export interface SubmissionFileSummary {
  id: string;
  materialId: string;
  title: string;
  originalFileName: string;
  fileSize: number;
  processingStatus: MaterialProcessingStatus;
  analysisStatus: MaterialAnalysisStatus;
  uploadedAt: string;
  /// Time-limited signed URL to the original file in object storage.
  /// Null when the storage backend cannot produce a signed URL (e.g. file
  /// missing or transient backend error) — the UI should disable open/download
  /// rather than 500.
  downloadUrl: string | null;
}

export interface SubmissionSummary {
  id: string;
  assignmentId: string;
  status: AssignmentSubmissionStatus;
  submittedAt: string;
  updatedAt: string;
  group: { id: string; name: string } | null;
  submitter: { id: string; name: string };
  files: SubmissionFileSummary[];
  generatedQuizzes: { id: string; title: string; status: string }[];
}

// ── Chat ────────────────────────────────────────────────────────────────

export interface AssignmentChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}
