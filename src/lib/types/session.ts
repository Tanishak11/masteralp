/**
 * Mastery Path session types.
 *
 * The session loop follows a pedagogically grounded 6-phase flow:
 *   WARMUP → TEACH → GUIDED_PRACTICE → MIXED_CHALLENGE → BOSS_CHECK → REFLECTION → COMPLETE
 *
 * RESCUE can trigger between any phase when the student struggles.
 *
 * Legacy phases (LEARN, QUICK_CHECK, etc.) are kept for backward compat
 * with in-progress sessions using sessionVersion=1.
 */

// ─── Phase definitions ────────────────────────────────────────────────────

/** Legacy session phases (v1). Kept for backward compatibility. */
export type LegacySessionPhase =
  | "LEARN"
  | "QUICK_CHECK"
  | "PRACTICE"
  | "REPAIR"
  | "MASTERY_CHECK";

/** Mastery Path session phases (v2). */
export type MasteryPathPhase =
  | "WARMUP"          // Retrieval from older decaying concepts
  | "TEACH"           // Worked example with fading support
  | "GUIDED_PRACTICE" // Scaffolded items with process hints
  | "MIXED_CHALLENGE" // Interleaved questions across adjacent concepts
  | "BOSS_CHECK"      // Transfer question in novel context
  | "REFLECTION"      // Metacognitive self-regulation step
  | "RESCUE";         // Triggered on struggle: contrast → explain → retry

export type SessionPhase = LegacySessionPhase | MasteryPathPhase | "COMPLETE";

export type SessionStatus = "ACTIVE" | "COMPLETED" | "ABANDONED";

export type QuestionPhase =
  // Legacy
  | "LEARN_CHECK"
  | "PRACTICE"
  | "REPAIR"
  | "MASTERY_CHECK"
  // Mastery Path v2
  | "WARMUP"
  | "GUIDED_PRACTICE"
  | "MIXED_CHALLENGE"
  | "BOSS_CHECK"
  | "RESCUE";

// ─── Client-safe types (no answer keys) ───────────────────────────────────

/** Full session state sent to the client. */
export interface SessionState {
  id: string;
  topicName: string;
  courseId: string;
  status: SessionStatus;
  currentPhase: SessionPhase;
  currentDifficulty: "EASY" | "MEDIUM" | "HARD";
  /** Version of the session loop. 1=legacy, 2=mastery path. */
  sessionVersion: number;

