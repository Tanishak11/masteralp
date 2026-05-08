/**
 * Phase 17 — LTI provisioning + NRPS roster sync.
 *
 * Two entry points:
 *
 *   provisionLtiUser(claims)
 *     Called from the `ltijs` `onConnect` hook on every launch.
 *     Find-or-create the User row by (ltiPlatformId, sub), the Course
 *     row by (ltiPlatformId, contextId), and the Enrollment row by
 *     (courseId, studentId). Always writes an LtiLaunch audit row.
 *
 *   syncRosterForCourse(courseId)
 *     Pulls NRPS context membership for an LTI-linked course and
 *     reconciles against `Enrollment` rows. Adds new members, marks
 *     departed members as inactive (via existing EnrollmentStatus —
 *     we set status='DENIED' as the cleanest existing signal that
 *     the platform no longer lists them; UI surfaces it as "Removed
 *     by LMS"). Best-effort; per-member failures don't fail the run.
 *
 * Both paths keep the existing non-LTI join flows untouched —
 * Enrollment rows without `ltiUserSub` are never modified by the
 * roster sync.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  isTaRole,
  mapLtiRolesToUserRole,
  type LtiLaunchClaims,
  type NrpsMember,
} from "@/lib/types/lti";
import { randomBytes } from "node:crypto";

export interface ProvisionResult {
  userId: string;
  courseId: string | null;
  ltiLaunchId: string;
  /** True when this provisioning created a new User row. */
  userCreated: boolean;
  /** True when this provisioning created a new Course row. */
  courseCreated: boolean;
  /** True when this provisioning created a new Enrollment row. */
  enrollmentCreated: boolean;
}

const SYSTEM_LTI_USER_ID = "system:lti-roster-sync";

/**
 * Find-or-create User + Course + Enrollment from a single LTI launch.
 * Idempotent — re-launching from the same platform/sub/context yields
 * the same row triple.
 */
