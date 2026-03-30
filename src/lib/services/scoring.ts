import { db } from "@/lib/db";
import { generateDiagnosticProfile } from "@/lib/services/diagnostics";
import { generateRemediationPlan } from "@/lib/services/remediation";

export async function scoreAttempt(attemptId: string) {
  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      responses: { include: { question: true } },
      assessment: { include: { questions: true } },
    },
  });

  if (!attempt) throw new Error("Attempt not found");

  let totalAwarded = 0;
  const maxPossible = attempt.assessment.questions.reduce(
    (sum, q) => sum + q.points,
    0
  );

  for (const response of attempt.responses) {
    const question = response.question;
    let isCorrect = false;
    let awardedPoints = 0;

    const answer = response.answer;
    const answerKey = question.answerKey as Record<string, unknown> | null;

    switch (question.type) {
      case "MULTIPLE_CHOICE": {
        if (answerKey && answer != null) {
          const selectedIndex =
            typeof answer === "object" && answer !== null
              ? (answer as { selectedIndex?: number }).selectedIndex
              : answer;
          isCorrect = selectedIndex === answerKey.correctIndex;
        }
        break;
      }
      case "MULTIPLE_SELECT": {
        if (answerKey && answer != null) {
          const selected =
            typeof answer === "object" && answer !== null
              ? (answer as { selectedIndices?: number[] }).selectedIndices || []
              : [];
          const correct = (answerKey.correctIndices as number[]) || [];
          isCorrect =
            selected.length === correct.length &&
            selected.every((s: number) => correct.includes(s));
        }
        break;
      }
      case "TRUE_FALSE": {
        if (answerKey && answer != null) {
          const studentAnswer =
            typeof answer === "object" && answer !== null
              ? (answer as { value?: boolean }).value
              : answer;
          isCorrect = studentAnswer === answerKey.correct;
        }
        break;
      }
      case "SHORT_ANSWER": {
        if (answerKey && answer != null) {
          const studentText =
            typeof answer === "object" && answer !== null
              ? (answer as { text?: string }).text || ""
              : String(answer);
          const accepted =
            (answerKey.acceptedAnswers as string[]) || [];
          isCorrect = accepted.some(
            (a) => a.toLowerCase().trim() === studentText.toLowerCase().trim()
          );
        }
        break;
      }
      case "LONG_ANSWER": {
        // AI scoring deferred — award partial credit based on non-empty response
        if (answer) {
          const studentText =
            typeof answer === "object" && answer !== null
              ? (answer as { text?: string }).text || ""
              : String(answer);
          if (studentText.trim().length > 0) {
            awardedPoints = question.points * 0.7;
            isCorrect = false;
          }
        }
        break;
      }
    }

    if (question.type !== "LONG_ANSWER") {
      awardedPoints = isCorrect ? question.points : 0;
    }

    totalAwarded += awardedPoints;

    await db.attemptResponse.update({
      where: { id: response.id },
      data: {
        isCorrect,
        awardedPoints,
      },
    });
  }

  const percentage = maxPossible > 0 ? (totalAwarded / maxPossible) * 100 : 0;

  await db.assessmentAttempt.update({
    where: { id: attemptId },
    data: {
      status: "GRADED",
      totalScore: totalAwarded,
      maxPossible,
      percentage,
    },
  });

  try {
    await generateDiagnosticProfile(attemptId);
    await generateRemediationPlan(attemptId);
  } catch (err) {
    console.error("Failed to generate diagnostic/remediation:", err);
  }
}
