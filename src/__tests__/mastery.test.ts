import { describe, it, expect } from "vitest";
import {
  masteryLevelFromScore,
  readinessLabelFromScore,
  topicMasteryStateFromMetrics,
} from "@/lib/types/mastery";

describe("masteryLevelFromScore", () => {
  it("returns NOT_STARTED for non-positive scores", () => {
    expect(masteryLevelFromScore(0)).toBe("NOT_STARTED");
    expect(masteryLevelFromScore(-5)).toBe("NOT_STARTED");
  });

  it("returns MISCONCEPTION below 15", () => {
    expect(masteryLevelFromScore(1)).toBe("MISCONCEPTION");
    expect(masteryLevelFromScore(14.99)).toBe("MISCONCEPTION");
  });

  it("returns BEGINNING in [15, 35)", () => {
    expect(masteryLevelFromScore(15)).toBe("BEGINNING");
    expect(masteryLevelFromScore(34.9)).toBe("BEGINNING");
  });

  it("returns DEVELOPING in [35, 56)", () => {
    expect(masteryLevelFromScore(35)).toBe("DEVELOPING");
    expect(masteryLevelFromScore(55.9)).toBe("DEVELOPING");
  });

  it("returns PROFICIENT in [56, 80)", () => {
    expect(masteryLevelFromScore(56)).toBe("PROFICIENT");
    expect(masteryLevelFromScore(79.9)).toBe("PROFICIENT");
  });

  it("returns MASTERED at 80 and above", () => {
    expect(masteryLevelFromScore(80)).toBe("MASTERED");
    expect(masteryLevelFromScore(100)).toBe("MASTERED");
  });
});

describe("readinessLabelFromScore", () => {
  it("returns RETAKE_READY at 85+", () => {
    expect(readinessLabelFromScore(85)).toBe("RETAKE_READY");
    expect(readinessLabelFromScore(100)).toBe("RETAKE_READY");
  });

  it("returns NEARLY_READY in [70, 85)", () => {
    expect(readinessLabelFromScore(70)).toBe("NEARLY_READY");
    expect(readinessLabelFromScore(84.9)).toBe("NEARLY_READY");
  });

  it("returns IMPROVING in [50, 70)", () => {
    expect(readinessLabelFromScore(50)).toBe("IMPROVING");
    expect(readinessLabelFromScore(69.9)).toBe("IMPROVING");
  });

  it("returns BUILDING in [25, 50)", () => {
    expect(readinessLabelFromScore(25)).toBe("BUILDING");
    expect(readinessLabelFromScore(49.9)).toBe("BUILDING");
  });

  it("returns NOT_READY below 25", () => {
    expect(readinessLabelFromScore(0)).toBe("NOT_READY");
    expect(readinessLabelFromScore(24.9)).toBe("NOT_READY");
  });
});

describe("topicMasteryStateFromMetrics", () => {
  it("returns NOT_STARTED when there is no practice", () => {
    expect(topicMasteryStateFromMetrics(0, 0, 0, 0)).toBe("NOT_STARTED");
    // Even high-looking values should be ignored if practiceCount === 0
    expect(topicMasteryStateFromMetrics(99, 1, 0, 1)).toBe("NOT_STARTED");
  });

  it("returns MASTERED when accuracy ≥ 85 and calibration ≥ 0.7", () => {
    expect(topicMasteryStateFromMetrics(85, 0.7, 10, 0)).toBe("MASTERED");
    expect(topicMasteryStateFromMetrics(95, 0.9, 5, 0.1)).toBe("MASTERED");
  });

  it("returns STRONG when accuracy ≥ 70 and calibration ≥ 0.5 (but not MASTERED)", () => {
    expect(topicMasteryStateFromMetrics(70, 0.5, 5, 0)).toBe("STRONG");
    expect(topicMasteryStateFromMetrics(84, 0.6, 5, 0)).toBe("STRONG");
  });

  it("returns UNSTABLE for moderate accuracy", () => {
    expect(topicMasteryStateFromMetrics(40, 0.4, 5, 0)).toBe("UNSTABLE");
    expect(topicMasteryStateFromMetrics(60, 0.4, 5, 0)).toBe("UNSTABLE");
  });

  it("returns UNSTABLE when low accuracy but improving with enough practice", () => {
    // accuracy < 40 but trending up with ≥3 practices → UNSTABLE
    expect(topicMasteryStateFromMetrics(30, 0.3, 3, 0.5)).toBe("UNSTABLE");
  });

  it("returns LEARNING for low accuracy with no improvement signal", () => {
    expect(topicMasteryStateFromMetrics(20, 0.3, 5, 0)).toBe("LEARNING");
    expect(topicMasteryStateFromMetrics(10, 0.1, 1, -0.2)).toBe("LEARNING");
  });

  it("returns LEARNING when improvement trend is positive but practice count is too low", () => {
    expect(topicMasteryStateFromMetrics(20, 0.3, 2, 0.5)).toBe("LEARNING");
  });
});
