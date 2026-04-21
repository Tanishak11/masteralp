import { describe, it, expect } from "vitest";
import { renderPptx } from "@/lib/services/teaching-pack-pptx";

describe("renderPptx", () => {
  it("produces a non-trivial .pptx (PKZIP) buffer", async () => {
    const buf = await renderPptx(
      [
        {
          title: "Branch prediction",
          bullets: ["Static vs dynamic", "BTB role", "Misprediction cost"],
          notes: "Open with the question 'why bother predicting?'",
        },
        {
          title: "Two-bit predictors",
          bullets: ["State machine", "Saturating counter", "Hysteresis benefit"],
          notes: "Sketch the FSM on the board.",
        },
        {
          title: "Wrap-up",
          bullets: ["Key takeaways", "Reading for next class"],
          notes: "",
        },
      ],
      {
        courseCode: "CS 47",
        courseTitle: "Computer Architecture",
        weekLabel: "Week 6: Pipelining and Hazards",
      }
    );

    // PPTX is a zip archive — magic bytes are 50 4B 03 04 ("PK..").
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    expect(buf[2]).toBe(0x03);
    expect(buf[3]).toBe(0x04);
    // Plausibly non-trivial — a real .pptx with 4 slides should comfortably
    // exceed 5KB (XML parts + relationships + content types + theme).
    expect(buf.length).toBeGreaterThan(5_000);
  });

  it("survives slides with empty bullet lists", async () => {
    const buf = await renderPptx(
      [{ title: "Discussion break", bullets: [], notes: "Pause for Q&A." }],
      { courseCode: "CS 47", courseTitle: "Computer Architecture" }
    );
    expect(buf.length).toBeGreaterThan(5_000);
  });
});
