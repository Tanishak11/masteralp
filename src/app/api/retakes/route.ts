import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { generateRetakeVersion } from "@/lib/services/retakes";
import { z } from "zod/v4";

const postBodySchema = z.object({
  attemptId: z.string().min(1),
});

const retakeApprovalStatusEnum = z.enum([
  "PENDING_REVIEW",
  "APPROVED",
  "REJECTED",
  "AUTO_APPROVED",
]);

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = postBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { attemptId } = parsed.data;

  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId },
    select: { studentId: true },
  });

  if (!attempt || attempt.studentId !== session.user.id) {
    return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  }

  try {
    const retake = await generateRetakeVersion(attemptId);
    return NextResponse.json({ retake }, { status: 201 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to generate retake";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "PROFESSOR") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const statusRaw = searchParams.get("status");
  let approvalStatusFilter:
    | z.infer<typeof retakeApprovalStatusEnum>
    | undefined;
  if (statusRaw) {
    const parsed = retakeApprovalStatusEnum.safeParse(statusRaw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid status filter", details: parsed.error.issues },
        { status: 400 }
      );
    }
    approvalStatusFilter = parsed.data;
  }

  const retakes = await db.retakeVersion.findMany({
    where: {
      assessment: { course: { professorId: session.user.id } },
      ...(approvalStatusFilter
        ? { approvalStatus: approvalStatusFilter }
        : {}),
    },
    include: {
      assessment: { select: { id: true, title: true, courseId: true } },
      sourceAttempt: {
        select: {
          id: true,
          studentId: true,
          percentage: true,
          status: true,
          student: { select: { id: true, name: true, email: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ retakes });
}
