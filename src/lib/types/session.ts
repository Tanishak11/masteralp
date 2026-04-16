// ─── Study Session types ───────────────────────────────────────────────────

export type SessionPhase =
  | "LEARN"
  | "QUICK_CHECK"
  | "PRACTICE"
  | "REPAIR"
  | "MASTERY_CHECK"
  | "COMPLETE";

export type SessionStatus = "ACTIVE" | "COMPLETED" | "ABANDONED";

export type QuestionPhase = "LEARN_CHECK" | "PRACTICE" | "REPAIR" | "MASTERY_CHECK";

// ─── Client-safe types (no answer keys) ────────────────────────────────────

/** Full session state sent to the client. */
export interface SessionState {
  id: string;
  topicName: string;
  courseId: string;
  status: SessionStatus;
  currentPhase: SessionPhase;
  currentDifficulty: "EASY" | "MEDIUM" | "HARD";
  learnContent?: LearnContent;
  currentQuestion?: SessionQuestionPublic;
  progress: SessionProgress;
  result?: SessionResult;
}

/** AI-generated learning content, grounded in course materials. */
export interface LearnContent {
  simple: string;
  deeper: string;
  whyItMatters: string;
  commonMistake: string;
  sourceGrounding: string;
  materialAnchors?: MaterialAnchorPublic[];
}

/** Material reference safe to send to the client. */
export interface MaterialAnchorPublic {
  materialTitle: string;
  sectionTitle: string | null;
  pageNumber: number | null;
  snippet: string;
  role: "professor" | "student";
}

/** Question sent to the client — no correctAnswer/correctIndex. */
export interface SessionQuestionPublic {
  id: string;
  phase: QuestionPhase;
  questionText: string;
  /** Rendering hint — TRUE_FALSE, MULTIPLE_CHOICE, SHORT_ANSWER, etc. */
  questionType?: string;
  options?: string[];
  difficulty: string;
  sortOrder: number;
}

// ─── Answer feedback (returned after each answer) ──────────────────────────

export interface AnswerFeedback {
  isCorrect: boolean;
  /** 0.0–1.0 score for text answers; 0 or 1 for MC. */
  score?: number;
  correctIndex?: number;
  correctAnswer?: string;
  explanation?: string;
  nextPhase: SessionPhase;
  repairExplanation?: string;
  xpEarned: number;
  calibrationFeedback?: { label: string; message: string };
  /** The next unanswered question, if any. */
  nextQuestion?: SessionQuestionPublic;
  progress: SessionProgress;
}

// ─── Progress tracking ─────────────────────────────────────────────────────

export interface SessionProgress {
  questionsAnswered: number;
  questionsCorrect: number;
  currentStreak: number;
  phaseProgress: Record<SessionPhase, "pending" | "active" | "completed" | "skipped">;
  estimatedRemainingQuestions: number;
}

// ─── Session result (on completion) ────────────────────────────────────────

export interface SessionResult {
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  masteryBefore: number;
  masteryAfter: number;
  masteryDelta: number;
  xpEarned: number;
  repairTriggered: boolean;
  masteryCheckPassed: boolean;
  phases: PhaseResult[];
  confidenceCalibration: { avgBefore: number; avgAfter: number };
  timeSpentSeconds: number;
}

export interface PhaseResult {
  phase: string;
  questionsAsked: number;
  correctCount: number;
}

// ─── Answered question history (client-side) ─────────────────────────────────

/** A question that has been answered, bundled with its feedback for history display. */
export interface AnsweredQuestion {
  question: SessionQuestionPublic;
  feedback: AnswerFeedback;
  /** The user's selected option index (for MC) */
  selectedIndex?: number;
  /** The user's text answer (for short answer) */
  textAnswer?: string;
  /** Confidence level chosen before answering (1-5) */
  confidence: number;
}

// ─── API request/response shapes ───────────────────────────────────────────

export interface StartSessionRequest {
  topicName: string;
  courseId: string;
  missionId?: string;
}

export interface AnswerQuestionRequest {
  questionId: string;
  selectedIndex?: number;
  text?: string;
  confidence: number; // 1-5
  timeMs: number;
}

export interface ExplainRequest {
  type: "simpler" | "from_notes";
}

export interface ExplainResponse {
  explanation: string;
  anchors?: MaterialAnchorPublic[];
}
