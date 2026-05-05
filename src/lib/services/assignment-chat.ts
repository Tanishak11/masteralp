import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";
import { retrieveChunks, buildSourceContext } from "@/lib/services/retrieval";
import { AssignmentError } from "@/lib/services/assignments";
import { AssignmentStatus } from "@/generated/prisma/enums";
import type { AssignmentChatTurn } from "@/lib/types/assignments";

// Guided assignment chat. Grounding sources, in priority order:
//   1. Assignment.instructionsText (typed by the professor)
//   2. MaterialInsight of the instructions PDF (when present)
//   3. Top chunks from existing course materials
//
// Mode: "guided only" for V1 — the model is told to clarify, hint, and
// explain, never to write the deliverable for the student.
//
// Persistence: every user turn + assistant turn is stored in
// AssignmentChatMessage so reloads keep history.

const DISCLAIMER =
  "This assistant is here to help you understand the assignment, not replace your own work.";

const COURSE_CONTEXT_TOP_K = 8;
const COURSE_CONTEXT_CHARS = 6000;

const SYSTEM_BASE = `You are a guided assignment assistant. Your job is to help the student understand the assignment, clarify instructions, and offer hints.

Strict rules:
- Do NOT write the deliverable for the student. No final essays, no full code solutions, no fully-worked answers to the assignment's deliverable. Pose questions instead, point to relevant pieces, and explain concepts.
- If the student asks you to "just write it for me", refuse politely and offer to break the task into steps.
- Stay grounded in: the assignment instructions, the assignment overview/breakdown (if present), and any course materials provided in the system context. If the question goes beyond what's covered, say so honestly and suggest the student check with the professor.
- Keep responses focused and short (under 200 words unless the student asks for more depth).
- End every reply with the disclaimer: "${DISCLAIMER}"`;

