import { describe, it, expect, vi } from "vitest";

// The module under test transitively imports services/events → services/event-bus,
// which has a dynamic import of @google-cloud/pubsub that vite tries to statically
// resolve. Stub the side-effect modules so only the pure functions load.
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/services/events", () => ({
  logEvent: vi.fn(),
  logEventsBatch: vi.fn(),
}));
vi.mock("@/lib/services/event-bus", () => ({
  publishEvents: vi.fn(),
}));

import {
  calculatePoints,
  isWellCalibrated,
  isOverconfident,
  isUnderconfident,
} from "@/lib/services/gamification-scoring";
import { DEFAULT_SCORING } from "@/lib/types/gamification";

describe("calculatePoints", () => {
  it("awards correct base points for a confident correct answer (MEDIUM)", () => {
    // confidence 5, correct → 20; MEDIUM multiplier 1.2 → 24
    expect(calculatePoints(true, 5, "MEDIUM")).toBe(24);
  });

  it("awards correct base points for a confident correct answer (HARD)", () => {
    // confidence 5, correct → 20; HARD multiplier 1.5 → 30
    expect(calculatePoints(true, 5, "HARD")).toBe(30);
  });

  it("awards EASY base points without inflation", () => {
    // confidence 4, correct → 18; EASY multiplier 1.0 → 18
    expect(calculatePoints(true, 4, "EASY")).toBe(18);
  });

  it("penalises a confident wrong answer more than an unconfident one", () => {
    const confidentWrong = calculatePoints(false, 5, "MEDIUM");
    const unconfidentWrong = calculatePoints(false, 1, "MEDIUM");
    expect(confidentWrong).toBeLessThan(unconfidentWrong);
    // confidence 5, wrong → -14; MEDIUM 1.2 → -17 (rounded)
    expect(confidentWrong).toBe(-17);
    // confidence 1, wrong → -3; MEDIUM 1.2 → -4 (rounded)
    expect(unconfidentWrong).toBe(-4);
  });

  it("clamps confidence below 1 to 1", () => {
    expect(calculatePoints(true, 0, "MEDIUM")).toBe(
      Math.round(DEFAULT_SCORING.correct[1] * 1.2)
    );
    expect(calculatePoints(true, -5, "MEDIUM")).toBe(
      Math.round(DEFAULT_SCORING.correct[1] * 1.2)
    );
  });

  it("clamps confidence above 5 to 5", () => {
    expect(calculatePoints(true, 6, "MEDIUM")).toBe(
      Math.round(DEFAULT_SCORING.correct[5] * 1.2)
    );
    expect(calculatePoints(true, 99, "MEDIUM")).toBe(
      Math.round(DEFAULT_SCORING.correct[5] * 1.2)
    );
  });

  it("falls back to MEDIUM multiplier for unknown difficulty", () => {
    expect(calculatePoints(true, 5, "INSANE")).toBe(
      calculatePoints(true, 5, "MEDIUM")
    );
  });

  it("respects a custom scoring config", () => {
    const custom = {
      correct: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 },
      wrong: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      difficultyMultiplier: { EASY: 1, MEDIUM: 1, HARD: 1 },
    };
    expect(calculatePoints(true, 3, "MEDIUM", custom)).toBe(3);
    expect(calculatePoints(false, 5, "HARD", custom)).toBe(0);
  });
});

describe("isWellCalibrated", () => {
  it("counts confident correct answers (4–5) as calibrated", () => {
    expect(isWellCalibrated(true, 4)).toBe(true);
    expect(isWellCalibrated(true, 5)).toBe(true);
  });

  it("counts neutral correct answers (3) as calibrated", () => {
    expect(isWellCalibrated(true, 3)).toBe(true);
  });

  it("counts unsure wrong answers (1–2) as calibrated", () => {
    expect(isWellCalibrated(false, 1)).toBe(true);
    expect(isWellCalibrated(false, 2)).toBe(true);
  });

  it("does NOT count overconfident wrong answers as calibrated", () => {
    expect(isWellCalibrated(false, 4)).toBe(false);
    expect(isWellCalibrated(false, 5)).toBe(false);
  });

  it("does NOT count underconfident correct answers as calibrated", () => {
    expect(isWellCalibrated(true, 1)).toBe(false);
    expect(isWellCalibrated(true, 2)).toBe(false);
  });
});

describe("isOverconfident", () => {
  it("flags wrong answers given with confidence ≥ 4", () => {
    expect(isOverconfident(false, 4)).toBe(true);
    expect(isOverconfident(false, 5)).toBe(true);
  });

  it("does not flag correct answers regardless of confidence", () => {
    expect(isOverconfident(true, 5)).toBe(false);
    expect(isOverconfident(true, 4)).toBe(false);
  });

  it("does not flag low-confidence wrong answers", () => {
    expect(isOverconfident(false, 1)).toBe(false);
    expect(isOverconfident(false, 3)).toBe(false);
  });
});

describe("isUnderconfident", () => {
  it("flags correct answers given with confidence ≤ 2", () => {
    expect(isUnderconfident(true, 1)).toBe(true);
    expect(isUnderconfident(true, 2)).toBe(true);
  });

  it("does not flag confident correct answers", () => {
    expect(isUnderconfident(true, 3)).toBe(false);
    expect(isUnderconfident(true, 5)).toBe(false);
  });

  it("does not flag wrong answers regardless of confidence", () => {
    expect(isUnderconfident(false, 1)).toBe(false);
    expect(isUnderconfident(false, 5)).toBe(false);
  });
});
