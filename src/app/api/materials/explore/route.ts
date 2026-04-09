import { NextResponse } from "next/server";
import { exploreMaterials } from "@/lib/services/content-intelligence";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { session, userId } = authResult;

  const url = new URL(req.url);
  const scope = url.searchParams.get("scope");
  const options = {
    topic: url.searchParams.get("topic") ?? undefined,
    concept: url.searchParams.get("concept") ?? undefined,
    difficulty: url.searchParams.get("difficulty") ?? undefined,
    materialType: url.searchParams.get("materialType") ?? undefined,
    module: url.searchParams.get("module") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    recommendedUse: url.searchParams.get("recommendedUse") ?? undefined,
    search: url.searchParams.get("search") ?? undefined,
    courseId: url.searchParams.get("courseId") ?? undefined,
    // scope=general restricts to materials with courseId=null (the
    // unassigned "General" library view).
    generalOnly: scope === "general",
    assessmentRelevance: url.searchParams.get("assessmentRelevance") ?? undefined,
    sortBy: (url.searchParams.get("sortBy") ?? "relevance") as "relevance" | "difficulty" | "studyTime" | "quality" | "recent",
    limit: url.searchParams.get("limit") ? parseInt(url.searchParams.get("limit")!) : 50,
    offset: url.searchParams.get("offset") ? parseInt(url.searchParams.get("offset")!) : 0,
  };

  const result = await exploreMaterials(userId, session.user.role, options);
  return NextResponse.json(result);
}
