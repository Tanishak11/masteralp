import type { AgentDef } from "../../types";
import { explainSimplyAgent } from "./explain-simply";
import { imLostAgent } from "./im-lost";
import { quizMeAgent } from "./quiz-me";
import { homeworkHelpAgent } from "./homework-help";
import { examCramAgent } from "./exam-cram";
import { studyGuideAgent } from "./study-guide";
import { masterTutorAgent } from "./master";

export const TUTOR_AGENTS = {
  master: masterTutorAgent,
  explain: explainSimplyAgent,
  lost: imLostAgent,
  quiz: quizMeAgent,
  homework: homeworkHelpAgent,
  cram: examCramAgent,
  guide: studyGuideAgent,
} as const satisfies Record<string, AgentDef>;

export type TutorMode = keyof typeof TUTOR_AGENTS;

export function getTutorAgent(mode: string): AgentDef | null {
  return mode in TUTOR_AGENTS ? TUTOR_AGENTS[mode as TutorMode] : null;
}

export const TUTOR_CARDS: { mode: TutorMode | string; title: string; subtitle: string; available: boolean }[] = [
  { mode: "explain", title: "Explain Simply", subtitle: "Get a concept in plain language", available: true },
  { mode: "lost", title: "I'm Lost", subtitle: "I don't know where to start", available: true },
  { mode: "quiz", title: "Quiz Me", subtitle: "Quick practice on a topic", available: true },
  { mode: "homework", title: "Homework Help", subtitle: "Walk me through a problem (Socratic — no answers)", available: true },
  { mode: "cram", title: "Exam Cram", subtitle: "Focused review for an upcoming exam", available: true },
  { mode: "guide", title: "Build Study Guide", subtitle: "Synthesize a topic into one doc", available: true },
];
