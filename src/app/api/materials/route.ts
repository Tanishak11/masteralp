import { NextResponse } from "next/server";
import { getMaterialsForUser, getMaterialsForCourse } from "@/lib/services/materials";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const url = new URL(req.url);
  const folderId = url.searchParams.get("folderId");
  const search = url.searchParams.get("search") ?? undefined;
  const status = url.searchParams.get("status") ?? undefined;
  const courseId = url.searchParams.get("courseId") ?? undefined;
  const tag = url.searchParams.get("tag") ?? undefined;
  const scope = url.searchParams.get("scope");

  if (scope === "professor" && courseId) {
    const materials = await getMaterialsForCourse(courseId, userId, {
      search,
      status,
    });
    return NextResponse.json(materials);
  }

  const materials = await getMaterialsForUser(userId, {
    folderId: folderId === "root" ? null : folderId ?? undefined,
    search,
    status,
    courseId,
    tag,
  });

  return NextResponse.json(materials);
}