export async function listChatHistory(
  assignmentId: string,
  userId: string,
  limit = 50
): Promise<AssignmentChatTurn[]> {
  // Both professor and student can read their own chat history; the access
  // check is implicit because messages are scoped to userId.
  const rows = await db.assignmentChatMessage.findMany({
    where: { assignmentId, userId },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  return rows.map((m) => ({
    id: m.id,
    role: m.role === "assistant" ? "assistant" : "user",
    content: m.content,
    createdAt: m.createdAt.toISOString(),
  }));
}

export async function clearChatHistory(
  assignmentId: string,
  userId: string
) {
  await db.assignmentChatMessage.deleteMany({
    where: { assignmentId, userId },
  });
}

interface AskOptions {
  assignmentId: string;
  studentId: string;
  question: string;
}

export async function askAssignmentTutor(
  opts: AskOptions
): Promise<{ answer: string; turnId: string }> {
  const trimmed = opts.question.trim();
  if (trimmed.length === 0) {
    throw new AssignmentError("Question cannot be empty", 400);
  }
  if (trimmed.length > 4000) {
    throw new AssignmentError("Question too long (max 4000 chars)", 400);
  }

  const a = await db.assignment.findUnique({
    where: { id: opts.assignmentId },
    select: {
      id: true,
      courseId: true,
      title: true,
      status: true,
      chatEnabled: true,
      instructionsText: true,
      instructionsMaterial: {
        select: {
          insight: {
            select: {
              shortSummary: true,
              detailedSummary: true,
              keyTakeaways: true,
              learningObjectives: true,
            },
          },
        },
      },
    },
  });
  if (!a || a.status !== AssignmentStatus.PUBLISHED) {
    throw new AssignmentError("Assignment not found", 404);
  }
  if (!a.chatEnabled) {
    throw new AssignmentError("Chat is disabled for this assignment", 400);
  }

  // Verify the student is enrolled.
  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId: a.courseId, studentId: opts.studentId },
    },
    select: { status: true },
  });
  if (!enrollment || enrollment.status !== "APPROVED") {
    throw new AssignmentError("Not enrolled in this course", 403);
  }

  // Persist the user's turn first so it survives even if generation fails.
  await db.assignmentChatMessage.create({
    data: {
      assignmentId: opts.assignmentId,
      userId: opts.studentId,
      role: "user",
      content: trimmed,
    },
  });

  // Build assignment grounding from professor text + AI breakdown.
  const insight = a.instructionsMaterial?.insight;
  const assignmentContextParts: string[] = [
    `Assignment title: ${a.title}`,
  ];
  if (a.instructionsText.trim().length > 0) {
    assignmentContextParts.push(
      `Professor's typed instructions:\n${a.instructionsText}`
    );
  }
  if (insight?.shortSummary) {
    assignmentContextParts.push(`Short summary: ${insight.shortSummary}`);
  }
  if (insight?.detailedSummary) {
    assignmentContextParts.push(
      `Detailed summary:\n${insight.detailedSummary}`
    );
  }
  const keyTakeaways = jsonStrings(insight?.keyTakeaways);
  if (keyTakeaways.length > 0) {
    assignmentContextParts.push(
      `Key takeaways:\n- ${keyTakeaways.join("\n- ")}`
    );
  }
  const objectives = jsonStrings(insight?.learningObjectives);
  if (objectives.length > 0) {
    assignmentContextParts.push(
      `Learning objectives:\n- ${objectives.join("\n- ")}`
    );
  }
  const assignmentContext = assignmentContextParts.join("\n\n");

  // Retrieval over course materials, best-effort.
  let courseContext = "";
  try {
    const materials = await db.material.findMany({
      where: {
        courseId: a.courseId,
        processingStatus: "READY",
      },
      select: { id: true, userId: true },
      take: 40,
    });
    if (materials.length > 0) {
      const chunks = await retrieveChunks({
        materialIds: materials.map((m) => m.id),
        query: trimmed,
        topK: COURSE_CONTEXT_TOP_K,
        userId: opts.studentId,
        allowedUserIds: materials.map((m) => m.userId),
      });
      courseContext = buildSourceContext(chunks, COURSE_CONTEXT_CHARS);
    }
  } catch (err) {
    logger.warn("[assignment-chat] retrieval failed; continuing without it", {
      assignmentId: opts.assignmentId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const systemBlocks: string[] = [SYSTEM_BASE];
  if (assignmentContext) systemBlocks.push(`Assignment context:\n${assignmentContext}`);
  if (courseContext)
    systemBlocks.push(`Course materials excerpts:\n${courseContext}`);

  // Pull recent history (user+assistant turns, oldest first) to give the
  // model continuity. Cap at the last ~12 turns to keep context small.
  const history = await db.assignmentChatMessage.findMany({
    where: { assignmentId: opts.assignmentId, userId: opts.studentId },
    orderBy: { createdAt: "desc" },
    take: 13, // includes the just-stored user turn at the head
    select: { role: true, content: true },
  });
  const conversation = history.reverse();

  const provider = getAIProvider();
  const reply = await provider.generateText({
    messages: [
      { role: "system", content: systemBlocks.join("\n\n") },
      ...conversation.map((m) => ({
        role: (m.role === "assistant" ? "assistant" : "user") as
          | "assistant"
          | "user",
        content: m.content,
      })),
    ],
    maxTokens: 600,
    temperature: 0.4,
    usageContext: {
      feature: "assignment-chat",
      userId: opts.studentId,
      courseId: a.courseId,
    },
  });

  const finalAnswer = sanitizeAnswer(
    reply ??
      "I'm not able to answer right now. Please try again in a moment, or check the assignment instructions and reach out to your professor if you're stuck."
  );

  const stored = await db.assignmentChatMessage.create({
    data: {
      assignmentId: opts.assignmentId,
      userId: opts.studentId,
      role: "assistant",
      content: finalAnswer,
    },
  });

  return { answer: finalAnswer, turnId: stored.id };
}

function jsonStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

function sanitizeAnswer(s: string): string {
  // Make sure the disclaimer is present without forcing duplicates.
  const trimmed = s.trim();
  if (trimmed.toLowerCase().includes(DISCLAIMER.toLowerCase())) return trimmed;
  return `${trimmed}\n\n${DISCLAIMER}`;
}
