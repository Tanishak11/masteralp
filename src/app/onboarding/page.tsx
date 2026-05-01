"use client";

import { StudentOnboardingFlow } from "@/components/onboarding/student/StudentOnboardingFlow";

/**
 * UX Wave 6 — /onboarding entry point.
 *
 * Now a thin wrapper around the role-aware StudentOnboardingFlow
 * client component (rip-and-replace from the prior 4-step wizard).
 * Auth gating is handled by middleware + the API call inside the
 * flow; if the user is unauthenticated it bounces them to /login
 * via the API's 401 path.
 *
 * Professor-role users land on /professor/onboarding; this page is
 * the student/default catch-all.
 */
export default function OnboardingPage() {
  return <StudentOnboardingFlow />;
}
