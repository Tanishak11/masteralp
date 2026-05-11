/**
 * Path — type contracts for the Atlas Path 100× rewrite.
 *
 * This file defines the shape of every payload that flows from
 * `src/lib/services/path-view-model.ts` (and friends) into the new
 * Path / Today / Map / Notebook / Lecture / Read / Exam / Coach
 * surfaces. It is the *only* place these shapes are declared — every
 * route handler, view-model service, and component imports from here.
 *
 * Design rules:
 * - Every field is read at least once by a UI surface in the plan.
 * - String unions over enums (Prisma enums stay in the schema).
 * - Dates are ISO 8601 strings. The wire format is JSON.
 * - JSON-shaped Prisma columns (e.g. SessionQuestion.analysisJson)
 *   are typed *here*, not in @generated/prisma.
 * - No imports from agent definitions — agent ids are just strings.
 *   This keeps the type graph cycle-free and the file tree-shakable.
 */

// ─── Core view model (Path hub) ──────────────────────────────────

export type PathViewModel = {
  studentId: string;
  courseId: string;
  generatedAt: string; // ISO 8601
  expiresAt: string;
  hero: HeroAction;
  /** 2 discarded Tactician candidates surfaced in the Reasoning Drawer. */
  alternatives: HeroAction[];
  reasoningChain: ReasoningChain;
  predictiveCurve: PredictiveCurve | null;
  /** "What if I skip today?" counterfactual for the Reasoning Drawer. */
  counterfactual: CounterfactualProjection | null;
  /** Raw agent traces for the "for nerds" toggle in the Reasoning Drawer. */
  trace: AgentTraceEntry[];
  feelingWord: FeelingWord | null;
  emotionalTone: EmotionalTonePreference;
  ambient: AmbientSurface;
  /** Plan §3 Part 3 — week-ahead Horizon strip (typically 3–5 items). */
  horizon: HorizonItem[];
  /** Plan §3 Part 4 — single highest-confidence AgentMemory entry. */
  topMemoryEntry: MemoryWhisperEntry | null;
  /**
   * V1 — Atlas Conductor reasoning card, surfaced when the council
   * session ran (ATLAS_COUNCIL_SESSION_V1 on, fresh refresh succeeded).
   *
   * When non-null, ReasoningDrawer renders the council-grade
   * `evidenceBullets` and `studentSafeExplanation` instead of the
   * synthetic `reasoningChain.rows`. The synthetic rows remain the
   * fallback when this is null/undefined (legacy hot path or council
   * errored).
   *
   * Strict rule: every string here is **student-facing**. It never
   * contains agent names — the runCouncilSession lint rejects outputs
   * that leak them. ReasoningDrawer renders these fields verbatim.
   */
  conductorReasoning?: ConductorReasoning | null;
  /**
   * V3 — rolling 1–5 day study plan threaded through from the persisted
   * StudyPlanRecommendation row. When the council session ran with a
   * Strategist contribution, this carries the multi-day plan (Today,
   * Tomorrow, Day 3, Day 4, Day 5). When Strategist failed/timed out or
   * the recommendation predates V3, the array is length 1 (today only).
   *
   * Same student-facing guarantee as `conductorReasoning`: every string
   * here is lint-checked at write time, no agent names.
   */
  plan?: PlanView | null;
};

/**
 * V3 — student-facing 5-day plan view. Sourced from
 * `StudyPlanRecommendation.studyPlan` (persisted as JSON). The
 * Conductor's lint guarantees no agent-name leakage in `focus` or
 * `dayLabel`. `FiveDayStrip` hides itself entirely when `days.length`
 * is ≤ 1.
 */
export type PlanView = {
  capstoneEvent: string | null;
  days: Array<{
    dayLabel: string;
    dateIso: string;
    focus: string;
    estimatedMinutes: number;
  }>;
};

