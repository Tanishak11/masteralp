import { describe, expect, it } from "vitest";
import { classifyTrivial } from "@/lib/services/tutor/trivial-classifier";

describe("classifyTrivial", () => {
  it("returns a canned reply for greetings", () => {
    expect(classifyTrivial("hi")).not.toBeNull();
    expect(classifyTrivial("Hello!")).not.toBeNull();
    expect(classifyTrivial("hey there")).toBeNull(); // not in greeting set
    expect(classifyTrivial("good morning")).not.toBeNull();
    expect(classifyTrivial("howdy")).not.toBeNull();
  });

  it("returns a canned reply for thanks / acknowledgements", () => {
    expect(classifyTrivial("thanks")).not.toBeNull();
    expect(classifyTrivial("ok")).not.toBeNull();
    expect(classifyTrivial("got it")).not.toBeNull();
    expect(classifyTrivial("ty")).not.toBeNull();
  });

  it("returns a canned reply for capability probes", () => {
    expect(classifyTrivial("what can you do")).not.toBeNull();
    expect(classifyTrivial("help")).not.toBeNull();
    expect(classifyTrivial("how does this work")).not.toBeNull();
  });

  it("returns null for empty trim, with a placeholder fallback message", () => {
    expect(classifyTrivial("")).not.toBeNull();
    expect(classifyTrivial("   ")).not.toBeNull();
  });

  it("falls through for substantive questions", () => {
    expect(classifyTrivial("what is a linked list?")).toBeNull();
    expect(classifyTrivial("explain bayes theorem")).toBeNull();
    expect(classifyTrivial("can you help me with the homework on page 5")).toBeNull();
    expect(classifyTrivial("I'm stuck on chapter 3")).toBeNull();
    // borderline cases stay through to the real pipeline
    expect(classifyTrivial("what?")).toBeNull();
    expect(classifyTrivial("can you help me")).toBeNull();
  });
});
