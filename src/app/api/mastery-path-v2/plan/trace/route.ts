import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isV2Enabled } from "@/lib/feature-flags";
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

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!STAFF_ROLES.has(session.user.role)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (!(await isV2Enabled(session.user.id))) {
    return NextResponse.json({ error: "v2 not enabled" }, { status: 403 });
  }

  const enrollment = await db.enrollment.findFirst({
    where: { studentId: session.user.id },
    orderBy: { enrolledAt: "desc" },
    select: { courseId: true },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "not enrolled" }, { status: 400 });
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
