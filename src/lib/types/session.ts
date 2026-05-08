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
  /**
   * Phase 18 — open-ended question shape. Null for legacy questions.
   * When set, the session player routes to the matching per-type
   * component (CodeQuestion / MathQuestion / ProofQuestion /
   * OpenResponseQuestion) and submits via `extendedAnswer`.
   */
  extendedType?: "CODE" | "MATH_DERIVATION" | "PROOF" | "OPEN_RESPONSE_RUBRIC" | null;
  /**
   * Phase 18 — client-safe slice of `Question.sandboxConfig`. Test-case
   * `expectedStdout` / `expectedReturn` and `expectedExpression` are
   * stripped server-side before this is sent (the student must not see
   * the answer key). The remaining fields drive the editor + UI.
   */
  sandboxConfigPublic?: PublicSandboxConfig | null;
}

/** Phase 18 — redacted client view of `Question.sandboxConfig`. */
export type PublicSandboxConfig =
  | {
      kind: "code";
      language: "python" | "javascript";
      starterCode: string | null;
      /** Test names only — expected outputs hidden. */
      testCaseNames: string[];
      timeLimitMs: number;
    }
  | {
      kind: "math";
      variables: string[];
      timeLimitMs: number;
    }
  | {
      kind: "proof";
    }
  | {
      kind: "open_response";
      criteria: Array<{ name: string; description: string; maxScore: number }>;
    };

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
  /**
   * Phase 18 — per-criterion rubric breakdown for extendedType
   * questions. The session player renders this in `RubricBreakdown.tsx`.
   */
  rubricBreakdown?: import("./sandbox").RubricBreakdown | null;
  /**
   * Phase 18 — sandbox stdout/stderr/testResults for CODE/MATH grades.
   * Useful for the "why did this fail?" affordance.
   */
  sandboxArtifacts?: {
    stdout: string | null;
    stderr: string | null;
    testResults: import("./sandbox").TestResult[] | null;
    runtimeMs: number | null;
  } | null;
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

// ─── Session V3 — Phase 10e.6 (Path 100×) ────────────────────────────────
//
// The block-driven session shape. Replaces the phase-driven `SessionState`
// for new sessions (`StudySession.sessionVersion === 3`). Legacy sessions
// continue to use `SessionState`; the page detects the version and
// renders SessionStageOrchestrator (v3) or SessionPlayer (v1/v2)
// accordingly. The v3 backend lives at `src/lib/services/session-engine-v3.ts`.

import type { JourneyBlock, SessionMetadata } from "@/lib/types/path";

export interface SessionStateV3 {
  sessionId: string;
  studentId: string;
  courseId: string;
  topicName: string;
  status: SessionStatus;
  /** Mood / warmup recall / goal preview. Persisted on
   *  `StudySession.metadata`. Null on first load before MoodPicker. */
  metadata: SessionMetadata | null;
  /** The 6-block journey assembled at session start. Read-only after
   *  start; client uses this for the JourneyStrip + BlockTitle. */
  blocks: JourneyBlock[];
  /** 0-indexed pointer into `blocks`. Anchor (block 0) is the entry. */
  currentBlockIndex: number;
  /** Number of questions answered inside the current block (drives
   *  the JourneyStrip's per-block fill). */
  questionsAnsweredInCurrentBlock: number;
  /** Total questions answered across the entire session. Used by the
   *  CalibrationNudgeBanner poll cadence (every 5 answered → check
   *  for confidence-vs-accuracy mismatch). */
  totalQuestionsAnswered: number;
  /** The next question to render, or null when the current block
   *  doesn't render questions (teach_back / rest / reflection). */
  currentQuestion?: SessionQuestionPublic;
  /** Most recent answer feedback — kept in state so the AnalysisCard
   *  remains visible on the answered question while the next is
   *  staged. Cleared on `advanceBlock` or next-question promote. */
  lastFeedback?: AnswerFeedback | null;
  /** Append-only audit trail of block transitions. Powers the future
   *  Reasoning Drawer surface for "why am I in `stretch` now?". */
  blockTransitions: BlockTransitionLog[];
  /** True when all 6 blocks have been walked. */
  complete: boolean;
  /** Phase 11 — RescueCard trigger. Populated when consecutiveWrong
   *  >= 2; null otherwise. The orchestrator renders RescueCard
   *  instead of the next question when this is set. */
  rescueState: RescueState | null;
  /** Final session result, only populated when `complete === true`. */
  result?: SessionResult;
}

export interface BlockTransitionLog {
  fromBlockIndex: number;
  toBlockIndex: number;
  /** ID of the question that triggered the transition (last answered
   *  in the previous block), or null for intro / time-based moves. */
  atQuestionId: string | null;
  timestamp: string; // ISO 8601
}

/**
 * Phase 11 — RescueCard trigger. Populated on `SessionStateV3.rescueState`
 * the moment `consecutiveWrong >= 2` so the orchestrator can interrupt
 * with a calm RescueCard before the next question. Cleared on the next
 * correct answer (consecutiveWrong drops to 0) — purely server-derived.
 */
export interface RescueState {
  active: boolean;
  /** The SessionQuestion the student just got wrong. The RescueCard
   *  asks the worked-example endpoint for this question. */
  triggerQuestionId: string;
  /** The focus topic / concept name for the calm copy. */
  triggerTopicName: string;
  /** Number of consecutive wrong answers when the trigger fired
   *  (always >= 2 when `active` is true). */
  consecutiveWrong: number;
}

// ─── Explain response ─────────────────────────────────────────────────────

export interface ExplainResponse {
  explanation: string;
  materialAnchors?: MaterialAnchorPublic[];
  /** @deprecated Use materialAnchors */
  anchors?: MaterialAnchorPublic[];
}
