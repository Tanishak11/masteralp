/**
 * Phase 13 — anonymous student id helper.
 *
 * Deterministic SHA-256 of `(courseId, studentId)` truncated to 4 hex
 * chars. Uniqueness within a cohort: trivial (16k space; CS-47 has ~50
 * students so collision odds <0.0008). Enough for at-risk drill-ins
 * where the professor confirms via deanonymize before acting.
 */

import { createHash } from "node:crypto";

export interface AnonymizedRef {
  /// `ID-3F2A` shaped for the dashboard.
  anonId: string;
  /// Full SHA-256 hex; the deanonymize endpoint matches this against
  /// re-hashed enrollment rows to look up the real user.
  realIdHash: string;
}

export function anonymizeStudent(args: {
  courseId: string;
  studentId: string;
}): AnonymizedRef {
  const fullHash = sha256Hex(`${args.courseId}:${args.studentId}`);
  return {
    anonId: `ID-${fullHash.slice(0, 4).toUpperCase()}`,
    realIdHash: fullHash,
  };
}

/**
 * Reverse-lookup helper: given a `realIdHash` and a list of candidate
 * studentIds (the cohort), find the matching student. Used by the
 * deanonymize endpoint after the professor's justification is logged.
 *
 * Returns null when no match — caller must 404.
 */
export function lookupByRealIdHash(args: {
  courseId: string;
  realIdHash: string;
  cohortStudentIds: string[];
}): string | null {
  for (const studentId of args.cohortStudentIds) {
    const candidate = sha256Hex(`${args.courseId}:${studentId}`);
    if (candidate === args.realIdHash) return studentId;
  }
  return null;
}

function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}
