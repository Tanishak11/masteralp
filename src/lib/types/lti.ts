/**
 * Phase 17 — LTI 1.3 shared types.
 *
 * The DB tables (`lti_platforms`, `lti_launches`) are defined in
 * prisma/schema.prisma. The shapes here capture what we read off an
 * inbound LTI 1.3 token and how we map LTI roles to our `UserRole` enum.
 *
 * The `ltijs` library exposes the parsed token via its own type; we
 * normalize into `LtiLaunchClaims` immediately so the rest of the app
 * never sees a raw `ltijs` shape (lets us swap libraries later).
 */

import type { UserRole } from "@/generated/prisma/enums";

// ─── LTI 1.3 standard role URIs ─────────────────────────────────────────

/** Full IMS role URIs we look at. There are dozens — we only care about
 *  the membership roles that map cleanly to our two-tier (PROFESSOR /
 *  STUDENT) model. Others (TA, mentor, observer) collapse to STUDENT
 *  for V1; promotion to TA/PROFESSOR is an admin action. */
export const LTI_ROLE_INSTRUCTOR =
  "http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor";
export const LTI_ROLE_LEARNER =
  "http://purl.imsglobal.org/vocab/lis/v2/membership#Learner";
export const LTI_ROLE_ADMINISTRATOR =
  "http://purl.imsglobal.org/vocab/lis/v2/system/person#Administrator";
export const LTI_ROLE_TA =
  "http://purl.imsglobal.org/vocab/lis/v2/membership#TeachingAssistant";

/** Short-form aliases some platforms emit. Older Moodle ships these. */
const SHORT_INSTRUCTOR = "Instructor";
const SHORT_LEARNER = "Learner";
const SHORT_STUDENT = "Student";
const SHORT_ADMIN = "Administrator";
const SHORT_TA = "TeachingAssistant";

// ─── Parsed launch claims ───────────────────────────────────────────────

/**
 * Normalized shape of one inbound LTI launch — what the rest of Atlas
 * sees instead of raw `ltijs` types.
 */
export interface LtiLaunchClaims {
  iss: string;
  /** Stable platform-side user id (LTI `sub` claim). */
  sub: string;
  /** Email if the platform shared it (some platforms scrub PII). */
  email: string | null;
  /** Display name if shared. */
  name: string | null;
  /** Full role URIs (or short-form fallbacks). */
  roles: string[];
  /** LTI context (course) id at the platform. */
  contextId: string | null;
  /** Course title at the platform. */
  contextTitle: string | null;
  /** Resource link id — used by AGS to identify the lineitem. */
  resourceLinkId: string | null;
  /** AGS lineitem URL if the platform exposed it on this launch. */
  agsLineItemUrl: string | null;
  /** AGS lineitems collection URL (for creating new lineitems). */
  agsLineItemsUrl: string | null;
  /** NRPS context membership URL. */
  nrpsMembershipUrl: string | null;
}

// ─── Role mapping ───────────────────────────────────────────────────────

/**
 * Map an LTI role array to our `UserRole`. Treats Instructor /
 * Administrator as PROFESSOR; everything else (Learner, TA, mentor,
 * observer) collapses to STUDENT. Mixed roles favor the higher tier.
 *
 * Tolerates both full IMS role URIs and the short-form aliases that
 * older Moodle / some Canvas configurations emit.
 */
export function mapLtiRolesToUserRole(roles: string[]): UserRole {
  for (const r of roles) {
    if (
      r === LTI_ROLE_INSTRUCTOR ||
      r === LTI_ROLE_ADMINISTRATOR ||
      r === SHORT_INSTRUCTOR ||
      r === SHORT_ADMIN
    ) {
      return "PROFESSOR";
    }
  }
  return "STUDENT";
}

/**
 * True if the launch came from a TA. Future-proofing for when we wire
 * up the TEACHING_ASSISTANT role end-to-end (V1 collapses TA to STUDENT
 * since the existing TA flows are course-scoped admin actions, not
 * captured by LTI launches).
 */
export function isTaRole(roles: string[]): boolean {
  for (const r of roles) {
    if (r === LTI_ROLE_TA || r === SHORT_TA) return true;
  }
  return false;
}

// ─── AGS grade payload ──────────────────────────────────────────────────

/**
 * Score payload pushed via AGS. `scoreGiven` and `scoreMaximum` are the
 * two REQUIRED LTI fields; we always send `activityProgress=Completed`
 * and `gradingProgress=FullyGraded` for the AlpScore push since BKT
 * already settled when this fires.
 */
export interface AgsScorePayload {
  scoreGiven: number;
  scoreMaximum: number;
  comment?: string;
  /** Stable id we use when LTI asks for `userId` — for us, the LTI sub. */
  userSub: string;
  timestamp: string; // ISO
  activityProgress: "Initialized" | "Started" | "InProgress" | "Submitted" | "Completed";
  gradingProgress: "FullyGraded" | "Pending" | "PendingManual" | "Failed" | "NotReady";
}

// ─── NRPS member ────────────────────────────────────────────────────────

/**
 * One row pulled from the NRPS context-membership endpoint. We
 * reconcile against `Enrollment` rows — adds, removes, and role
 * transitions are all driven from this list.
 */
export interface NrpsMember {
  userSub: string;
  email: string | null;
  name: string | null;
  roles: string[];
  /** "Active" | "Inactive" | "Deleted" per LTI spec. */
  status: string;
}