/**
 * V1 — slimmed view of AtlasConductorOutput.reasoningCard threaded
 * through PathViewModel. Lives here (not imported from agent
 * definitions) so the type graph stays cycle-free per the file's
 * design rules.
 *
 * V2 — extended with `resources`: up to 3 grounded MaterialChunk
 * citations the Curator pinned and the persistence step validated
 * (chunk belongs to the requested course, points at a student-visible
 * Material in READY state). Empty array when Curator skipped, failed,
 * or all chunkIds failed validation. ReasoningDrawer renders the
 * "Refer back to" rail only when this is non-empty.
 */
export type ConductorReasoning = {
  /** Headline narration. ≤280 chars. */
  whyThis: string;
  /** Plain-English evidence bullets (NO agent names). Each ≤120 chars. */
  evidenceBullets: string[];
  /** Longer warm explanation. ≤400 chars. */
  studentSafeExplanation: string;
  /** V2 — up to 3 validated grounded resources. Empty when none. */
  resources?: ResourceRef[];
};

/**
 * V2 — one validated grounded citation from the Curator. Persisted
 * verbatim on `StudyPlanRecommendation.resources` (JSON column) and
 * rendered as a `CitationChip` in the drawer's "Refer back to" rail.
 *
 * Validation rule (enforced at persist time in runCouncilSession):
 * `chunkId` must resolve to a row in `material_chunks` whose parent
 * `Material` has `courseId == ctx.courseId`, `studentUse == true`, and
 * `processingStatus == "READY"`. IDs that fail validation are dropped.
 */
export type ResourceRef = {
  chunkId: string;
  materialTitle: string;
  /** Section heading on the chunk (or material's section index entry). */
  sectionTitle: string | null;
  pageNumber: number | null;
  /** Pre-formatted "Material · §section" label for the chip. */
  displayLabel: string;
  /** Curator's one-line "why this material fits". ≤280 chars. */
  relevanceReason: string;
};

export type MemoryWhisperEntry = {
  id: string;
  type: "MISCONCEPTION" | "BEHAVIOR" | "PREFERENCE" | "GOAL" | "FACT";
  /** Truncated to ~140 chars for the whisper card. */
  shortText: string;
  confidence: number;
};

export type HeroAction = {
  id: string;
  kind: HeroActionKind;
  conceptId?: string;
  conceptName?: string;
  topicName?: string;
  estimatedMinutes: number;
  questionCount: number;
  /** Coach-rewritten plain-English action sentence. */
  actionText: string;
  /** Coach-rewritten 2-line body (specific evidence + specific stakes). */
  bodyText: string;
  copyMode: CopyMode;
  /** Tactician's confidence 0–1 on this candidate. */
  confidence: number;
  /** Optional anchor surfacing what's coming up in class. Set by the
   *  intelligence layer when a future SyllabusLesson exists. The Path
   *  hero renders the lesson title + relative day above the headline so
   *  cold-start students see "Tomorrow's class — Linked Lists" instead
   *  of generic "skim Week 1" copy. */
  anchor?: NextClassAnchor;
  /** Three-stage summary of the session that will run when the student
   *  hits Start. Maps the 6-block journey (anchor / teach-back / review /
   *  rest / stretch / reflection) to three user-legible buckets:
   *  Warm (anchor+teach-back), Focus (review+rest+stretch), Apply
   *  (reflection). Used by the Path tab's stage-list section. */
  stages?: SessionStageSummary[];
  /** What the student has accomplished when the session terminates,
   *  rendered as the "endpoint" line below the stage list. Class-anchored
   *  when an upcoming lesson exists ("You're ready for tomorrow's lecture
   *  on X"); concept-anchored otherwise ("You'll have practiced X"). */
  endpointText?: string;
};

export type SessionStageSummary = {
  /** Stable id — deterministic per stage label so rendering is stable. */
  id: 'warm' | 'focus' | 'apply';
  /** Title shown in the stage card ("Warm up", "Focus", "Apply"). */
  label: string;
  /** Single-line description of what happens in this stage. */
  description: string;
  /** Total minutes — sum of the underlying journey blocks. */
  estimatedMinutes: number;
  /** Number of graded questions in this stage. */
  questionCount: number;
};

