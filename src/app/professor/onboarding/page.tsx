import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { redirect } from "next/navigation";
import { ProfessorOnboardingFlow } from "@/components/onboarding/professor/ProfessorOnboardingFlow";

/**
 * UX Wave 6 — Professor onboarding entry point.
 *
 * Server component reads the DB to determine which steps are done,
 * then hands off to the client `ProfessorOnboardingFlow`. The flow
 * resumes at the first incomplete step automatically.
 *
 * Replaces the prior server-rendered linear checklist with a
 * mascot-narrated interactive wizard while keeping each step's CTA
 * pointed at the existing course-new / syllabus / students /
 * materials / assessment-wizard flows (no logic duplication).
 */

export default async function ProfessorOnboardingPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const firstCourse = await db.course.findFirst({
    where: { professorId: session.user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, code: true },
  });

  const syllabusEnabled = env.SYLLABUS_FEATURE === "on";

  const [enrollmentCount, materialCount, assessmentCount, syllabus] = firstCourse
    ? await Promise.all([
        db.enrollment.count({ where: { courseId: firstCourse.id } }),
        db.material.count({
          where: {
            OR: [
              { courseId: firstCourse.id },
              { userId: session.user.id, courseId: null },
            ],
          },
        }),
        db.assessment.count({ where: { courseId: firstCourse.id } }),
        syllabusEnabled
          ? db.syllabus.findUnique({
              where: { courseId: firstCourse.id },
              select: { isPublished: true },
            })
          : Promise.resolve(null),
      ])
    : [0, 0, 0, null];

  return (
    <ProfessorOnboardingFlow
      state={{
        firstCourseId: firstCourse?.id,
        firstCourseLabel: firstCourse
          ? `${firstCourse.code} · ${firstCourse.title}`
          : undefined,
        hasCourse: !!firstCourse,
        syllabusEnabled,
        hasSyllabusPublished: !!syllabus?.isPublished,
        enrollmentCount,
        materialCount,
        assessmentCount,
      }}
    />
  );
}