  // Phase-specific content
  learnContent?: LearnContent;
  teachContent?: TeachContent;
  rescueContent?: RescueContent;
  warmupSummary?: string;
  reflectionPrompts?: string[];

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

/** Extended teach content with worked example fading support. */
export interface TeachContent extends LearnContent {
  /** Full worked example — student observes the complete solution. */
  workedExampleFull: string;
  /** Partially worked — key steps are blanked for the student to fill. */
  workedExamplePartial: string;
  /** Problem statement only — student solves independently. */
  workedExampleIndependent: string;
  /** Which step the student is on: "observe" | "fill_in" | "solve". */
  currentStep: "observe" | "fill_in" | "solve";
}

/** Rescue mode content — triggered on repeated struggle. */
export interface RescueContent {
  /** Student's wrong answer contrasted with the correct approach. */
  contrastExample: string;
  /** Targeted explanation of the specific misconception. */
  misconceptionExplanation: string;
  /** Full worked example of a similar problem. */
  workedExample: string;
  /** The error pattern that triggered rescue. */
  errorPattern: string;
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
  /** Process hint for GUIDED_PRACTICE — first step of solution, not answer. */
  hint?: string;
  /** Source topic for interleaved MIXED_CHALLENGE questions. */
  sourceTopicName?: string;
}

// ─── Answer feedback (returned after each answer) ─────────────────────────

/**
 * Phase 2 — Director's in-session intervention. Null when the engine
 * proceeds normally (the vast majority of answers). Populated when the
 * Director's heuristic fires for BRANCH_TO_PREREQ / ABORT / DEEPEN.
 *
 * The chosenPhase is informational for now (the engine continues on its
 * own track); reasoningLine is what the SessionPlayer ribbon displays.
 * Future phases will let the engine actually act on the chosenPhase.
 */
export interface DirectorIntervention {
  chosenPhase:
    | "WARMUP"
    | "TEACH"
    | "GUIDED"
    | "MIXED"
    | "BOSS"
    | "RESCUE"
    | "REFLECT"
    | "BRANCH_TO_PREREQ"
    | "ABORT"
    | "DEEPEN"
    | "COMPLETE";
  reasoningLine: string;
  agentsCalled: string[];
}

export interface AnswerFeedback {
  isCorrect: boolean;
  /** 0.0–1.0 score for text answers; 0 or 1 for MC. */
  score?: number;
  correctIndex?: number;
  correctAnswer?: string;
  explanation?: string;
  /** Where in the student's reasoning they went wrong (process feedback). */
  processError?: string;
  nextPhase: SessionPhase;
  rescueContent?: RescueContent;
  /** @deprecated Use rescueContent — kept for backward compat with v1 UI. */
  repairExplanation?: string;
  xpEarned: number;
  calibrationFeedback?: { label: string; message: string };
  /** The next unanswered question, if any. */
  nextQuestion?: SessionQuestionPublic;
  progress: SessionProgress;
  /** Phase 2: Director's in-session decision, when one fired. */
  directorIntervention?: DirectorIntervention | null;
}

// ─── Progress tracking ────────────────────────────────────────────────────

export interface SessionProgress {
  questionsAnswered: number;
  questionsCorrect: number;
  currentStreak: number;
  phaseProgress: Record<string, "pending" | "active" | "completed" | "skipped">;
  estimatedRemainingQuestions: number;
}

// ─── Session result (on completion) ───────────────────────────────────────

export interface SessionResult {
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  masteryBefore: number;
  masteryAfter: number;
  masteryDelta: number;
  xpEarned: number;
  rescueTriggered: boolean;
  /** @deprecated Use rescueTriggered — kept for v1 UI compat. */
  repairTriggered?: boolean;
  /** @deprecated Kept for v1 UI compat. */
  masteryCheckPassed?: boolean;
  /** @deprecated Kept for v1 UI compat. */
  timeSpentSeconds?: number;
  /** @deprecated Kept for v1 UI compat. */
  confidenceCalibration?: { avgBefore: number; avgAfter: number };
  /** Topics covered in this session (primary + interleaved). */
  topicsCovered: string[];
  /** Per-phase breakdown. */
  phases: Array<{
    phase: string;
    correctCount: number;
    questionsAsked: number;
  }>;
  /** Warm-up concepts that were reviewed. */
  warmupConcepts?: string[];
  /** Reflection data from the metacognitive step. */
  reflection?: ReflectionData;
}

/** Student's metacognitive reflection responses. */
export interface ReflectionData {
  /** "What was hardest?" — free text. */
  hardest: string;
  /** "Another rep or move on?" */
  nextAction: "repeat" | "move_on";
  /** "How would you explain this to a classmate?" — teach-back. */
  teachBack: string;
  /** AI evaluation of the teach-back for residual misconceptions. */
  teachBackEvaluation?: {
    hasResidualMisconceptions: boolean;
    feedback: string;
  };
}

// ─── Answered question (for UI history display) ──────────────────────────

/** Answered question entry for UI history display. */
export interface AnsweredQuestion {
  question: SessionQuestionPublic;
  feedback: AnswerFeedback;
  selectedIndex?: number;
  textAnswer?: string;
  confidence?: number;
}

// ─── Explain response ─────────────────────────────────────────────────────

export interface ExplainResponse {
  explanation: string;
  materialAnchors?: MaterialAnchorPublic[];
  /** @deprecated Use materialAnchors */
  anchors?: MaterialAnchorPublic[];
}
