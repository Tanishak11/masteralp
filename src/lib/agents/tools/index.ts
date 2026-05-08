import type { AgentTool } from "../types";
import { getMasterySnapshotTool } from "./get_mastery_snapshot";
import { getConceptGraphTool } from "./get_concept_graph";
import { getTodayMissionTool } from "./get_today_mission";
import { memoryReadTool } from "./memory_read";
import { memoryWriteTool } from "./memory_write";
import { logEventTool } from "./log_event";
import { retrieveMaterialTool } from "./retrieve_material";
import { getKnowledgeStateTool } from "./get_knowledge_state";
import { getCoverageGapsTool } from "./get_coverage_gaps";
import { analyzeStudentWorkTool } from "./analyze_student_work";
import { runCodeSandboxTool } from "./run_code_sandbox";
import { evalMathExpressionTool } from "./eval_math_expression";
import { getUniversalSkillStateTool } from "./get_universal_skill_state";
import { createStudyGuideTool } from "./create_study_guide";
import { createQuizTool } from "./create_quiz";
import { getUpcomingWorkTool } from "./get_upcoming_work";
import { getRecentAssessmentAttemptsTool } from "./get_recent_assessment_attempts";
import { getRecentStrugglesTool } from "./get_recent_struggles";

/**
 * Master tool registry. The orchestrator picks tools by name from the agent's
 * whitelist (`AgentDef.toolNames`) — agents never see tools they aren't
 * explicitly granted.
 */
export function buildToolRegistry(): Map<string, AgentTool> {
  const tools: AgentTool[] = [
    getMasterySnapshotTool as unknown as AgentTool,
    getConceptGraphTool as unknown as AgentTool,
    getTodayMissionTool as unknown as AgentTool,
    memoryReadTool as unknown as AgentTool,
    memoryWriteTool as unknown as AgentTool,
    logEventTool as unknown as AgentTool,
    retrieveMaterialTool as unknown as AgentTool,
    getKnowledgeStateTool as unknown as AgentTool,
    getCoverageGapsTool as unknown as AgentTool,
    analyzeStudentWorkTool as unknown as AgentTool,
    // Phase 18 — sandbox-backed tools. Examiner uses these to dry-run
    // its own reference solution + math expectedExpression before
    // emitting an extendedType question.
    runCodeSandboxTool as unknown as AgentTool,
    evalMathExpressionTool as unknown as AgentTool,
    // Phase 15 — universal skill graph rollup, read by Strategist (and
    // through it, the Director cascade) for cross-course onboarding boost.
    getUniversalSkillStateTool as unknown as AgentTool,
    // Master tutor — artifact-creation tools. The orchestrator surfaces
    // their results as `event: artifact` SSE frames so the chat UI can
    // render them as ArtifactCards (with "Open full guide" / "Start
    // quiz" affordances) instead of dumping JSON into the bubble.
    createStudyGuideTool as unknown as AgentTool,
    createQuizTool as unknown as AgentTool,
    // Master tutor — student-context tools. These let the chat answer
    // assignment / assessment / behavior questions ("when's the
    // midterm?", "what did I miss on the last quiz?", "why did I get
    // stuck this week?") with grounded answers instead of guesses.
    getUpcomingWorkTool as unknown as AgentTool,
    getRecentAssessmentAttemptsTool as unknown as AgentTool,
    getRecentStrugglesTool as unknown as AgentTool,
  ];
  return new Map(tools.map((t) => [t.name, t]));
}
