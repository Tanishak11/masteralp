// Template-only fallback provider. Lives in its own file so the concrete
// providers (OpenAI/Anthropic/Gemini) can import it without creating a
// circular runtime dep with provider.ts. Type-only imports below are
// erased at runtime, so no cycle even though the interfaces live in
// provider.ts.
import type {
  AIProvider,
  ExplanationContext,
  PracticeQuestionContext,
  TeacherSummaryContext,
} from "./provider";

function templateExplanation(context: ExplanationContext): string {
  if (!context.isCorrect && context.confidence === "HIGH") {
    return (
      `You answered questions about "${context.conceptName}" with high confidence but got them wrong. ` +
      `This often indicates a misconception — you may have learned an incorrect rule or pattern. ` +
      `Go back to the source material and look for the specific definition or formula. ` +
      `Try to identify exactly where your understanding diverges from the correct concept.`
    );
  }

  if (context.isCorrect && context.confidence === "LOW") {
    return (
      `You got "${context.conceptName}" right, but your confidence was low. ` +
      `This suggests you may have guessed or are uncertain about the underlying principle. ` +
      `Practice more problems until you can explain the reasoning, not just arrive at the answer.`
    );
  }

  return (
    `You scored ${Math.round(context.percentage)}% on questions about "${context.conceptName}". ` +
    `Focus on reviewing the core definitions and practice problems for this area. ` +
    `Pay particular attention to the underlying concepts rather than memorizing procedures.`
  );
}

function templateTeacherSummary(context: TeacherSummaryContext): string {
  const parts: string[] = [];
  parts.push(
    `${context.courseName}: ${context.studentCount} students, ${context.avgScore}% average score.`
  );
  if (context.misconceptionConcepts.length > 0) {
    parts.push(
      `Misconception signals detected in: ${context.misconceptionConcepts.join(", ")}.`
    );
  }
  if (context.weakTopics.length > 0) {
    parts.push(`Weakest topics: ${context.weakTopics.join(", ")}.`);
  }
  if (context.atRiskStudentCount > 0) {
    parts.push(
      `${context.atRiskStudentCount} student${context.atRiskStudentCount !== 1 ? "s" : ""} flagged as at-risk.`
    );
  }
  return parts.join(" ");
}

export class FallbackProvider implements AIProvider {
  async generateExplanation(context: ExplanationContext): Promise<string> {
    return templateExplanation(context);
  }

  async generatePracticeQuestions(
    context: PracticeQuestionContext
  ): Promise<{ prompt: string }[]> {
    const questions: { prompt: string }[] = [];
    for (let i = 0; i < context.count; i++) {
      questions.push({
        prompt: `Explain the key principles of ${context.conceptName}. What are the most important ideas to understand?`,
      });
    }
    return questions;
  }

  async generateTeacherSummary(
    context: TeacherSummaryContext
  ): Promise<string> {
    return templateTeacherSummary(context);
  }

  async generateText(): Promise<string | null> {
    return null;
  }
}
