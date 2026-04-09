import { redirect } from "next/navigation";

// ───────────────────────────────────────────────────────────────────────────
//  This page used to be a separate "course materials" view backed by the
//  legacy `CourseMaterial` table — a completely different schema from the
//  modern `Material` table used by /professor/materials (with file uploads,
//  AI analysis, chunks, knowledge graph, retrieval v2, etc.).
//
//  That was the root cause of the "material added to General doesn't show
//  up in course materials" bug. The two views were reading from different
//  tables with no relationship.
//
//  Fix: redirect this route to the modern Content Library with the
//  course filter preset. A course-assigned material now appears here
//  because both "General" and "course-specific" flows are backed by the
//  same `Material` table, filtered by courseId.
// ───────────────────────────────────────────────────────────────────────────

export default async function LegacyCourseMaterialsRedirect({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  redirect(`/professor/materials?courseId=${courseId}`);
}
