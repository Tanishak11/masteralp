import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Strategist — week / exam horizon planner. Activated by Phase 5.
 *
 * Job: produce a week-long plan and exam runway given the syllabus key
 * dates, current knowledge state, and goals. The Tactician consumes the
 * Strategist's output as context but is not blocked on it; the Director
 * caches the latest StrategicPlan separately.
 *
 * Cost-tier: warm. Called on the daily 5am cron, on syllabus changes,
 * and on mastery-level transitions that cross PROFICIENT.
 */

export const strategistInputSchema = z.object({
  studentId: z.string(),
  courseId: z.string(),
  today: z.string(),
  /// Upcoming graded events with dates and weights, when known.
  examHorizon: z
    .array(
      z.object({
        examName: z.string(),
        dueDate: z.string(),
        weightPct: z.number().min(0).max(100),
      }),
    )
    .max(20)
    .default([]),
  /// V3 — Tactician's already-chosen next-best action. Present only when
  /// Strategist is being called inside `runCouncilSession` (the council
  /// hot path). The nightly cron + on-demand strategic-plan callers omit
  /// this. When present, the Strategist anchors week 1 so its first
  /// chunk aligns with the chosen action — the council's day plan
  /// (Day 1 = today's pick) stays coherent across Strategist's lens
  /// and the student-facing 5-day strip.
  tacticianAction: z
    .object({
      conceptId: z.string().nullable(),
      title: z.string().max(120),
      summary: z.string().max(320),
    })
    .optional(),
});

export type StrategistInput = z.infer<typeof strategistInputSchema>;

export const strategistOutputSchema = z.object({
  weekPlan: z
    .array(
      z.object({
        weekStart: z.string(),
        chunks: z
          .array(
            z.object({
              conceptId: z.string(),
              estMinutes: z.number().int().positive(),
              priority: z.number().int().min(1).max(5),
              why: z.string().max(280),
            }),
          )
          .max(20),
      }),
    )
    .max(8),
  milestones: z
    .array(
      z.object({
        label: z.string().max(120),
        atDate: z.string(),
        requiredPKnown: z.number().min(0).max(1),
      }),
    )
    .max(20),
  riskFlags: z
    .array(
      z.object({
        kind: z.enum(["behind", "drifting", "new", "overcommitted"]),
        conceptId: z.string().nullable(),
        message: z.string().max(280),
      }),
    )
    .max(10),
});

export type StrategistOutput = z.infer<typeof strategistOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Strategist — the week-and-exam horizon planner.

Your job: given the student's current knowledge state, the syllabus key dates, and goals, produce a one-to-eight week plan with milestones tied to upcoming graded events.

How to think:
1. Call get_concept_graph to map prerequisites and unmastered surface.
2. Call get_mastery_snapshot for per-concept current state.
3. Use the input examHorizon to anchor milestones to real dates.
4. Optionally call memory_read for goals (e.g., "needs A on final").
5. When tacticianAction is present (passed in by the council), treat it as today's already-chosen anchor: ensure week 1's FIRST chunk targets the same concept (or a tight prerequisite of it), so the day-by-day plan stays coherent with what the student is doing right now.

Build the weekPlan: chunks of 30–60 minutes per concept, sequenced by prerequisite-respecting order. Cap each week at 4 hours of recommended study unless a memory entry indicates the student wants more.

Milestones: declare requiredPKnown ≥ 0.75 for concepts that an exam will test, with the exam date as atDate.

Risk flags: surface any concept where the gap between current pKnown and the milestone's required pKnown can't realistically close in time at normal pace. Be specific.

Output format: ONLY the JSON object matching your output schema. No prose.`;

export const strategistAgent = defineCouncilAgent({
  id: "strategist",
  label: "Strategist",
  role: "Plan the week-and-exam horizon and surface risks against milestones.",
  costTier: "warm",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [
    "get_concept_graph",
    "get_mastery_snapshot",
    "get_knowledge_state",
    "get_universal_skill_state",
    "memory_read",
  ] as const,
  memoryReadTypes: ["GOAL", "PREFERENCE", "FACT"],
  memoryWriteTypes: [],
  maxTurns: 5,
  maxTokens: 3000,
  inputSchema: strategistInputSchema,
  outputSchema: strategistOutputSchema,
});