export type NextClassAnchor = {
  kind: 'next_class';
  lessonId: string;
  /** "Linked Lists", "Final Project Launch + Guided Setup", … */
  lessonTitle: string;
  /** "Today" | "Tomorrow" | "Wed" | "Mon, May 11" */
  whenLabel: string;
  /** SyllabusLessonKind — LECTURE | DISCUSSION | LAB | RECITATION | EXAM | REVIEW | OTHER. */
  lessonKind?: string;
};

export type HeroActionKind =
  | 'practice_concept'
  | 'review_spaced'
  | 'unblock_prereq'
  | 'consolidate_lecture'
  | 'mock_exam'
  | 'rest';

export type CopyMode =
  | 'default'
  | 'late_night' // after 11 PM
  | 'returning' // after 2+ days off
  | 'post_session' // < 1h since last session
  | 'pre_exam' // exam < 24h
  | 'overwhelmed'; // emotional layer triggered

export type FeelingWord =
  | 'ready'
  | 'stretching'
  | 'warming up'
  | 'rested'
  | 'stretched'
  | 'focused';

// ─── Reasoning chain (the "Why this ›" drawer) ────────────────────

export type ReasoningChain = {
  /** "Tactician picked derivatives of trig" */
  summary: string;
  rows: ReasoningRow[];
};

export type ReasoningRow = {
  agentId: string; // 'tactician' | 'diagnostician' | …
  agentDisplayName: string;
  /** One-bullet plain-English signal. */
  signal: string;
  /** Optional reference (e.g., "BKT posterior", "Lec 7"). */
  source?: string;
  /** 0–1 confidence Coach uses to weight the bullet. */
  confidence?: number;
};

export type AgentTraceEntry = {
  agentId: string;
  /** ISO 8601 */
  startedAt: string;
  durationMs: number;
  /** Compact JSON representation of agent IO. */
  io: Record<string, unknown>;
  status: 'ok' | 'error' | 'fallback';
};

// ─── Predictive readiness sparkline ───────────────────────────────

export type PredictiveCurve = {
  conceptId: string;
  /** 7-day projected mastery curve. */
  points: PredictivePoint[];
  current: number; // current mastery, 0–1
  projected: number; // mastery at end of horizon
  horizonDays: number; // typically 7
};

export type PredictivePoint = {
  /** 0 = today, 1 = tomorrow, … */
  dayOffset: number;
  mastery: number; // 0–1
};

// ─── Counterfactual ("what if I skip today?") ─────────────────────

export type CounterfactualProjection = {
  scenario: 'skip_today' | 'skip_week';
  /** Signed delta in projected exam-readiness, e.g. -0.08. */
  projectedReadinessDelta: number;
  examKeyDateId: string;
  /** Coach-written calm copy — never alarmist. */
  copy: string;
};

// ─── Ambient surface (streak + off-stage agent dot) ───────────────

export type AmbientSurface = {
  streak: {
    current: number;
    longest: number;
    type: string; // matches StreakType enum
    state: 'active' | 'broken_today' | 'paused';
  };
  /** Off-stage agents currently doing background work. */
  activeAgents: AmbientAgentActivity[];
};

export type AmbientAgentActivity = {
  agentId: string;
  agentDisplayName: string;
  /** "Atlas is planning your week." */
  workDescription: string;
  startedAt: string;
};

// ─── Session journey (5-block structure) ──────────────────────────

export type JourneyBlock = {
  kind: JourneyBlockKind;
  estimatedMinutes: number;
  questionCount: number;
  conceptIds: string[];
  /** "anchor" / "review" / etc. — for the BlockTitle small-caps. */
  intentLabel: string;
};

export type JourneyBlockKind =
  | 'anchor'
  | 'teach_back'
  | 'review'
  | 'rest'
  | 'stretch'
  | 'reflection';

export type SessionMood = 'calm' | 'ready' | 'tired';

/** Stored on `StudySession.metadata` (new Json column). */
export type SessionMetadata = {
  mood?: SessionMood;
  goalPreviewText?: string;
  blockSequence?: JourneyBlockKind[];
  warmupRetrievalText?: string;
  warmupReflectionScore?: number;
  /**
   * Original action params from `startSessionV3`, persisted so
   * `getSessionStateV3` can rebuild the journey with the right block
   * sizes on every read instead of falling back to fixed defaults.
   * Optional — older sessions without these fields fall back to
   * 25min / 9 questions.
   */
  estimatedMinutes?: number;
  questionCount?: number;
  /** Concept IDs reserved for the review block (mirrors startSessionV3 args). */
  reviewConceptIds?: string[];
};

