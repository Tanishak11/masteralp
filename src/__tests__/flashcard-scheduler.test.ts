import { describe, it, expect } from "vitest";
import {
  scheduleNext,
  newReviewState,
  formatNextReview,
  type Grade,
} from "@/lib/services/flashcard-scheduler";

const NOW = new Date("2026-04-21T12:00:00Z");

describe("newReviewState", () => {
  it("starts due immediately with default ease", () => {
    const s = newReviewState();
    expect(s.easeFactor).toBe(2.5);
    expect(s.intervalDays).toBe(0);
    expect(s.repetitions).toBe(0);
    expect(s.lastGrade).toBeNull();
  });
});

describe("scheduleNext", () => {
  it("Again resets repetitions and schedules ~10 min later", () => {
    const s = scheduleNext(
      { ...newReviewState(), repetitions: 3, intervalDays: 6, easeFactor: 2.5 },
      0,
      NOW,
    );
    expect(s.repetitions).toBe(0);
    expect(s.intervalDays).toBe(0);
    expect(s.dueAt.getTime()).toBe(NOW.getTime() + 10 * 60 * 1000);
    expect(s.easeFactor).toBeCloseTo(2.3, 2);
  });

  it("first Good review schedules 1 day out", () => {
    const s = scheduleNext(newReviewState(), 2, NOW);
    expect(s.repetitions).toBe(1);
    expect(s.intervalDays).toBe(1);
    expect(s.easeFactor).toBe(2.5);
  });

  it("second Good review schedules 6 days out", () => {
    const r1 = scheduleNext(newReviewState(), 2, NOW);
    const r2 = scheduleNext(r1, 2, addDays(NOW, 1));
    expect(r2.repetitions).toBe(2);
    expect(r2.intervalDays).toBe(6);
  });

  it("third Good multiplies by ease factor", () => {
    const r1 = scheduleNext(newReviewState(), 2, NOW);
    const r2 = scheduleNext(r1, 2, addDays(NOW, 1));
    const r3 = scheduleNext(r2, 2, addDays(NOW, 7));
    expect(r3.intervalDays).toBe(15);
  });

  it("Hard grade lowers ease factor and slows growth", () => {
    const good = scheduleNext(newReviewState(), 2, NOW);
    const hard = scheduleNext(good, 1, addDays(NOW, 1));
    expect(hard.easeFactor).toBeCloseTo(2.36, 2);
    expect(hard.intervalDays).toBe(3);
  });

  it("Easy grade raises ease factor", () => {
    const good = scheduleNext(newReviewState(), 2, NOW);
    const easy = scheduleNext(good, 3, addDays(NOW, 1));
    expect(easy.easeFactor).toBeCloseTo(2.6, 2);
    expect(easy.intervalDays).toBe(6);
  });

  it("clamps easeFactor at 1.3 after many Again", () => {
    let s = newReviewState();
    for (let i = 0; i < 20; i++) s = scheduleNext(s, 0, NOW);
    expect(s.easeFactor).toBe(1.3);
  });

  it("clamps easeFactor at 3.0 after many Easy", () => {
    let s = newReviewState();
    for (let i = 0; i < 20; i++) s = scheduleNext(s, 3, NOW);
    expect(s.easeFactor).toBe(3.0);
  });

  it("caps interval at 180 days", () => {
    const s = scheduleNext(
      { ...newReviewState(), repetitions: 5, intervalDays: 100, easeFactor: 3.0 },
      3,
      NOW,
    );
    expect(s.intervalDays).toBeLessThanOrEqual(180);
  });

  it("records grade and lastReviewedAt", () => {
    const grades: Grade[] = [0, 1, 2, 3];
    for (const g of grades) {
      const s = scheduleNext(newReviewState(), g, NOW);
      expect(s.lastGrade).toBe(g);
      expect(s.lastReviewedAt).toEqual(NOW);
    }
  });

  it("Again after many successes resets repetitions to 0", () => {
    let s = newReviewState();
    for (let i = 0; i < 5; i++) s = scheduleNext(s, 2, NOW);
    expect(s.repetitions).toBe(5);
    const failed = scheduleNext(s, 0, NOW);
    expect(failed.repetitions).toBe(0);
    expect(failed.intervalDays).toBe(0);
  });
});

describe("formatNextReview", () => {
  it("handles minutes", () => {
    expect(formatNextReview(addMinutes(NOW, 30), NOW)).toBe("30m");
  });
  it("handles hours", () => {
    expect(formatNextReview(addMinutes(NOW, 180), NOW)).toBe("3h");
  });
  it("handles days", () => {
    expect(formatNextReview(addDays(NOW, 7), NOW)).toBe("7d");
  });
  it("handles past-due", () => {
    expect(formatNextReview(addMinutes(NOW, -5), NOW)).toBe("now");
  });
});

function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}
function addMinutes(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 60_000);
}
