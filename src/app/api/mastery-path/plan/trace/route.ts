import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import type { AgentTrace } from "@/lib/agents/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/// Roles permitted to inspect the agent trace. Mirrors the staff gate on the
/// professor dashboard: the same people who can see student-identifiable data
/// elsewhere can see this. Students explicitly cannot read their own trace —
/// the rationale is keeping the staff-debug surface unambiguous.
const STAFF_ROLES = new Set([
  "UNIVERSITY_ADMIN",
  "PROFESSOR",
  "TEACHING_ASSISTANT",
  "MASTERALP_STAFF",
]);

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!STAFF_ROLES.has(session.user.role)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const url = new URL(req.url);
  const courseId = url.searchParams.get("courseId");
  if (!courseId) {
    return NextResponse.json({ error: "courseId is required" }, { status: 400 });
  }

  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "not enrolled" }, { status: 404 });
  }

  const cache = await db.pathPlanCache.findUnique({
    where: {
      studentId_courseId: {
        studentId: session.user.id,
        courseId: enrollment.courseId,
      },
    },
    select: { agentTrace: true, generatedAt: true },
  });

  if (!cache?.agentTrace) {
    return NextResponse.json({ error: "no trace cached" }, { status: 404 });
  }

  return NextResponse.json({
    trace: cache.agentTrace as unknown as AgentTrace,
    generatedAt: cache.generatedAt.toISOString(),
  });
}