// ─── Question types (12 + sketch = 13) ────────────────────────────

export type QuestionTypeKey =
  | 'multiple_choice'
  | 'multi_select'
  | 'short_answer'
  | 'open_response'
  | 'math_derivation'
  | 'code'
  | 'drag_rank'
  | 'drag_match'
  | 'spot_error'
  | 'missing_step'
  | 'voice_teach_back'
  | 'graph_interpret'
  | 'sketch'; // NEW (Pillar 9)

// ─── Renderable question (P9 — passed to each per-type renderer) ──

/**
 * The minimal payload every per-type renderer accepts. A row from
 * `SessionQuestion` is normalized into this shape by the question-type
 * router; the renderer doesn't reach back into Prisma.
 */
export type RenderableQuestion = {
  id: string;
  type: QuestionTypeKey;
  /** Plain prompt text (KaTeX-aware where the renderer supports it). */
  prompt: string;
  /** Multiple-choice / multi-select / drag-rank options. */
  options?: string[];
  /** drag-match left/right pairs. */
  matchPairs?: { left: string; right: string }[];
  /** spot-error: the step list with `errorIndex` flagging the bad step. */
  steps?: string[];
  /** missing-step: the steps with one position blanked. */
  blankIndex?: number;
  /** code-question seed. */
  codeStarter?: string;
  /** code-question language hint (e.g., "python", "javascript"). */
  codeLanguage?: string;
  /** math-derivation: optional list of expected step expressions. */
  expectedSteps?: string[];
  /** Generic difficulty hint surfaced by the Pedagogue ribbon. */
  difficulty?: 'easy' | 'medium' | 'hard';
};

/**
 * Discriminated union of per-type answer payloads. The renderer emits
 * one of these via `onChange`; the orchestrator posts it to the answer
 * endpoint.
 */
export type QuestionAnswer =
  | { type: 'multiple_choice'; selectedIndex: number | null }
  | { type: 'multi_select'; selectedIndices: number[] }
  | { type: 'short_answer'; text: string }
  | { type: 'open_response'; text: string }
  | { type: 'math_derivation'; steps: string[] }
  | { type: 'code'; source: string }
  | { type: 'drag_rank'; orderedIndices: number[] }
  | { type: 'drag_match'; pairs: { leftIndex: number; rightIndex: number }[] }
  | { type: 'spot_error'; suspectedIndex: number | null }
  | { type: 'missing_step'; text: string }
  | { type: 'voice_teach_back'; transcript: string; audioBlobUrl?: string }
  | { type: 'graph_interpret'; annotations: { label: string; x: number; y: number }[] }
  | { type: 'sketch'; pngDataUrl: string };

/**
 * Shared props every renderer accepts. The orchestrator owns submit
 * timing; the renderer reports value changes only.
 */
export type QuestionRendererProps<A extends QuestionAnswer = QuestionAnswer> = {
  question: RenderableQuestion;
  value: A | null;
  onChange: (a: A) => void;
  disabled?: boolean;
};

// ─── Analysis Card (5 + Synthetic Peer = 6 sections) ──────────────

