import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { TeachingPackDetail } from "@/components/features/teaching/teaching-pack-detail";
import type { TeachingPackContent } from "@/lib/services/teaching-pack-generator";

export default async function TeachingPackDetailPage({
  params,
}: {
  params: Promise<{ courseId: string; packId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId, packId } = await params;
  const userId = session.user.id;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!course) notFound();

  const row = await db.generatedContent.findFirst({
    where: { id: packId, userId, type: "TEACHING_PACK" },
    select: { id: true, title: true, content: true, createdAt: true },
  });
  if (!row) notFound();

  const content = row.content as unknown as TeachingPackContent;
  if (content.courseId !== courseId) notFound();

  return (
    <TeachingPackDetail
      courseId={courseId}
      pack={{
        id: row.id,
        title: row.title,
        createdAt: row.createdAt.toISOString(),
        content,
      }}
    />
  );
}
