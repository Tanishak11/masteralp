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
  Student: {
    name: "Student",
    tagline: "For students who want to actually understand their course",
    price: "$20",
    priceSuffix: "per student / month",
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
      "Confidence-based assessments & AI grading",
      "Personalized study plans on your weak areas",
      "Handwritten answer uploads with vision grading",
      "Mastery path that adapts after every assessment",
    ],
  },
  Professor: {
    name: "Professor",
    tagline: "For teachers who want every student to learn, not just the top half",
    price: "$20",
    priceSuffix: "per professor / month",
    features: [
      "Everything in Student, plus:",
      "Misconception detection across your class",
      "Class mastery + calibration analytics",
      "Manual grading UI with AI-assisted scoring for handwritten work",
      "Canvas LMS integration (roster sync + grade passback)",
      "AI-generated class performance summaries",
      "Export grades and reports as CSV",
    ],
    billingHighlights: [
      "Misconception detection across your class",
      "Class mastery + calibration analytics",
      "AI-assisted manual grading for handwritten work",
      "Canvas LMS integration with grade passback",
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