/** Stored on `SessionQuestion.analysisJson` (new Json column). */
export type AnalysisCardData = {
  questionId: string;
  isCorrect: boolean;
  /** Coach-written, e.g. "Right on." or "Not quite — and we know why." */
  header: string;
  /** Critic + Diagnostician: "Why it works" or "What happened" */
  whyOrWhatHappened: AnalysisSection;
  /** Pedagogue: a concrete actionable tip. */
  tip: AnalysisSection | null;
  /** Pedagogue: a mnemonic or shortcut. May be null if Pedagogue judges it filler. */
  trick: AnalysisSection | null;
  /** Curator: one specific MaterialChunk citation. */
  referBackTo: ReferBackToSection | null;
  /** Curator + Diagnostician: 3 concept chips routing to the Map. */
  connectsTo: ConnectsToSection;
  /** Diagnostician: only on wrong answers. */
  commonPitfall: AnalysisSection | null;
  /** Synthetic Peer: optional 6th slot, gated by EmotionalTonePreference + misconception is "common". */
  peerVoice: AnalysisSection | null;
  /**
   * Optional self-check verdict from the Verifier agent against the
   * Diagnostician's inference. `null` = not run (e.g., correct answer
   * with nothing to verify, or Verifier disabled). `'pass'` =
   * Diagnostician's call agrees with Verifier's cold re-check.
   * `'flag'` = Verifier surfaced an issue worth showing the student.
   * The UI only renders an indicator when this is `'flag'`.
   */
  verifierVerdict: "pass" | "flag" | null;
  cachedAt: string;
};

export type AnalysisSection = {
  /** Markdown, KaTeX-aware, ≤ 50 words per agent prompt brief. */
  textMarkdown: string;
  /** agentId that produced this section. */
  generatedBy: string;
};

export type ReferBackToSection = AnalysisSection & {
  citationChips: CitationChip[];
};

export type ConnectsToSection = {
  prereqConcept: ConceptChip | null;
  downstreamConcept: ConceptChip | null;
  examConcept: ConceptChip | null;
  generatedBy: string;
};

export type CitationChip = {
  chunkId: string;
  materialTitle: string;
  pageNumber?: number;
  slideIndex?: number;
  /** "Lec 7 · slide 12" — pre-formatted display label. */
  displayLabel: string;
};

export type ConceptChip = {
  conceptId: string;
  conceptName: string;
  masteryState?: 'mastered' | 'in_progress' | 'unstarted';
  /** Set when this chip refers to an upcoming exam. */
  examTitle?: string;
};

// ─── Hint progression ─────────────────────────────────────────────

export type HintLevel = 1 | 2 | 3;

export type HintProgressionState = {
  questionId: string;
  /** Number of hints the student has revealed (0–3). */
  hintsUsed: number;
  /** Pedagogue-generated text for each level the student requested. */
  hints: { level: HintLevel; textMarkdown: string }[];
};

// ─── Knowledge Map ────────────────────────────────────────────────

export type KnowledgeMapData = {
  nodes: MapNode[];
  edges: MapEdge[];
  generatedAt: string;
  /** Per-student mastery overlay: conceptId → mastery 0–100. */
  studentMastery: Record<string, number>;
  /**
   * Syllabus week number that contains "now" (TZ-aware via the
   * syllabus' timeZone). Null = before-term, after-term, or no
   * published syllabus. Drives the "This week" filter chip.
   */
  currentWeekNumber: number | null;
};

export type MapNode = {
  id: string;
  conceptId: string;
  label: string;
  /** Used as X-axis bucket in the default layout. */
  weekIndex: number;
  /** Used as Y-axis bucket in the default layout. */
  prereqDepth: number;
  masteryState: 'mastered' | 'in_progress' | 'unstarted';
  masteryScore: number; // 0–100 (matches ConceptMastery.score)
  examCoverage: ExamCoverage[];
  /**
   * Phase 24 (Pillar 7) — total time the student has spent answering
   * questions on this concept (sum of `SessionQuestion.timeToAnswerMs`
   * across all of their sessions). Drives the "shape of where attention
   * has actually gone" view + the per-node time badge.
   * Always populated by the builder (0 when no time logged).
   */
  timeSpentMs: number;
  /** Set by layoutEngine.ts after force-directed refinement. */
  position?: { x: number; y: number };
};

export type ExamCoverage = {
  examKeyDateId: string;
  examTitle: string;
  /** Share of exam covering this concept, 0–1. */
  weight: number;
};

export type MapEdge = {
  id: string;
  sourceId: string; // prereq
  targetId: string; // dependent
  kind: 'prereq';
};

/** Pillar 7: Time-axis lens — alternative Map projection. */
export type MapTimeProjection = {
  /** conceptId → list of (date, mastery) sample points. */
  trails: Record<string, { date: string; mastery: number }[]>;
  /** conceptId → total minutes spent. */
  timeSpentMinutes: Record<string, number>;
};

