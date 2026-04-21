import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { isDemoEmail, priceIdForRole } from "@/lib/stripe";

describe("isDemoEmail", () => {
  const savedDomains = process.env.DEMO_EMAIL_DOMAINS;
  afterEach(() => {
    if (savedDomains === undefined) delete process.env.DEMO_EMAIL_DOMAINS;
    else process.env.DEMO_EMAIL_DOMAINS = savedDomains;
  });

  it("returns false when DEMO_EMAIL_DOMAINS is unset", () => {
    delete process.env.DEMO_EMAIL_DOMAINS;
    expect(isDemoEmail("admin@demo.edu")).toBe(false);
  });

  it("matches a single-domain allowlist", () => {
    process.env.DEMO_EMAIL_DOMAINS = "demo.edu";
    expect(isDemoEmail("admin@demo.edu")).toBe(true);
    expect(isDemoEmail("student1@demo.edu")).toBe(true);
    expect(isDemoEmail("real@gmail.com")).toBe(false);
  });

  it("matches a multi-domain allowlist (CSV)", () => {
    process.env.DEMO_EMAIL_DOMAINS = "demo.edu, staging.example.com ,test.dev";
    expect(isDemoEmail("a@demo.edu")).toBe(true);
    expect(isDemoEmail("b@staging.example.com")).toBe(true);
    expect(isDemoEmail("c@test.dev")).toBe(true);
    expect(isDemoEmail("d@realuser.com")).toBe(false);
  });

  it("is case-insensitive on the domain", () => {
    process.env.DEMO_EMAIL_DOMAINS = "demo.edu";
    expect(isDemoEmail("ADMIN@Demo.Edu")).toBe(true);
  });

  it("handles malformed emails gracefully", () => {
    process.env.DEMO_EMAIL_DOMAINS = "demo.edu";
    expect(isDemoEmail("not-an-email")).toBe(false);
    expect(isDemoEmail("")).toBe(false);
  });
});

describe("priceIdForRole", () => {
  const saved = {
    student: process.env.STRIPE_STUDENT_PRICE_ID,
    prof: process.env.STRIPE_PROFESSOR_PRICE_ID,
  };
  beforeEach(() => {
    process.env.STRIPE_STUDENT_PRICE_ID = "price_student_123";
    process.env.STRIPE_PROFESSOR_PRICE_ID = "price_prof_456";
  });
  afterEach(() => {
    if (saved.student === undefined) delete process.env.STRIPE_STUDENT_PRICE_ID;
    else process.env.STRIPE_STUDENT_PRICE_ID = saved.student;
    if (saved.prof === undefined) delete process.env.STRIPE_PROFESSOR_PRICE_ID;
    else process.env.STRIPE_PROFESSOR_PRICE_ID = saved.prof;
  });

  it("returns the student price for STUDENT", () => {
    expect(priceIdForRole("STUDENT")).toBe("price_student_123");
  });

  it("returns the professor price for PROFESSOR", () => {
    expect(priceIdForRole("PROFESSOR")).toBe("price_prof_456");
  });

  it("throws for roles that don't subscribe", () => {
    expect(() => priceIdForRole("UNIVERSITY_ADMIN")).toThrow(/No Stripe price/);
    expect(() => priceIdForRole("TEACHING_ASSISTANT")).toThrow(/No Stripe price/);
  });

  it("throws when the env var is missing", () => {
    delete process.env.STRIPE_STUDENT_PRICE_ID;
    expect(() => priceIdForRole("STUDENT")).toThrow(/STRIPE_STUDENT_PRICE_ID/);
  });
});
