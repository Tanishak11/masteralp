import { describe, expect, it } from "vitest";
import { masterTutorAgent } from "@/lib/agents/definitions/tutors/master";
import { TUTOR_AGENTS, getTutorAgent } from "@/lib/agents/definitions/tutors";

describe("masterTutorAgent", () => {
  it("registers as the 'master' tutor mode", () => {
    expect(TUTOR_AGENTS.master).toBe(masterTutorAgent);
    expect(getTutorAgent("master")).toBe(masterTutorAgent);
  });

  it("uses the canonical agent id 'tutor-master'", () => {
    expect(masterTutorAgent.id).toBe("tutor-master");
  });

  it("exposes retrieve_material + artifact-creation tools", () => {
    expect(masterTutorAgent.toolNames).toContain("retrieve_material");
    expect(masterTutorAgent.toolNames).toContain("create_study_guide");
    expect(masterTutorAgent.toolNames).toContain("create_quiz");
  });

  it("exposes the assignment / assessment / behavior context tools", () => {
    expect(masterTutorAgent.toolNames).toContain("get_upcoming_work");
    expect(masterTutorAgent.toolNames).toContain("get_recent_assessment_attempts");
    expect(masterTutorAgent.toolNames).toContain("get_recent_struggles");
  });

  it("does not grant memory_write or log_event in v1", () => {
    expect(masterTutorAgent.toolNames).not.toContain("memory_write");
    expect(masterTutorAgent.toolNames).not.toContain("log_event");
  });

  it("has memoryWriteTypes empty in v1 (read-only on memory)", () => {
    expect(masterTutorAgent.memoryWriteTypes).toEqual([]);
  });

  it("includes the no-fabrication rule in the system prompt", () => {
    expect(masterTutorAgent.systemPrompt).toMatch(/Never fabricate/i);
    expect(masterTutorAgent.systemPrompt).toMatch(/never invent context/i);
  });

  it("instructs the agent to use create_study_guide / create_quiz instead of inline markdown", () => {
    expect(masterTutorAgent.systemPrompt).toMatch(/create_study_guide/);
    expect(masterTutorAgent.systemPrompt).toMatch(/create_quiz/);
    expect(masterTutorAgent.systemPrompt).toMatch(/Never render a study guide or quiz inline/);
  });

  it("caps maxTokens reasonably (≤ 2400)", () => {
    expect(masterTutorAgent.maxTokens).toBeDefined();
    expect(masterTutorAgent.maxTokens!).toBeLessThanOrEqual(2400);
  });
});
