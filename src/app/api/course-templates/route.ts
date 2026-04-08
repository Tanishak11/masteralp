import { NextResponse } from "next/server";
import { COURSE_TEMPLATES } from "@/lib/course-templates";

export async function GET() {
  const templates = COURSE_TEMPLATES.map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    subject: t.subject,
    topicCount: t.topics.length,
    conceptCount: t.concepts.length,
    chapterCount: t.chapters.length,
  }));

  return NextResponse.json(
    { templates },
    { headers: { "Cache-Control": "public, max-age=86400, stale-while-revalidate=3600" } }
  );
}
