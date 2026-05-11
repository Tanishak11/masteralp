/**
 * The Council — seven specialist agents.
 *
 * Wired live in Phase 3+:
 *   - Tactician      (hot — Phase 3 hot path)
 *   - Strategist     (warm — Phase 5)
 *   - Diagnostician  (hot — Phase 2 in-session loop, Phase 13 cohort)
 *   - Pedagogue      (hot — Phase 2)
 *   - Curator        (warm — Phase 5+)
 *   - Coach          (hot — Phase 6 nudges, Phase 35 density)
 *   - Examiner       (heavy — Phase 7)
 *
 * All seven definitions live behind a typed CouncilAgentDef. The
 * `councilCall` dispatcher in `../../council/dispatch.ts` is the only
 * entry point — direct `runAgent` against a council agent is allowed
 * for tests but never in production code.
 */

export { tacticianAgent, tacticianInputSchema } from "./tactician";
export type { TacticianInput } from "./tactician";

export { strategistAgent, strategistInputSchema, strategistOutputSchema } from "./strategist";
export type { StrategistInput, StrategistOutput } from "./strategist";

// V3.1 — lean in-band variant of Strategist for the council hot path.
// The full strategistAgent above is unchanged and still drives the
// nightly cron + strategic-plan.ts caller.
export {
  strategistInBandAgent,
  strategistInBandInputSchema,
  strategistInBandOutputSchema,
} from "./strategist-in-band";
export type {
  StrategistInBandInput,
  StrategistInBandOutput,
} from "./strategist-in-band";

export { diagnosticianAgent, diagnosticianInputSchema, diagnosticianOutputSchema } from "./diagnostician";
export type { DiagnosticianInput, DiagnosticianOutput } from "./diagnostician";

export { pedagogueAgent, pedagogueInputSchema, pedagogueOutputSchema } from "./pedagogue";
export type { PedagogueInput, PedagogueOutput } from "./pedagogue";

export { curatorAgent, curatorInputSchema, curatorOutputSchema } from "./curator";
export type { CuratorInput, CuratorOutput } from "./curator";

export { coachAgent, coachInputSchema, coachOutputSchema } from "./coach";
export type { CoachInput, CoachOutput } from "./coach";

// Phase 17 — Coach Recap. One-glance YESTERDAY headline on /today.
export {
  coachRecapAgent,
  coachRecapInputSchema,
  coachRecapOutputSchema,
} from "./coach-recap";
export type { CoachRecapInput, CoachRecapOutput } from "./coach-recap";

// Phase 17 — Coach Today. Forward-looking TODAY action body on /today.
export {
  coachTodayAgent,
  coachTodayInputSchema,
  coachTodayOutputSchema,
} from "./coach-today";
export type { CoachTodayInput, CoachTodayOutput } from "./coach-today";

// Phase 18 — Coach Consolidation. Post-lecture recap + notebook line.
export {
  coachConsolidationAgent,
  coachConsolidationInputSchema,
  coachConsolidationOutputSchema,
} from "./coach-consolidation";
export type {
  CoachConsolidationInput,
  CoachConsolidationOutput,
} from "./coach-consolidation";

// Phase 19 — Coach Distill. Evergreen Notebook line at session close.
export {
  coachDistillAgent,
  coachDistillInputSchema,
  coachDistillOutputSchema,
} from "./coach-distill";
export type {
  CoachDistillInput,
  CoachDistillOutput,
} from "./coach-distill";

// Phase 18 — Lecture Quick Check. Single MCQ on the post-lecture screen.
export {
  lectureQuickCheckAgent,
  lectureQuickCheckInputSchema,
  lectureQuickCheckOutputSchema,
} from "./lecture-quick-check";
export type {
  LectureQuickCheckInput,
  LectureQuickCheckOutput,
} from "./lecture-quick-check";

// Phase 18 — Lecture Prep. Pre-lecture primer + 3 priming MCQs (Act 1).
export {
  lecturePrepAgent,
  lecturePrepInputSchema,
  lecturePrepOutputSchema,
} from "./lecture-prep";
export type { LecturePrepInput, LecturePrepOutput } from "./lecture-prep";

