/**
 * Student-facing translation of internal agent tool names. Used by the live
 * activity overlay, the trace drawer, and any UI that surfaces "what the agent
 * is doing right now". Keep labels short, plain, and in the second person.
 *
 * Synthetic labels (prefixed with `__`) cover steps that are not real tools:
 * - __syllabus_read   — derived; emitted when the planner first inspects today's plan
 * - __planner_thinking — generic "Planning next best topics" while the model reasons
 * - __guardrail       — wraps a validateResponse() call (see orchestrator-stream)
 */

export type ToolLabel = {
  /// Short verb phrase, second person. Renders as the row title in the overlay.
  label: string;
  /// One-sentence rationale shown on hover or as a sub-line.
  description: string;
  /// Lucide-style icon name. Components import the icon by string lookup.
  icon: ToolIcon;
};

export type ToolIcon =
  | "book-open"
  | "graph"
  | "calendar"
  | "search"
  | "brain"
  | "save"
  | "log"
  | "shield-check"
  | "sparkles"
  | "scroll";

export const TOOL_LABELS: Record<string, ToolLabel> = {
  // Real tools (must match name fields in src/lib/agents/tools/*.ts)
  get_mastery_snapshot: {
    label: "Checking your progress",
    description: "Reading your latest mastery scores across every concept.",
    icon: "graph",
  },
  get_concept_graph: {
    label: "Mapping prerequisites",
    description: "Walking the prerequisite graph to find what's safe to study next.",
    icon: "graph",
  },
  get_today_mission: {
    label: "Reading your study plan",
    description: "Pulling today's missions from the active study plan.",
    icon: "calendar",
  },
  retrieve_material: {
    label: "Reading your course materials",
    description: "Searching your professor's slides, notes, and readings.",
    icon: "book-open",
  },
  memory_read: {
    label: "Recalling what I know about you",
    description: "Reviewing past misconceptions, preferences, and goals.",
    icon: "brain",
  },
  memory_write: {
    label: "Saving learning insight",
    description: "Storing what I just learned about how you study.",
    icon: "save",
  },
  log_event: {
    label: "Logging event",
    description: "Recording an event for analytics.",
    icon: "log",
  },

  // Synthetic events (emitted by stream wrappers, not by tool calls)
  __syllabus_read: {
    label: "Reading syllabus",
    description: "Looking at upcoming exams and weighting per topic.",
    icon: "scroll",
  },
  __planner_thinking: {
    label: "Planning next best topics",
    description: "Weighing impact, prereqs, and your time budget.",
    icon: "sparkles",
  },
  __guardrail: {
    label: "Checking answer quality",
    description: "Verifying the response is on-task and accurate before showing it.",
    icon: "shield-check",
  },
} as const;

const FALLBACK: ToolLabel = {
  label: "Working on your path",
  description: "Running an internal step.",
  icon: "sparkles",
};

/**
 * Translate a raw tool name to a student-facing label. Returns a generic
 * fallback for unknown tools so the UI never displays a raw snake_case name.
 */
export function translateTool(name: string): ToolLabel {
  return TOOL_LABELS[name] ?? FALLBACK;
}

/**
 * The canonical 7-step narrative shown in the live activity overlay. Every
 * cold-start path generation walks through these in order; the overlay
 * advances based on stream events but always shows all 7.
 */
export const ACTIVITY_NARRATIVE: readonly string[] = [
  "__syllabus_read",
  "retrieve_material",
  "get_mastery_snapshot",
  "memory_read",
  "__planner_thinking",
  "__guardrail",
  "memory_write",
] as const;
