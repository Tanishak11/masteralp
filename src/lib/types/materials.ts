export interface MaterialSummary {
  id: string;
  title: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  processingStatus: "PENDING" | "PROCESSING" | "READY" | "FAILED";
  wordCount: number | null;
  pageCount: number | null;
  createdAt: string;
  updatedAt: string;
  folder: { id: string; name: string; color: string | null } | null;
  _count: { chunks: number; generatedContents: number };
}

export interface MaterialChunkSummary {
  id: string;
  chunkIndex: number;
  text: string;
  tokenCount: number;
  pageNumber: number | null;
  sectionTitle: string | null;
}

export interface GeneratedContentSummary {
  id: string;
  type: string;
  title: string;
  coverageLevel: string | null;
  confidenceLevel: string | null;
  completenessNotes: string | null;
  createdAt: string;
  sources: {
    material: { id: string; title: string };
  }[];
}

export type GenerationType =
  | "study_plan"
  | "quiz"
  | "practice_test"
  | "chapter_test"
  | "mixed_review";

export interface QuizGenerationOptions {
  type: GenerationType;
  questionCount: number;
  questionTypes: ("MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER")[];
  difficulty: "EASY" | "MEDIUM" | "HARD" | "MIXED";
  topics?: string[];
}
