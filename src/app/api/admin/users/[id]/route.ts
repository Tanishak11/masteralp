import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { logEvent } from "@/lib/services/events";
import { recordAuditEvent, auditCtxFromRequest } from "@/lib/audit-log";
import {
  requireAuth,
  isErrorResponse,
  apiError,
  notFound,
} from "@/lib/api-utils";

// ───────────────────────────────────────────────────────────────────────────
//  DELETE /api/admin/users/[id]?mode=archive|permanent|purge
//  POST   /api/admin/users/[id]          (body: { action: "restore" })
//
//  Callable by UNIVERSITY_ADMIN (within their tenant) or MASTERALP_STAFF
//  (cross-tenant, can delete admins). Three delete modes:
//
//   - archive  (default): soft-delete. Sets users.deletedAt = now() and
//                         blocks sign-in via authorize() in lib/auth.ts.
//                         All related data (attempts, grades, courses,
//                         etc.) is preserved.
//   - permanent:         hard delete via db.user.delete(). If the user
//                         has any related rows that the schema doesn't
//                         cascade, Prisma raises a foreign-key error
//                         and this route returns a 409 with a list of
//                         what's blocking so the admin can archive
//                         instead.
//   - purge    (staff):   cascade-delete. Wipes every row the user owns
//                         (courses they teach and everything beneath,
//                         every student record keyed on them, etc.) in
//                         a single transaction, then deletes the user.
//                         Reserved for MASTERALP_STAFF — this is how we
//                         force through the blockers that "permanent"
//                         reports.
//
//  Guards:
//   - Nobody can delete themselves.
//   - UNIVERSITY_ADMIN cannot delete other UNIVERSITY_ADMIN (lockout footgun).
//     MASTERALP_STAFF bypasses this check (that's the whole point of /ops).
//   - Neither UNIVERSITY_ADMIN nor MASTERALP_STAFF can delete MASTERALP_STAFF
//     via this route — staff lifecycle is managed from /ops/team.
//   - Only MASTERALP_STAFF can invoke mode=purge.
// ───────────────────────────────────────────────────────────────────────────

