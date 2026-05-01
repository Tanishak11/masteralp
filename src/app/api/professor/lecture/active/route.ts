import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * GET /api/professor/lecture/active — does this professor have an active
 * lecture session right now? Used by the W4 sidebar to surface a "live"
 * pulse on the Lecture Live nav item.
 *
 * Defensive: if `lectureSession` doesn't exist on this branch, returns
 * `{ hasActive: false }` rather than 500.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ hasActive: false });
  }
  try {
    const dbAny = db as unknown as {
      lectureSession?: {
        findFirst: (args: unknown) => Promise<{ id: string } | null>;
      };
    };
    if (!dbAny.lectureSession) return NextResponse.json({ hasActive: false });
    const row = await dbAny.lectureSession.findFirst({
      where: {
        professorId: session.user.id,
        endedAt: null,
      },
      select: { id: true },
    });
    return NextResponse.json({ hasActive: row !== null, sessionId: row?.id ?? null });
  } catch {
    return NextResponse.json({ hasActive: false });
  }
}
