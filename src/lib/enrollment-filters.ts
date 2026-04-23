import { EnrollmentStatus } from "@/generated/prisma/enums";

// ───────────────────────────────────────────────────────────────────────────
//  Enrollment status filters
//
//  Every Enrollment row has a `status` (APPROVED | PENDING_REVIEW | DENIED).
//  Existing rows default to APPROVED so legacy queries keep working, but any
//  new query that gates content (exam access, gradebook membership, etc.)
//  MUST exclude PENDING_REVIEW and DENIED rows or pending students will
//  silently leak through.
//
//  Use these helpers as a where-clause snippet:
//    db.enrollment.findFirst({ where: { courseId, studentId, ...APPROVED_ONLY } })
//    db.enrollment.findMany({ where: { courseId, ...APPROVED_ONLY } })
// ───────────────────────────────────────────────────────────────────────────

/** Spread into a where clause to limit results to APPROVED enrollments. */
export const APPROVED_ONLY = {
  status: EnrollmentStatus.APPROVED,
} as const;