/** Pillar 7: Focus Walk — guided tour through prereq chain to a destination. */
export type FocusWalkPlan = {
  destinationConceptId: string;
  destinationConceptName: string;
  /** Ordered list of nodes from foundation → destination. */
  walkSteps: FocusWalkStep[];
  estimatedTotalMinutes: number;
};

export type FocusWalkStep = {
  conceptId: string;
  conceptName: string;
  miniSessionMinutes: number;
  /** Coach-written narration shown between this step and the next. */
  narrationToNext: string | null;
};

// ─── Map filters ──────────────────────────────────────────────────

export type MapFilterKey =
  | 'all'
  | 'foundation'
  | 'this_week'
  | 'on_exam'
  | 'weak'
  | 'mastered';

// ─── Today (Pillar 1) ─────────────────────────────────────────────

export type TodayViewModel = {
  date: string; // ISO date
  dayLabel: string; // "Tuesday · April 30"
  yesterday: YesterdayCard | null;
  todayAction: HeroAction;
  /** "~94% chance of nailing midterm Q3" — null when no exam in horizon. */
  predictionLine: string | null;
  horizon: HorizonItem[];
  preLectureBanner: PreLectureBanner | null;
  reEngagement: ReEngagementPattern | null;
  ambient: AmbientSurface;
};

export type YesterdayCard = {
  /** Coach one-line recap, e.g., "You spent 17 minutes on derivatives — and cleared the chain rule misconception." */
  oneLineRecap: string;
  sessionId: string;
  hadBreakthrough: boolean;
};

export type HorizonItem = {
  /** "Wed", "Thu", "Next week" — days, not dates. */
  whenLabel: string;
  kind: 'lecture' | 'quiz' | 'exam' | 'office_hours' | 'review_window';
  title: string;
  estimatedMinutes?: number;
  href?: string;
};

export type PreLectureBanner = {
  lectureId: string;
  hoursUntil: number;
  topic: string;
  /** Suggested prep minutes (typically 4). */
  prepMinutes: number;
};

// ─── Re-engagement (Pillar 10) ────────────────────────────────────

export type ReEngagementPattern = {
  kind:
    | 'two_days_off'
    | 'five_days_off'
    | 'fourteen_days_off'
    | 'mid_session_resume'
    | 'pre_stressful_week'
    | 'paused_by_user';
  /** Coach-written warm message — never nag-toned. */
  copy: string;
  /** Where to land if the student taps "resume". */
  resumePointHref?: string;
  /** When a student-pause expires (kind === 'paused_by_user'). */
  resumeUntil?: string;
};

// ─── Lecture Companion (Pillar 2) ─────────────────────────────────

export type LectureMomentEvent = {
  type: LectureMomentKind;
  timestampMs: number;
  context?: string; // optional 1-line student note
};

export type LectureMomentKind = 'CONFUSED' | 'CLICKED' | 'BOOKMARKED';

export type PostLectureSessionPlan = {
  lectureId: string;
  recapMarkdown: string;
  /** 2 retrieval Qs targeted at CLICKED moments. */
  retrievalQuestionIds: string[];
  /** 1 misconception-check on CONFUSED moments. */
  misconceptionCheckIds: string[];
  notebookLineDraft: string;
};

// ─── Notebook (Pillar 3) ──────────────────────────────────────────

export type NotebookEntryDraft = {
  studentId: string;
  courseId: string;
  weekIndex: number;
  conceptId?: string;
  lineMarkdown: string;
  source: NotebookSource;
  authoredBy: 'atlas' | 'student';
};

export type NotebookSource = {
  kind: 'session' | 'lecture' | 'chat' | 'manual';
  refId: string;
};

// ─── Read-Along (Pillar 5) ────────────────────────────────────────

export type HighlightAction = 'explain' | 'quiz_me' | 'note_this' | 'confused';

export type ReadAlongChunk = {
  chunkId: string;
  materialId: string;
  pageNumber?: number;
  /** Sanitized HTML; safe to render with dangerouslySetInnerHTML. */
  htmlContent: string;
  hasWorkedExample: boolean;
};

