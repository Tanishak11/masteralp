import type { UserRole } from "@/generated/prisma/client";

/**
 * Plan metadata shared between the public pricing page and the in-app
 * /billing paywall. Keeping it in one place means we never show the
 * user one price on /pricing and a different feature list on /billing.
 */
export type Plan = {
  name: string;
  tagline: string;
  price: string;
  priceSuffix: string;
  features: string[];
  /** Short bullet list shown on /billing (trimmed from full features). */
  billingHighlights: string[];
};

export const PLANS: {
  Student: Plan;
  Professor: Plan;
  Institution: Plan;
} = {
  // 2026-05 audit P1-13: Student becomes a free, professor-invited
  // tier. Charging individual students for a course platform doesn't
  // model the real buyer (the institution / instructor). Professor +
  // Institution remain the paid SKUs; PLANS.Student stays exported so
  // existing paywall logic that branches by role still finds an entry.
  Student: {
    name: "Student",
    tagline: "Join your course with a code from your professor",
    price: "Free",
    priceSuffix: "for students invited by a paid professor",
    features: [
      "Confidence-based assessments",
      "AI-generated study plans & explanations",
      "Handwritten answer uploads + AI vision grading",
      "Course materials knowledge graph",
      "Personalized practice on your weak areas",
      "Calibration coaching after every response",
      "Mastery path that adapts after every assessment",
    ],
    billingHighlights: [
      "No charge — your professor's seat covers you",
      "All learner features included",
    ],
  },
  Professor: {
    name: "Professor",
    tagline:
      "For instructors who want every student to learn, not just the top half",
    price: "$200",
    priceSuffix: "per professor / month — students included",
    features: [
      "Unlimited students and courses you teach",
      "Misconception detection across your class",
      "Class mastery + calibration analytics",
      "Manual grading UI with AI-assisted scoring for handwritten work",
      "Canvas LMS integration (roster sync + grade passback)",
      "AI-generated class performance summaries",
      "Export grades and reports as CSV",
      "Students join free with your course code",
    ],
    billingHighlights: [
      "Misconception detection across your class",
      "Class mastery + calibration analytics",
      "AI-assisted manual grading for handwritten work",
      "Canvas LMS integration with grade passback",
      "Students join free with your course code",
    ],
  },
  Institution: {
    name: "Institution",
    tagline: "For departments, schools, and districts",
    price: "Custom",
    priceSuffix: "volume pricing & onboarding",
    features: [
      "Bulk seat pricing",
      "Guided onboarding and training",
      "Custom pilot program",
      "Dedicated success manager",
      "Procurement & invoicing support",
    ],
    billingHighlights: [
      "Bulk seat pricing",
      "Guided onboarding and training",
      "Dedicated success manager",
      "Procurement & invoicing support",
    ],
  },
};

/**
 * Resolve the plan that applies to a given authenticated user's role.
 * TA and UNIVERSITY_ADMIN are paywall-exempt elsewhere and never reach
 * /billing, so we default them to the Professor plan for display only.
 */
export function planForRole(role: UserRole): Plan {
  if (role === "STUDENT") return PLANS.Student;
  return PLANS.Professor;
}