type Mode = "archive" | "permanent" | "purge";

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuth("UNIVERSITY_ADMIN", "MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;
  const callerRole = session.user.role;
  const callerUniversityId = (session.user as { universityId?: string | null })
    .universityId ?? null;

  const { id } = await params;
  if (!id) return apiError("Missing user id", 400);

  const url = new URL(req.url);
  const rawMode = url.searchParams.get("mode");
  const mode: Mode =
    rawMode === "permanent"
      ? "permanent"
      : rawMode === "purge"
        ? "purge"
        : "archive";

  if (id === userId) {
    return apiError("You cannot delete your own account.", 400);
  }

  const target = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      universityId: true,
      deletedAt: true,
    },
  });

  if (!target) return notFound("User not found");

  // For UNIVERSITY_ADMIN callers: users outside their tenant and MASTERALP_STAFF
  // accounts don't exist from their point of view. Return 404 (not 403) to
  // avoid leaking the presence of staff or cross-tenant users.
  if (
    callerRole === "UNIVERSITY_ADMIN" &&
    (target.role === "MASTERALP_STAFF" ||
      target.universityId !== callerUniversityId)
  ) {
    return notFound("User not found");
  }

  // Staff deletions never happen through this route (staff callers are
  // blocked here too). Demote/manage from /ops/team instead.
  if (target.role === "MASTERALP_STAFF") {
    return apiError(
      "MasterAlp staff accounts are managed from /ops/team.",
      403
    );
  }

  // UNIVERSITY_ADMIN cannot delete other admins — only MASTERALP_STAFF can.
  if (target.role === "UNIVERSITY_ADMIN" && callerRole !== "MASTERALP_STAFF") {
    return apiError(
      "Admin accounts cannot be deleted from this interface. Contact MasterAlp support.",
      403
    );
  }

  // ── Archive (soft-delete) ───────────────────────────────────────────────
  if (mode === "archive") {
    if (target.deletedAt) {
      return apiError("User is already archived", 409);
    }
    const updated = await db.user.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        deletedBy: userId,
      },
      select: { id: true, deletedAt: true },
    });
    logger.warn("admin archived user", {
      actorId: userId,
      actorRole: callerRole,
      targetId: target.id,
      targetEmail: target.email,
      targetRole: target.role,
    });
    await logEvent({
      type: "USER_ARCHIVED",
      userId, // actor
      payload: {
        targetId: target.id,
        targetEmail: target.email,
        targetRole: target.role,
        targetUniversityId: target.universityId,
      },
    });
    // 2026-05 audit P1-2: archived users keep their old JWT until it
    // expires, but the auth `authorize()` already blocks deletedAt-set
    // users from re-signing in. Bumping tokenVersion ensures any open
    // session is hard-evicted on next data-access call too.
    await db.user.update({
      where: { id: target.id },
      data: { tokenVersion: { increment: 1 } },
    });
    const auditCtx = auditCtxFromRequest(req);
    await recordAuditEvent({
      actorId: userId,
      actorRole: callerRole as
        | "STUDENT"
        | "PROFESSOR"
        | "TEACHING_ASSISTANT"
        | "UNIVERSITY_ADMIN"
        | "MASTERALP_STAFF",
      entity: "USER",
      entityId: target.id,
      action: "USER_ARCHIVED",
      metadata: {
        targetEmail: target.email,
        targetRole: target.role,
        targetUniversityId: target.universityId,
      },
      ip: auditCtx.ip,
      userAgent: auditCtx.userAgent,
    });
    return NextResponse.json({ ok: true, mode: "archive", user: updated });
  }

  // ── Purge (cascade hard delete) ─────────────────────────────────────────
  // Force-delete the user AND every row they own, even if those rows would
  // normally block a plain db.user.delete(). Wrapped in a transaction so the
  // user either vanishes cleanly or nothing changes.
  //
  // Step 1: delete every Course they teach — its children
  //   (Enrollment, Assessment, AssessmentAttempt, Topic, Concept, Chapter,
  //    CourseMaterial, QuestionBank, Syllabus, etc.) cascade from Course.
  // Step 2: deleteMany on every non-cascading User back-relation enumerated
  //   from prisma/schema.prisma — 26 tables keyed on studentId / teacherId /
  //   generatedBy / approvedById / addedById.
  // Step 3: db.user.delete — SetNull relations (BugReport, AIUsageEvent) and
  //   the remaining Cascade relations (Material, MaterialFolder, etc.) clean
  //   up automatically.
  if (mode === "purge") {
    if (callerRole !== "MASTERALP_STAFF") {
      return apiError(
        "Purge is reserved for MasterAlp staff. Use archive instead.",
        403,
      );
    }
    try {
      const deletedCounts = await db.$transaction(
        async (tx) => {
          // ── Courses they teach (cascades the rest of the course graph) ──
          const courses = await tx.course.deleteMany({
            where: { professorId: id },
          });

          // ── Direct blockers, student-keyed ───────────────────────────────
          const [
            attempts,
            diagnostics,
            remediations,
            gradeRecoveries,
            conceptMastery,
            topicMastery,
            studyPlans,
            streaks,
            xpEvents,
            studentXp,
            badges,
            practiceResponses,
            calibrationScores,
            topicReadiness,
            overallReadiness,
            gamificationStreaks,
            questProgress,
            bossRoundAttempts,
            microLessonViews,
            studySessions,
          ] = await Promise.all([
            tx.assessmentAttempt.deleteMany({ where: { studentId: id } }),
            tx.diagnosticProfile.deleteMany({ where: { studentId: id } }),
            tx.remediationPlan.deleteMany({ where: { studentId: id } }),
            tx.gradeRecoveryRecord.deleteMany({ where: { studentId: id } }),
            tx.conceptMastery.deleteMany({ where: { studentId: id } }),
            tx.topicMastery.deleteMany({ where: { studentId: id } }),
            tx.studyPlan.deleteMany({ where: { studentId: id } }),
            tx.studentStreak.deleteMany({ where: { studentId: id } }),
            tx.xpEvent.deleteMany({ where: { studentId: id } }),
            tx.studentXp.deleteMany({ where: { studentId: id } }),
            tx.studentBadge.deleteMany({ where: { studentId: id } }),
            tx.practiceResponse.deleteMany({ where: { studentId: id } }),
            tx.calibrationScore.deleteMany({ where: { studentId: id } }),
            tx.topicReadiness.deleteMany({ where: { studentId: id } }),
            tx.overallReadiness.deleteMany({ where: { studentId: id } }),
            tx.gamificationStreak.deleteMany({ where: { studentId: id } }),
            tx.questProgress.deleteMany({ where: { studentId: id } }),
            tx.bossRoundAttempt.deleteMany({ where: { studentId: id } }),
            tx.microLessonView.deleteMany({ where: { studentId: id } }),
            tx.studySession.deleteMany({ where: { studentId: id } }),
          ]);

          // ── Intervention has two FKs to User ─────────────────────────────
          const interventions = await tx.intervention.deleteMany({
            where: { OR: [{ teacherId: id }, { studentId: id }] },
          });

          // ── Professor/staff-keyed records ────────────────────────────────
          const [classReviews, retakes, rosterEntries] = await Promise.all([
            tx.assessmentClassReview.deleteMany({ where: { generatedBy: id } }),
            tx.retakeVersion.deleteMany({ where: { approvedById: id } }),
            tx.courseRosterEntry.deleteMany({ where: { addedById: id } }),
          ]);

          // ── Finally, the user — cascade + SetNull relations self-clean ──
          await tx.user.delete({ where: { id } });

          return {
            courses: courses.count,
            attempts: attempts.count,
            diagnostics: diagnostics.count,
            remediations: remediations.count,
            gradeRecoveries: gradeRecoveries.count,
            conceptMastery: conceptMastery.count,
            topicMastery: topicMastery.count,
            studyPlans: studyPlans.count,
            streaks: streaks.count,
            xpEvents: xpEvents.count,
            studentXp: studentXp.count,
            badges: badges.count,
            practiceResponses: practiceResponses.count,
            calibrationScores: calibrationScores.count,
            topicReadiness: topicReadiness.count,
            overallReadiness: overallReadiness.count,
            gamificationStreaks: gamificationStreaks.count,
            questProgress: questProgress.count,
            bossRoundAttempts: bossRoundAttempts.count,
            microLessonViews: microLessonViews.count,
            studySessions: studySessions.count,
            interventions: interventions.count,
            classReviews: classReviews.count,
            retakes: retakes.count,
            rosterEntries: rosterEntries.count,
          };
        },
        {
          timeout: 30_000,
          maxWait: 10_000,
        },
      );

      logger.warn("admin purged user", {
        actorId: userId,
        actorRole: callerRole,
        targetId: target.id,
        targetEmail: target.email,
        targetRole: target.role,
        deletedCounts,
      });
      await logEvent({
        type: "USER_PURGED",
        userId,
        payload: {
          targetId: target.id,
          targetEmail: target.email,
          targetRole: target.role,
          targetUniversityId: target.universityId,
          deletedCounts,
        },
      });
      return NextResponse.json({ ok: true, mode: "purge", deletedCounts });
    } catch (err) {
      logger.error("admin user purge failed", {
        actorId: userId,
        targetId: target.id,
        error: err instanceof Error ? err.message : String(err),
      });
      return apiError(
        err instanceof Error
          ? `Purge failed: ${err.message}`
          : "Purge failed",
        500,
      );
    }
  }

  // ── Permanent (hard delete) ─────────────────────────────────────────────
  try {
    await db.user.delete({ where: { id } });
    logger.warn("admin permanently deleted user", {
      actorId: userId,
      actorRole: callerRole,
      targetId: target.id,
      targetEmail: target.email,
      targetRole: target.role,
    });
    await logEvent({
      type: "USER_DELETED",
      userId,
      payload: {
        targetId: target.id,
        targetEmail: target.email,
        targetRole: target.role,
        targetUniversityId: target.universityId,
      },
    });
    return NextResponse.json({ ok: true, mode: "permanent" });
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? (err as { code?: string }).code
        : undefined;

    if (code === "P2003" || code === "P2014") {
      const blockers = await describeBlockers(target.id);
      return NextResponse.json(
        {
          error:
            "This user has related data that prevents a permanent delete. Archive instead, or remove the blocking data first.",
          blockers,
        },
        { status: 409 }
      );
    }

    logger.error("admin user delete failed", {
      actorId: userId,
      targetId: target.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Failed to delete user", 500);
  }
}

/// POST /api/admin/users/[id] — { action: "restore" }
/// Unarchives a previously soft-deleted user. Called from /ops/users.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuth("UNIVERSITY_ADMIN", "MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;
  const callerRole = session.user.role;
  const callerUniversityId = (session.user as { universityId?: string | null })
    .universityId ?? null;

  const { id } = await params;
  if (!id) return apiError("Missing user id", 400);

  let body: { action?: string } = {};
  try {
    body = await req.json();
  } catch {
    // empty body is fine for action-less POSTs; fall through to validator
  }
  if (body.action !== "restore") {
    return apiError("Unsupported action. Expected { action: 'restore' }.", 400);
  }

  const target = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      role: true,
      universityId: true,
      deletedAt: true,
    },
  });
  if (!target) return notFound("User not found");
  // For UNIVERSITY_ADMIN callers, users outside their tenant or with role
  // MASTERALP_STAFF don't exist — same response as a genuinely-missing id
  // so we don't leak staff existence or cross-tenant accounts.
  if (
    callerRole === "UNIVERSITY_ADMIN" &&
    (target.role === "MASTERALP_STAFF" ||
      target.universityId !== callerUniversityId)
  ) {
    return notFound("User not found");
  }
  if (!target.deletedAt) {
    return apiError("User is not archived", 409);
  }
  if (target.role === "UNIVERSITY_ADMIN" && callerRole !== "MASTERALP_STAFF") {
    return apiError("Only MasterAlp staff can restore admin accounts.", 403);
  }

  await db.user.update({
    where: { id },
    data: { deletedAt: null, deletedBy: null },
  });
  logger.warn("admin restored user", {
    actorId: userId,
    actorRole: callerRole,
    targetId: target.id,
    targetEmail: target.email,
    targetRole: target.role,
  });
  await logEvent({
    type: "USER_RESTORED",
    userId,
    payload: {
      targetId: target.id,
      targetEmail: target.email,
      targetRole: target.role,
      targetUniversityId: target.universityId,
    },
  });
  return NextResponse.json({ ok: true });
}

async function describeBlockers(
  userId: string
): Promise<Record<string, number>> {
  const out: Record<string, number> = {};

  async function countOrZero<T>(
    label: string,
    fn: () => Promise<T>
  ): Promise<void> {
    try {
      const n = (await fn()) as unknown as number;
      if (typeof n === "number" && n > 0) out[label] = n;
    } catch {
      // table may be unrelated in some envs; ignore
    }
  }

  await Promise.all([
    countOrZero("taughtCourses", () =>
      db.course.count({ where: { professorId: userId } })
    ),
    countOrZero("attempts", () =>
      db.assessmentAttempt.count({ where: { studentId: userId } })
    ),
    countOrZero("diagnostics", () =>
      db.diagnosticProfile.count({ where: { studentId: userId } })
    ),
    countOrZero("materials", () =>
      db.material.count({ where: { userId } })
    ),
    countOrZero("generatedContents", () =>
      db.generatedContent.count({ where: { userId } })
    ),
    countOrZero("classReviewsAuthored", () =>
      db.assessmentClassReview.count({ where: { generatedBy: userId } })
    ),
    countOrZero("studyPlans", () =>
      db.studyPlan.count({ where: { studentId: userId } })
    ),
  ]);

  return out;
}
