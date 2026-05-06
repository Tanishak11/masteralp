/**
 * session-stages-builder — collapse the 6-block session journey into a
 * 3-card "Warm / Focus / Apply" summary the Path tab renders above the
 * Start button.
 *
 * Mapping:
 *   - Warm  = anchor + teach-back   (orient + recall)
 *   - Focus = review + rest + stretch (drill + push)
 *   - Apply = reflection             (consolidate + endpoint)
 *
 * Pure function. Reuses `buildSessionJourney()` so the displayed minutes
 * and question counts match what `startSessionV3` will actually build.
 *
 * Endpoint text is class-anchored when an upcoming lesson exists ("You're
 * ready for tomorrow's lecture on X") and concept-anchored otherwise
 * ("You'll have practiced X"). When neither signal is present we omit
 * the endpoint line — better silent than generic.
 */

import type { HeroAction, JourneyBlock, SessionStageSummary } from "@/lib/types/path";
import { buildSessionJourney } from "@/lib/services/session-journey";
import type { UpcomingClass } from "@/lib/services/upcoming-class";

export type BuildSessionStagesOptions = {
  action: Pick<
    HeroAction,
    "conceptId" | "conceptName" | "estimatedMinutes" | "questionCount"
  >;
  upcomingClass: UpcomingClass | null;
};

export type SessionStagesResult = {
  stages: SessionStageSummary[];
  endpointText: string | undefined;
};

export function buildSessionStages(
  opts: BuildSessionStagesOptions,
): SessionStagesResult {
  const blocks = buildSessionJourney({
    action: {
      conceptId: opts.action.conceptId,
      estimatedMinutes: opts.action.estimatedMinutes,
      questionCount: opts.action.questionCount,
    },
    reviewConceptIds: [],
    targetMinutes: opts.action.estimatedMinutes,
  });

  const warmBlocks = blocks.filter(
    (b) => b.kind === "anchor" || b.kind === "teach_back",
  );
  const focusBlocks = blocks.filter(
    (b) => b.kind === "review" || b.kind === "rest" || b.kind === "stretch",
  );
  const applyBlocks = blocks.filter((b) => b.kind === "reflection");

  const stages: SessionStageSummary[] = [
    {
      id: "warm",
      label: "Warm up",
      description: "Anchor the concept and recall what you already know.",
      estimatedMinutes: sumMinutes(warmBlocks),
      questionCount: sumQuestions(warmBlocks),
    },
    {
      id: "focus",
      label: "Focus",
      description: "Drill the core questions, then stretch a step further.",
      estimatedMinutes: sumMinutes(focusBlocks),
      questionCount: sumQuestions(focusBlocks),
    },
    {
      id: "apply",
      label: "Apply",
      description: "Teach it back and lock in what stuck.",
      estimatedMinutes: sumMinutes(applyBlocks),
      questionCount: sumQuestions(applyBlocks),
    },
  ];

  const endpointText = pickEndpointText(opts);

  return { stages, endpointText };
}

function sumMinutes(blocks: JourneyBlock[]): number {
  return blocks.reduce((acc, b) => acc + b.estimatedMinutes, 0);
}

function sumQuestions(blocks: JourneyBlock[]): number {
  return blocks.reduce((acc, b) => acc + b.questionCount, 0);
}

function pickEndpointText(opts: BuildSessionStagesOptions): string | undefined {
  const lesson = opts.upcomingClass;
  if (lesson) {
    const kindWord = lessonKindWord(lesson.kind);
    return `You're ready for ${lesson.whenLabel.toLowerCase()}'s ${kindWord} on ${lesson.title}.`;
  }
  if (opts.action.conceptName) {
    return `You'll have practiced ${opts.action.conceptName}.`;
  }
  return undefined;
}

function lessonKindWord(kind: string): string {
  switch (kind) {
    case "LECTURE":
      return "lecture";
    case "DISCUSSION":
      return "discussion";
    case "LAB":
      return "lab";
    case "RECITATION":
      return "recitation";
    case "EXAM":
      return "exam";
    case "REVIEW":
      return "review session";
    default:
      return "class";
  }
}
