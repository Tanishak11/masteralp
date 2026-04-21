import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

/**
 * GET /api/admin/bugs
 *
 * Admin-only list of all bug reports for the triage dashboard.
 * Sorted by priority DESC (HIGH first), then createdAt DESC.
 */
export async function GET() {
  const authResult = await requireAuth("UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;

  const bugs = await db.bugReport.findMany({
    orderBy: [{ createdAt: "desc" }],
    take: 200,
    include: {
      reporter: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  });

  // Priority sort: HIGH → MEDIUM → LOW → null (untriaged)
  const priorityOrder: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  const sorted = [...bugs].sort((a, b) => {
    const ap = a.priority ? priorityOrder[a.priority] ?? 3 : 3;
    const bp = b.priority ? priorityOrder[b.priority] ?? 3 : 3;
    if (ap !== bp) return ap - bp;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  return NextResponse.json({ bugs: sorted });
}
