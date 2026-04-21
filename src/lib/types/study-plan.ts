export type ProgressState =
  | "BASELINE_ESTABLISHED"
  | "GAPS_IDENTIFIED"
  | "FOCUSED_PRACTICE"
  | "PROGRESS_SHOWING"
  | "OUTCOME_CONFIRMED";

export type ReadinessLevel =
  | "NOT_STARTED"
  | "NEEDS_WORK"
  | "IMPROVING"
  | "NEARLY_READY"
  | "RETAKE_READY";

export interface MaterialSource {
  materialId: string;
  title: string;
  role: "student" | "professor";
}

export interface MaterialContextData {
  materialIds: string[];
  materialTitles: string[];
  sourceCount: number;
  coverageLevel: "HIGH" | "MEDIUM" | "LOW";
  sources: MaterialSource[];
}

export interface AssessmentContextData {
  assessmentId: string;
  assessmentTitle: string;
  originalScore: number;
  retakeEligible: boolean;
  retakeWindowDays?: number;
  closesAt?: string;
}

export interface SourceReference {
  /** MasterAlp-native id of the parent material. Present when the reference
   *  came from the material-grounding resolver; absent for legacy / AI
   *  text-only references. */
  materialId?: string;
  materialTitle: string;
  /** MasterAlp-native chunk id. Enables deep-linking from a mission to the
   *  exact section of the material that grounds it. */
  chunkId?: string;
  sectionTitle?: string;
  pageNumber?: number;
  role?: "student" | "professor";
  /** Human-readable explanation of why this anchor was picked, e.g.
   *  "curriculum-linked to this topic" or "defines concept X". */
  matchReason?: string;
  /** 0–1 grounding confidence from the resolver. */
  confidence?: number;
  /** Short excerpt from the chunk for inline preview. */
  snippet?: string;
}

export interface TopicExplanation {
  simple: string;
  deeper: string;
  whyItMatters: string;
  commonMistake: string;
  example?: string;
  connectionToPreviousMistakes?: string;
  sourceGrounding: string;
}

export interface PracticeQuestion {
  type: "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "CONCEPT_CHECK";
  prompt: string;
  options?: string[];
  correctIndex?: number;
  correctAnswer?: string;
  explanation: string;
  topic: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  rationale: string;
  sourceReference?: string;
}

export interface AiExplanation {
  area: string;
  explanation: string;
  priority: number;
}

export interface RecommendedMaterial {
  id?: string;
  materialId?: string;
  title?: string;
  type?: string;
  description?: string;
  url?: string;
  fileUrl?: string;
  source?: string;
  relatedArea?: string;
  reason?: string;
}

export interface StudyPlanAIOutput {
  overview: string;
  readinessScore: number;
  readinessLevel: ReadinessLevel;
  topics: StudyPlanTopicAI[];
  retakePrep?: RetakePrepAI;
}

export interface StudyPlanTopicAI {
  name: string;
  type: "MISCONCEPTION_CORRECTION" | "PRACTICE_DRILL" | "GAP_FILL";
  priority: "HIGH" | "MEDIUM" | "LOW";
  difficulty: "EASY" | "MEDIUM" | "HARD";
  estimatedMinutes: number;
  rationale: string;
  explanation: TopicExplanation;
  practiceQuestions: PracticeQuestion[];
  sourceReferences: string[];
}

export interface RetakePrepAI {
  assessmentTitle: string;
  originalScore: number;
  focusAreas: string[];
  practiceQuestions: PracticeQuestion[];
  estimatedReadiness: ReadinessLevel;
  recommendations: string[];
}

export function parseAiExplanations(json: unknown): AiExplanation[] {
  if (!Array.isArray(json)) return [];
  return json as AiExplanation[];
}

export function parsePracticeQuestions(json: unknown): PracticeQuestion[] {
  if (!Array.isArray(json)) return [];
  return json as PracticeQuestion[];
}

export function parseRecommendedMaterials(json: unknown): RecommendedMaterial[] {
  if (!Array.isArray(json)) return [];
  return json as RecommendedMaterial[];
}