// ─── Exam Runway (Pillar 6) ───────────────────────────────────────

export type ExamRunwayPhase = 'SURVEY' | 'DRILL' | 'MOCK' | 'CALM';

export type ExamRunwayDashboard = {
  examKeyDateId: string;
  examTitle: string;
  examDate: string; // ISO
  daysUntil: number;
  phase: ExamRunwayPhase;
  /** Estimated overall readiness for this exam, 0–1. */
  estimatedReadiness: number;
  weakConcepts: ConceptChip[];
  mockPaperId: string | null;
};

export type MockExamPaperPayload = {
  paperId: string;
  examKeyDateId: string;
  /** Time limit in minutes — mirrors the real exam. */
  timeLimit: number;
  /** Ordered question IDs (SessionQuestion-shaped). */
  questionIds: string[];
};

// ─── Learner Profile (Pillar 4 + 8) ───────────────────────────────

export type LearnerProfileData = {
  rhythms: RhythmsSection;
  patterns: PatternInsight[];
  calibration: CalibrationData;
  emotionalTone: EmotionalTonePreference;
  cohortComparison: CohortComparison | null;
};

export type RhythmsSection = {
  /** ISO weekday names ("Tuesday", "Thursday"). */
  bestDays: string[];
  /** "evenings", "afternoons" — coarse window label. */
  bestTimeWindow: string;
  avgFocusedBlockMinutes: number;
  hardestTime: string; // "Sunday afternoons"
};

export type PatternInsight = {
  /** Coach-written observation, e.g., "You're more confident than accurate on short-answer questions." */
  observationText: string;
  signalKind: 'calibration' | 'pacing' | 'mode_preference' | 'transfer';
  /** What Atlas will do about it ("Calibration drill is queued for Friday."). */
  actionableHint: string;
};

export type CalibrationData = {
  /** confidence - accuracy, signed (positive = overconfident). */
  overallDelta: number;
  /** Per-question-type delta. */
  perTypeDelta: Partial<Record<QuestionTypeKey, number>>;
  /** Time-series for the chart. */
  series: { date: string; confidence: number; accuracy: number }[];
};

export type EmotionalTonePreference = 'direct' | 'warm' | 'coach' | 'quiet';

export type CohortComparison = {
  /** 0–100, student's percentile. */
  studentPercentile: number;
  /** "focus", "consistency", "mastery". */
  metric: string;
  /** "you study 30% more focused than the median CS 47 student". */
  description: string;
};

// ─── Emotional state (Pillar 8 — computed signals) ────────────────

export type EmotionalState = {
  stress: number; // 0–1
  overwhelm: number;
  discouragement: number;
  computedAt: string;
};

// ─── Sketch input (Pillar 9 — 13th question type) ─────────────────

export type SketchSubmission = {
  questionId: string;
  /** PNG data URL ("data:image/png;base64,…"). */
  pngDataUrl: string;
  widthPx: number;
  heightPx: number;
  /** Number of strokes drawn (rough engagement signal). */
  strokeCount: number;
};

// ─── Atlas chat (Pillar 5 backbone) ───────────────────────────────

export type AtlasChatPrompt = {
  /** Rotating contextual prompt for the collapsed AtlasBar. */
  text: string;
  /** Why this prompt — for the small grey caption. */
  reason: string;
  /** Source signal that produced this prompt ("LectureChunk", "tutor_messages", "AgentMemory"). */
  signalSource: string;
};

export type AtlasChatTutorRoute =
  | 'explain_simply'
  | 'im_lost'
  | 'quiz_me'
  | 'homework_help'
  | 'exam_cram'
  | 'study_guide';

// ─── Memory provenance (added on AgentMemory) ─────────────────────

/** Stored on `AgentMemory.provenance` (new Json column). */
export type AgentMemoryProvenance = {
  kind: 'session' | 'chat' | 'lecture' | 'inferred';
  refId?: string;
  /** Best-effort ISO timestamp of the moment that taught this entry. */
  observedAt?: string;
  /** Which agent wrote it. */
  writtenBy: string;
};
