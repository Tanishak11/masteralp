/**
 * UX Wave 8 — Public-facing council agent registry.
 *
 * Curated list of the 14 agents we surface on `/agents` (public) and
 * `/student/agents` (authed with per-user activity). Each entry maps
 * to a real agent definition under `lib/agents/definitions/council/`
 * but exposes only the fields safe for marketing + transparency:
 *  - id (slug)
 *  - label (display name)
 *  - class (planner / tutor / verifier / cohort / cold-start)
 *  - description (one-paragraph human explanation)
 *  - sampleInput / sampleOutput (sanitized illustration)
 *  - patentRef (Atlas patent claim id, when applicable)
 *  - phase (which backend phase wired the agent live)
 *
 * The authed surface adds `lastTouchedTs` from LearningEvent rows; the
 * public surface omits it. Single source of truth for both pages.
 */

export type AgentClass = "planner" | "tutor" | "verifier" | "cohort" | "cold-start" | "ops";

export interface AgentTransparencyCard {
  id: string;
  label: string;
  class: AgentClass;
  description: string;
  sampleInput: string;
  sampleOutput: string;
  patentRef?: string;
  phase: string;
}

export const AGENT_CARDS: AgentTransparencyCard[] = [
  {
    id: "tactician",
    label: "Tactician",
    class: "tutor",
    description:
      "The hot-path agent inside every session. Picks the next question phase + concept based on what just happened — your last answer, your confidence, the time you took.",
    sampleInput: "{ phase: 'WARMUP', lastConfidence: 3, msSinceStart: 12000 }",
    sampleOutput: "{ nextPhase: 'QUESTION', nextConceptId: 'recursion-base-case' }",
    patentRef: "P3",
    phase: "Phase 3",
  },
  {
    id: "strategist",
    label: "Strategist",
    class: "planner",
    description:
      "Plans the week. Reads your mastery + the syllabus + nearby deadlines, then proposes a Mon→Sun schedule of concepts to cover. Refreshes every ~30 minutes or on demand.",
    sampleInput: "{ courseId, currentWeek: 7, weakest: ['recursion'], examIn: 9 }",
    sampleOutput: "{ days: [ { date, concepts: [...] } ] }",
    patentRef: "P5",
    phase: "Phase 5",
  },
  {
    id: "diagnostician",
    label: "Diagnostician",
    class: "tutor",
    description:
      "Reads a wrong answer + your reasoning trace and names the misconception. Drives the in-session 'this is the gap' explanation and feeds the cohort intelligence layer.",
    sampleInput: "{ questionId, answer: 'A', confidence: 4, transcript: '…' }",
    sampleOutput: "{ misconception: 'conflates iteration with recursion', evidence: [...] }",
    patentRef: "P2",
    phase: "Phase 2 / 13",
  },
  {
    id: "pedagogue",
    label: "Pedagogue",
    class: "tutor",
    description:
      "Composes the explanation you read. Picks examples grounded in your course materials and adapts the analogy to your learning style preference.",
    sampleInput: "{ conceptId, learningStyle: 'visual', materialChunks: [...] }",
    sampleOutput: "{ markdown: '…', citations: [...] }",
    patentRef: "P2",
    phase: "Phase 2",
  },
  {
    id: "curator",
    label: "Curator",
    class: "planner",
    description:
      "Maintains your knowledge graph. Decides which course concepts roll up to which universal concepts and how strong each link is.",
    sampleInput: "{ studentId, recentEvidence: [...] }",
    sampleOutput: "{ universalLinks: [{ universalId, courseConceptId, weight }] }",
    phase: "Phase 5+",
  },
  {
    id: "coach",
    label: "Coach",
    class: "tutor",
    description:
      "Writes the nudges that land in your inbox — review-due, deadline pressure, streak save, win celebration. Tunes density to your reaction history.",
    sampleInput: "{ kind: 'FORGETTING_DUE', concepts: [...], lastActiveAt }",
    sampleOutput: "{ headline, body, urgency: 'MED' }",
    patentRef: "P6",
    phase: "Phase 6 / 35",
  },
  {
    id: "examiner",
    label: "Examiner",
    class: "tutor",
    description:
      "Generates new questions when the bank runs thin. Targets a specific misconception or BKT band and validates each candidate against the rubric before serving it.",
    sampleInput: "{ conceptId, targetBKT: [0.55, 0.7], misconceptionId? }",
    sampleOutput: "{ question, options, correctIndex, rationale }",
    patentRef: "P7",
    phase: "Phase 7",
  },
  {
    id: "critic",
    label: "Critic",
    class: "verifier",
    description:
      "Selective second-look agent. Reads upstream output (Examiner question, Pedagogue explanation) and either passes or flags with a one-sentence concern.",
    sampleInput: "{ targetAgent: 'examiner', payload: { ... } }",
    sampleOutput: "{ verdict: 'PASS' | 'FLAG', concern? }",
    phase: "Phase 26",
  },
  {
    id: "verifier",
    label: "Verifier",
    class: "verifier",
    description:
      "The shield. Re-checks high-stakes outputs — grades, credentials, mastery jumps — and refuses to forward anything it can't sign off on. You see the badge that proves it ran.",
    sampleInput: "{ kind: 'CREDENTIAL', candidate: { ... }, evidence: [...] }",
    sampleOutput: "{ result: 'PASS', signature: '0x…', merkleRoot: '0x…' }",
    patentRef: "P26",
    phase: "Phase 26",
  },
  {
    id: "meta-prompter",
    label: "Meta-Prompter",
    class: "ops",
    description:
      "Nightly optimizer. Looks at agents whose evals dipped and proposes candidate replacement system prompts. The eval harness then A/B tests promotions.",
    sampleInput: "{ targetAgent: 'pedagogue', recentScores: [0.71, 0.68] }",
    sampleOutput: "{ candidatePrompts: ['…', '…'] }",
    patentRef: "P12",
    phase: "Phase 12",
  },
  {
    id: "open-response-grader",
    label: "Open-Response Grader",
    class: "verifier",
    description:
      "Grades free-text + code + math derivations against per-criterion rubrics. Each rubric line returns a score + a one-sentence reason; the Verifier double-checks before posting.",
    sampleInput: "{ rubric, response: '…' }",
    sampleOutput: "{ score: 0.82, perCriterion: [...] }",
    patentRef: "P18",
    phase: "Phase 18",
  },
  {
    id: "class-strategist",
    label: "Class Strategist",
    class: "cohort",
    description:
      "Cohort-level reasoning. Reads aggregate confidence + mastery + misconception clusters and suggests in-lecture interventions for the professor.",
    sampleInput: "{ courseId, snapshot: { ... } }",
    sampleOutput: "{ interventions: [{ kind, concept, why }] }",
    patentRef: "P13",
    phase: "Phase 13",
  },
  {
    id: "lecture-copilot",
    label: "Lecture Copilot",
    class: "cohort",
    description:
      "Real-time whisper cards during a live lecture. Triggers on pulse drops, silence, concept drift, or engagement spikes — surfaces a one-sentence cue to the podium.",
    sampleInput: "{ recentChunks: [...], avgConfidence: 2.9 }",
    sampleOutput: "{ trigger: 'pulse_drop', cue: '…' }",
    patentRef: "P14",
    phase: "Phase 14",
  },
  {
    id: "synthetic-peer",
    label: "Synthetic Peer",
    class: "tutor",
    description:
      "Plays a curious peer student. Never lectures, never gives answers — asks questions, agrees, disagrees, and prompts you to teach back. The mascot acts as its avatar.",
    sampleInput: "{ topic, studentLevel: 'mid-week', tone: 'curious' }",
    sampleOutput: "{ peerMessage: 'Wait — does that base case ever get hit?' }",
    patentRef: "P19",
    phase: "Phase 19",
  },
];

export function listAgents(): AgentTransparencyCard[] {
  return AGENT_CARDS;
}

export function getAgentClasses(): AgentClass[] {
  return ["planner", "tutor", "verifier", "cohort", "cold-start", "ops"];
}
