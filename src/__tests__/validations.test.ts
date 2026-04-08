import { describe, it, expect } from "vitest";
import {
  joinCourseSchema,
  updateProfileSchema,
  explainRequestSchema,
  bulkEnrollSchema,
} from "@/lib/validations";

describe("joinCourseSchema", () => {
  it("accepts a valid join code", () => {
    const result = joinCourseSchema.safeParse({ code: "ABC123" });
    expect(result.success).toBe(true);
  });

  it("rejects a code shorter than 4 chars", () => {
    const result = joinCourseSchema.safeParse({ code: "AB" });
    expect(result.success).toBe(false);
  });

  it("rejects missing code", () => {
    const result = joinCourseSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe("updateProfileSchema", () => {
  it("accepts a valid name", () => {
    const result = updateProfileSchema.safeParse({ name: "John Doe" });
    expect(result.success).toBe(true);
  });

  it("rejects a name that is too short", () => {
    const result = updateProfileSchema.safeParse({ name: "" });
    expect(result.success).toBe(false);
  });

  it("rejects a name that is too long", () => {
    const result = updateProfileSchema.safeParse({ name: "A".repeat(101) });
    expect(result.success).toBe(false);
  });
});

describe("explainRequestSchema", () => {
  it("accepts a concept name", () => {
    const result = explainRequestSchema.safeParse({ concept: "Binary search" });
    expect(result.success).toBe(true);
  });

  it("rejects empty concept", () => {
    const result = explainRequestSchema.safeParse({ concept: "" });
    expect(result.success).toBe(false);
  });
});

describe("bulkEnrollSchema", () => {
  it("accepts valid emails", () => {
    const result = bulkEnrollSchema.safeParse({
      emails: ["a@test.com", "b@test.com"],
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty array", () => {
    const result = bulkEnrollSchema.safeParse({ emails: [] });
    expect(result.success).toBe(false);
  });

  it("rejects invalid emails", () => {
    const result = bulkEnrollSchema.safeParse({
      emails: ["not-an-email"],
    });
    expect(result.success).toBe(false);
  });
});
