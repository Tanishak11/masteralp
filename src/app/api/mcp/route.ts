import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

/**
 * Model Context Protocol (MCP) Server endpoint.
 * Exposes MasterAlp data as structured tools for external AI agents.
 *
 * Auth: session-based (browser) OR Bearer API key (external tools).
 *
 * Tools:
 * - get_course_overview: Course info + stats
 * - get_student_mastery: Per-concept mastery for a student
 * - get_assessment_results: Assessment analytics
 * - get_at_risk_students: Students needing intervention
 * - search_content: Search across courses and questions
 */

interface MCPRequest {
  method: string;
  params: Record<string, unknown>;
}

async function authenticateMCP(
  req: Request
): Promise<{ userId: string } | NextResponse> {
  const authHeader = req.headers.get("authorization");

  if (authHeader?.startsWith("Bearer masteralp_")) {
    const apiKey = authHeader.slice(7);
    const integration = await db.integration.findFirst({
      where: {
        type: "MCP_SERVER",
        status: "CONNECTED",
        config: { path: ["apiKey"], equals: apiKey },
      },
      select: {
        id: true,
        organization: {
          select: {
            users: {
              where: { role: { in: ["UNIVERSITY_ADMIN", "PROFESSOR"] } },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });

    if (!integration || integration.organization.users.length === 0) {
      return apiError("Invalid API key", 401);
    }

    logger.info("MCP API key auth", { integrationId: integration.id });
    return { userId: integration.organization.users[0].id };
  }

  const authResult = await requireAuth("PROFESSOR", "UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;
  return { userId: authResult.userId };
}

interface MCPTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const TOOLS: MCPTool[] = [
  {
    name: "get_course_overview",
    description:
      "Get overview of a course including student count, assessment count, average score, and recent activity.",
    inputSchema: {
      type: "object",
      properties: {
        courseId: { type: "string", description: "The course ID" },
      },
      required: ["courseId"],
    },
  },
  {
    name: "get_student_mastery",
    description:
      "Get mastery data for a specific student across all concepts in a course.",
    inputSchema: {
      type: "object",
      properties: {
        studentId: { type: "string" },
        courseId: { type: "string" },
      },
      required: ["studentId", "courseId"],
    },
  },
  {
    name: "get_assessment_results",
    description:
      "Get aggregated results for an assessment including score distribution and question-level stats.",
    inputSchema: {
      type: "object",
      properties: {
        assessmentId: { type: "string" },
      },
      required: ["assessmentId"],
    },
  },
  {
    name: "get_at_risk_students",
    description:
      "Identify students who are at risk based on low scores, misconceptions, or declining trends.",
    inputSchema: {
      type: "object",
      properties: {
        courseId: { type: "string" },
        threshold: {
          type: "number",
          description: "Score threshold percentage (default: 60)",
        },
      },
      required: ["courseId"],
    },
  },
  {
    name: "search_content",
    description:
      "Search across courses, assessments, and questions by keyword.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
      },
      required: ["query"],
    },
  },
];

async function handleToolCall(
  tool: string,
  params: Record<string, unknown>,
  userId: string
) {
  switch (tool) {
    case "get_course_overview": {
      const courseId = params.courseId as string;
      const course = await db.course.findFirst({
        where: { id: courseId, professorId: userId },
        include: {
          _count: {
            select: { enrollments: true, assessments: true },
          },
        },
      });
      if (!course) return { error: "Course not found" };

      const avgScore = await db.assessmentAttempt.aggregate({
        where: {
          assessment: { courseId },
          status: "GRADED",
          percentage: { not: null },
        },
        _avg: { percentage: true },
      });

      return {
        id: course.id,
        title: course.title,
        code: course.code,
        term: course.term,
        studentCount: course._count.enrollments,
        assessmentCount: course._count.assessments,
        averageScore: avgScore._avg.percentage
          ? Math.round(avgScore._avg.percentage)
          : null,
      };
    }

    case "get_student_mastery": {
      const { studentId, courseId } = params as {
        studentId: string;
        courseId: string;
      };
      const mastery = await db.conceptMastery.findMany({
        where: { studentId, courseId },
        include: { concept: { select: { name: true } } },
        orderBy: { score: "asc" },
      });

      return mastery.map((m) => ({
        concept: m.concept.name,
        level: m.level,
        score: Math.round(m.score),
        hasMisconceptions: m.hasMisconceptions,
        isUnstable: m.isUnstable,
      }));
    }

    case "get_assessment_results": {
      const assessmentId = params.assessmentId as string;
      const attempts = await db.assessmentAttempt.findMany({
        where: { assessmentId, status: "GRADED" },
        select: { percentage: true, totalScore: true, maxPossible: true },
      });

      if (attempts.length === 0) return { totalAttempts: 0 };

      const scores = attempts
        .map((a) => a.percentage)
        .filter((p): p is number => p !== null);
      const avg =
        scores.length > 0
          ? scores.reduce((a, b) => a + b, 0) / scores.length
          : 0;

      return {
        totalAttempts: attempts.length,
        averageScore: Math.round(avg),
        highScore: Math.round(Math.max(...scores)),
        lowScore: Math.round(Math.min(...scores)),
        passRate: Math.round(
          (scores.filter((s) => s >= 60).length / scores.length) * 100
        ),
      };
    }

    case "get_at_risk_students": {
      const courseId = params.courseId as string;
      const threshold = (params.threshold as number) || 60;

      const enrollments = await db.enrollment.findMany({
        where: { courseId },
        include: {
          student: {
            select: {
              id: true,
              name: true,
              email: true,
              attempts: {
                where: {
                  assessment: { courseId },
                  status: "GRADED",
                },
                select: { percentage: true },
                orderBy: { startedAt: "desc" },
                take: 5,
              },
            },
          },
        },
      });

      const atRisk = enrollments
        .map((e) => {
          const scores = e.student.attempts
            .map((a) => a.percentage)
            .filter((p): p is number => p !== null);
          const avg =
            scores.length > 0
              ? scores.reduce((a, b) => a + b, 0) / scores.length
              : 0;
          return {
            studentId: e.student.id,
            name: e.student.name,
            email: e.student.email,
            averageScore: Math.round(avg),
            attemptCount: scores.length,
            isAtRisk: avg < threshold || scores.length === 0,
          };
        })
        .filter((s) => s.isAtRisk);

      return { threshold, atRiskCount: atRisk.length, students: atRisk };
    }

    case "search_content": {
      const q = params.query as string;
      const [courses, assessments] = await Promise.all([
        db.course.findMany({
          where: {
            professorId: userId,
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { code: { contains: q, mode: "insensitive" } },
            ],
          },
          select: { id: true, title: true, code: true },
          take: 5,
        }),
        db.assessment.findMany({
          where: {
            course: { professorId: userId },
            title: { contains: q, mode: "insensitive" },
          },
          select: {
            id: true,
            title: true,
            course: { select: { code: true } },
          },
          take: 5,
        }),
      ]);

      return {
        courses: courses.map((c) => ({
          id: c.id,
          title: c.title,
          code: c.code,
        })),
        assessments: assessments.map((a) => ({
          id: a.id,
          title: a.title,
          courseCode: a.course.code,
        })),
      };
    }

    default:
      return { error: `Unknown tool: ${tool}` };
  }
}

export async function GET() {
  return NextResponse.json({
    name: "masteralp-mcp",
    version: "1.0.0",
    description: "MasterAlp Adaptive Learning Platform MCP Server",
    tools: TOOLS,
  });
}

export async function POST(req: Request) {
  const authResult = await authenticateMCP(req);
  if (authResult instanceof NextResponse) return authResult;
  const { userId } = authResult;

  let body: MCPRequest;
  try {
    body = await req.json();
  } catch {
    return apiError("Invalid JSON", 400);
  }

  if (body.method === "tools/list") {
    return NextResponse.json({ tools: TOOLS });
  }

  if (body.method === "tools/call") {
    const toolName = body.params?.name as string;
    const toolArgs = (body.params?.arguments ?? {}) as Record<string, unknown>;

    if (!toolName) return apiError("Tool name is required", 400);

    try {
      const result = await handleToolCall(toolName, toolArgs, userId);
      logger.info("MCP tool call", { tool: toolName, userId });
      return NextResponse.json({ content: [{ type: "text", text: JSON.stringify(result, null, 2) }] });
    } catch (err) {
      logger.error("MCP tool call failed", {
        tool: toolName,
        error: String(err),
      });
      return apiError("Tool execution failed", 500);
    }
  }

  return apiError(`Unknown method: ${body.method}`, 400);
}