// Phase 22 (Pillar 4) — Coach Patterns. "Atlas has noticed…" bullets on /coach.
export {
  coachPatternsAgent,
  coachPatternsInputSchema,
  coachPatternsOutputSchema,
} from "./coach-patterns";
export type {
  CoachPatternsInput,
  CoachPatternsOutput,
} from "./coach-patterns";

// Phase 24 (Pillar 10) — Coach Dormant Re-entry. Personalized welcome
// line on the ReengagementBanner after 14+ days away.
export {
  coachDormantReentryAgent,
  coachDormantReentryInputSchema,
  coachDormantReentryOutputSchema,
} from "./coach-dormant-reentry";
export type {
  CoachDormantReentryInput,
  CoachDormantReentryOutput,
} from "./coach-dormant-reentry";

export { examinerAgent, examinerInputSchema, examinerOutputSchema } from "./examiner";
export type { ExaminerInput, ExaminerOutput } from "./examiner";

export { criticAgent, criticInputSchema, criticOutputSchema } from "./critic";
export type { CriticInput, CriticOutput } from "./critic";

// Phase 26 — Verifier. Selective second-look on high-stakes upstream outputs.
export { verifierAgent, verifierInputSchema, verifierOutputSchema } from "./verifier";
export type { VerifierInput, VerifierOutput } from "./verifier";

// Phase 24 — Bootstrap Council. Cold-start trio for day-one course skeleton.
export {
  curriculumArchitectAgent,
  curriculumArchitectInputSchema,
  curriculumArchitectOutputSchema,
} from "./bootstrap/curriculum-architect";
export type {
  CurriculumArchitectInput,
  CurriculumArchitectOutput,
} from "./bootstrap/curriculum-architect";

export {
  misconceptionHypothesizerAgent,
  misconceptionHypothesizerInputSchema,
  misconceptionHypothesizerOutputSchema,
} from "./bootstrap/misconception-hypothesizer";
export type {
  MisconceptionHypothesizerInput,
  MisconceptionHypothesizerOutput,
} from "./bootstrap/misconception-hypothesizer";

export {
  questionComposerColdstartAgent,
  questionComposerColdstartInputSchema,
  questionComposerColdstartOutputSchema,
} from "./bootstrap/question-composer-coldstart";
export type {
  QuestionComposerColdstartInput,
  QuestionComposerColdstartOutput,
} from "./bootstrap/question-composer-coldstart";

// Phase 12 — Meta-Prompter. Generates candidate replacement system prompts
// for underperforming council agents. Invoked nightly by the eval optimizer.
export {
  metaPrompterAgent,
  metaPrompterInputSchema,
  metaPrompterOutputSchema,
} from "./meta-prompter";
export type {
  MetaPrompterInput,
  MetaPrompterOutput,
} from "./meta-prompter";

// Phase 18 — Open-Response Grader. Per-criterion rubric grading for
// CODE / MATH_DERIVATION / PROOF / OPEN_RESPONSE_RUBRIC questions.
export {
  openResponseGraderAgent,
  openResponseGraderInputSchema,
  openResponseGraderOutputSchema,
} from "./open-response-grader";
export type {
  OpenResponseGraderInput,
  OpenResponseGraderOutput,
} from "./open-response-grader";

// Phase 13 — Class Strategist. Cohort-level reasoning agent powering
// the Class Brain dashboard's "suggested in-lecture interventions".
export {
  classStrategistAgent,
  classStrategistInputSchema,
  classStrategistOutputSchema,
} from "./class-strategist";
export type {
  ClassStrategistInput,
  ClassStrategistOutput,
} from "./class-strategist";

// Phase 14 — Lecture Copilot. Real-time whisper-card advisor.
export {
  lectureCopilotAgent,
  lectureCopilotInputSchema,
  lectureCopilotOutputSchema,
} from "./lecture-copilot";
export type {
  LectureCopilotInput,
  LectureCopilotOutput,
} from "./lecture-copilot";

// Phase 19 — Synthetic Peer. Plays a curious peer student in
// /student/peer/synthetic chats. Never lectures, never reveals answers.
export { syntheticPeerAgent } from "./synthetic-peer";
