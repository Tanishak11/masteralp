import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import {
  TeachingPackIndex,
  type WeekOption,
  type PackListItem,
} from "@/components/features/teaching/teaching-pack-index";
import type { TeachingPackContent } from "@/lib/services/teaching-pack-generator";

export default async function TeachingPacksPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;
  const userId = session.user.id;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!course) notFound();

  // Syllabus weeks for the picker. Optional — if no syllabus, the
  // picker is disabled and the user must use the custom prompt.
  const syllabus = await db.syllabus.findUnique({
    where: { courseId },
    select: { id: true },
  });
  const weeks: WeekOption[] = syllabus
    ? (
        await db.syllabusWeek.findMany({
          where: { syllabusId: syllabus.id, isBreak: false },
          orderBy: { weekNumber: "asc" },
          select: { weekNumber: true, title: true, theme: true },
        })
      ).map((w) => ({
        weekNumber: w.weekNumber,
        label: `Week ${w.weekNumber}${w.title ? `: ${w.title}` : ""}${w.theme ? ` — ${w.theme}` : ""}`,
      }))
    : [];

  // Existing packs for this course.
  const rows = await db.generatedContent.findMany({
    where: { userId, type: "TEACHING_PACK" },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, content: true, createdAt: true },
  });
  const packs: PackListItem[] = rows
    .filter(
      (r) =>
        (r.content as unknown as TeachingPackContent | null)?.courseId ===
        courseId
    )
    .map((r) => {
      const c = r.content as unknown as TeachingPackContent;
      return {
        id: r.id,
        title: r.title,
        weekLabel: c.weekLabel ?? null,
        slideCount: c.slideDeck?.slides?.length ?? 0,
        createdAt: r.createdAt.toISOString(),
      };
    });

  return (
    <TeachingPackIndex courseId={courseId} weeks={weeks} packs={packs} />
  );
}
