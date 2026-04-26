import type { AgentTool } from "../types";
import { getMasterySnapshotTool } from "./get_mastery_snapshot";
import { getConceptGraphTool } from "./get_concept_graph";
import { getTodayMissionTool } from "./get_today_mission";
import { memoryReadTool } from "./memory_read";
import { memoryWriteTool } from "./memory_write";
import { logEventTool } from "./log_event";
import { retrieveMaterialTool } from "./retrieve_material";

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
  ];
  return new Map(tools.map((t) => [t.name, t]));
}