export async function provisionLtiUser(args: {
  platformId: string;
  universityId: string;
  claims: LtiLaunchClaims;
}): Promise<ProvisionResult> {
  const { platformId, universityId, claims } = args;
  const role = mapLtiRolesToUserRole(claims.roles);

  // 1. Find-or-create User by (platformId, sub) via the LtiLaunch
  //    lookup index. If the LMS shared an email, fall back to that
  //    when no prior LtiLaunch exists.
  let userCreated = false;
  let userId: string;
  const priorLaunch = await db.ltiLaunch.findFirst({
    where: { ltiPlatformId: platformId, sub: claims.sub },
    orderBy: { createdAt: "desc" },
    select: { userId: true },
  });
  if (priorLaunch) {
    userId = priorLaunch.userId;
  } else if (claims.email) {
    const existingByEmail = await db.user.findUnique({
      where: { email: claims.email.toLowerCase() },
      select: { id: true },
    });
    if (existingByEmail) {
      userId = existingByEmail.id;
    } else {
      const created = await db.user.create({
        data: {
          email: claims.email.toLowerCase(),
          name: claims.name ?? claims.email,
          role,
          universityId,
          // LTI users never password-auth — store an opaque bcrypt-shaped
          // string that no plaintext can ever match.
          passwordHash: `lti-only:${randomBytes(32).toString("base64url")}`,
        },
        select: { id: true },
      });
      userId = created.id;
      userCreated = true;
    }
  } else {
    // No email shared — synthesize a stable internal address keyed on
    // (platform, sub) so re-launches still match. The user can claim
    // the account later from /settings if they want a real email.
    const syntheticEmail = `lti+${platformId}+${claims.sub}@atlas.invalid`.toLowerCase();
    const existing = await db.user.findUnique({
      where: { email: syntheticEmail },
      select: { id: true },
    });
    if (existing) {
      userId = existing.id;
    } else {
      const created = await db.user.create({
        data: {
          email: syntheticEmail,
          name: claims.name ?? `LTI user ${claims.sub.slice(0, 8)}`,
          role,
          universityId,
          passwordHash: `lti-only:${randomBytes(32).toString("base64url")}`,
        },
        select: { id: true },
      });
      userId = created.id;
      userCreated = true;
    }
  }

  // 2. Find-or-create Course by (platformId, contextId). The first
  //    Instructor launch into a context creates the Course; subsequent
  //    launches just resolve to it. Student-only launches into a
  //    context that has no Atlas Course yet do not auto-create —
  //    we just skip the course/enrollment writes and let the launch
  //    land on a "your professor hasn't activated this in Atlas yet"
  //    page (handled by the launch route reading `courseId === null`).
  let courseCreated = false;
  let enrollmentCreated = false;
  let courseId: string | null = null;

  if (claims.contextId) {
    const existingCourse = await db.course.findFirst({
      where: { ltiPlatformId: platformId, ltiContextId: claims.contextId },
      select: { id: true },
    });
    if (existingCourse) {
      courseId = existingCourse.id;
    } else if (role === "PROFESSOR") {
      const created = await db.course.create({
        data: {
          universityId,
          professorId: userId,
          title: claims.contextTitle ?? `LTI course ${claims.contextId.slice(0, 8)}`,
          code: claims.contextId.slice(0, 16).toUpperCase(),
          term: "LTI Imported",
          ltiPlatformId: platformId,
          ltiContextId: claims.contextId,
        },
        select: { id: true },
      });
      courseId = created.id;
      courseCreated = true;
    }
  }

  if (courseId && role !== "PROFESSOR") {
    // Student / TA → enrollment.
    const enrollment = await db.enrollment.upsert({
      where: { courseId_studentId: { courseId, studentId: userId } },
      create: {
        courseId,
        studentId: userId,
        status: "APPROVED",
        ltiUserSub: claims.sub,
        ltiRoles: claims.roles as unknown as object,
      },
      update: {
        ltiUserSub: claims.sub,
        ltiRoles: claims.roles as unknown as object,
      },
      select: { id: true, ltiUserSub: true },
    });
    enrollmentCreated = !enrollment.ltiUserSub || enrollment.ltiUserSub !== claims.sub;
    void isTaRole; // reserved — V1 collapses TA to STUDENT.
  }

  // 3. Audit row.
  const launch = await db.ltiLaunch.create({
    data: {
      ltiPlatformId: platformId,
      userId,
      iss: claims.iss,
      sub: claims.sub,
      rolesJson: claims.roles as unknown as object,
      contextId: claims.contextId,
      contextTitle: claims.contextTitle,
    },
    select: { id: true },
  });

  // 4. LearningEvent telemetry — best-effort.
  try {
    await db.learningEvent.create({
      data: {
        type: "LTI_LAUNCH_RECEIVED",
        userId,
        courseId: courseId ?? undefined,
        payload: {
          ltiPlatformId: platformId,
          sub: claims.sub,
          contextId: claims.contextId,
          contextTitle: claims.contextTitle,
          rolesJson: claims.roles,
          provisioned: { userCreated, courseCreated, enrollmentCreated },
        },
      },
    });
  } catch (err) {
    logger.warn("LTI_LAUNCH_RECEIVED event failed", {
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return {
    userId,
    courseId,
    ltiLaunchId: launch.id,
    userCreated,
    courseCreated,
    enrollmentCreated,
  };
}

export interface RosterSyncSummary {
  added: number;
  removed: number;
  updated: number;
  unchanged: number;
  errors: number;
}

/**
 * Reconcile the NRPS context membership against `Enrollment` rows.
 *
 * `members` is the list pulled from the platform's NRPS endpoint
 * (the API route fetches it via ltijs and passes the parsed array
 * here, so this function stays pure-deterministic + testable).
 *
 * Behavior:
 *   - Member in NRPS, not in Enrollment → create enrollment (User
 *     find-or-create as above).
 *   - Member in Enrollment (non-LTI), not in NRPS → no-op (only LTI
 *     enrollments are touched).
 *   - Member in Enrollment (LTI), not in NRPS → set status='DENIED'
 *     to mark removed-by-platform; the row is preserved for audit.
 *   - Member in both → reconcile role + ltiRoles snapshot.
 */
export async function reconcileNrpsRoster(args: {
  courseId: string;
  ltiPlatformId: string;
  universityId: string;
  members: NrpsMember[];
}): Promise<RosterSyncSummary> {
  const summary: RosterSyncSummary = {
    added: 0,
    removed: 0,
    updated: 0,
    unchanged: 0,
    errors: 0,
  };

  // Existing LTI enrollments for this course.
  const existing = await db.enrollment.findMany({
    where: { courseId: args.courseId, ltiUserSub: { not: null } },
    select: { id: true, studentId: true, ltiUserSub: true, status: true },
  });
  const byUserSub = new Map(existing.map((e) => [e.ltiUserSub!, e]));

  const seenSubs = new Set<string>();
  for (const member of args.members) {
    if (member.status === "Deleted") continue;
    seenSubs.add(member.userSub);
    const role = mapLtiRolesToUserRole(member.roles);
    if (role === "PROFESSOR") continue; // skip — professors don't enroll

    try {
      // Resolve / provision the user. Reuse the same path as launch
      // provisioning so we never get drift between "sync created" and
      // "launch created" users.
      const provision = await provisionLtiUser({
        platformId: args.ltiPlatformId,
        universityId: args.universityId,
        claims: {
          iss: "",
          sub: member.userSub,
          email: member.email,
          name: member.name,
          roles: member.roles,
          contextId: null,
          contextTitle: null,
          resourceLinkId: null,
          agsLineItemUrl: null,
          agsLineItemsUrl: null,
          nrpsMembershipUrl: null,
        },
      });

      const prior = byUserSub.get(member.userSub);
      if (!prior) {
        await db.enrollment.upsert({
          where: {
            courseId_studentId: {
              courseId: args.courseId,
              studentId: provision.userId,
            },
          },
          create: {
            courseId: args.courseId,
            studentId: provision.userId,
            status: "APPROVED",
            ltiUserSub: member.userSub,
            ltiRoles: member.roles as unknown as object,
          },
          update: {
            status: "APPROVED",
            ltiUserSub: member.userSub,
            ltiRoles: member.roles as unknown as object,
          },
        });
        summary.added++;
      } else {
        if (prior.status !== "APPROVED") {
          await db.enrollment.update({
            where: { id: prior.id },
            data: {
              status: "APPROVED",
              ltiRoles: member.roles as unknown as object,
            },
          });
          summary.updated++;
        } else {
          await db.enrollment.update({
            where: { id: prior.id },
            data: { ltiRoles: member.roles as unknown as object },
          });
          summary.unchanged++;
        }
      }
    } catch (err) {
      summary.errors++;
      logger.warn("reconcileNrpsRoster: per-member failure", {
        userSub: member.userSub,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Mark departed members as removed-by-platform.
  for (const [sub, enrollment] of byUserSub) {
    if (!seenSubs.has(sub) && enrollment.status === "APPROVED") {
      try {
        await db.enrollment.update({
          where: { id: enrollment.id },
          data: { status: "DENIED" },
        });
        summary.removed++;
      } catch (err) {
        summary.errors++;
        logger.warn("reconcileNrpsRoster: removal failure", {
          enrollmentId: enrollment.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  // Audit event — fires even on zero-delta runs so /ops can show last-sync.
  try {
    await db.learningEvent.create({
      data: {
        type: "LTI_ROSTER_SYNCED",
        userId: SYSTEM_LTI_USER_ID,
        courseId: args.courseId,
        payload: JSON.parse(JSON.stringify(summary)),
      },
    });
  } catch (err) {
    logger.warn("LTI_ROSTER_SYNCED event failed", {
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return summary;
}
