import { z } from "zod/v4";

export const createCourseSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  code: z.string().min(1, "Code is required").max(20),
  term: z.string().min(1, "Term is required").max(50),
  description: z.string().max(2000).optional(),
});

export const updateCourseSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  code: z.string().min(1).max(20).optional(),
  term: z.string().min(1).max(50).optional(),
  description: z.string().max(2000).nullable().optional(),
  isActive: z.boolean().optional(),
  joinCode: z.string().max(10).optional(),
  generateJoinCode: z.boolean().optional(),
});

export const createAssessmentSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  type: z.enum(["DIAGNOSTIC", "FORMATIVE", "SUMMATIVE", "PRACTICE"]),
  instructions: z.string().max(5000).optional(),
  timeLimit: z.number().int().min(1).max(600).optional(),
});

export const updateAssessmentSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  instructions: z.string().max(5000).optional(),
  timeLimit: z.number().int().min(1).max(600).nullable().optional(),
  closesAt: z.string().datetime().nullable().optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "CLOSED", "ARCHIVED"]).optional(),
});

export const createInterventionSchema = z.object({
  studentId: z.string().min(1, "Student ID is required"),
  type: z.enum([
    "EARLY_WARNING",
    "MISCONCEPTION_ALERT",
    "PRAISE",
    "STUDY_REMINDER",
    "CUSTOM",
  ]),
  title: z.string().min(1, "Title is required").max(200),
  message: z.string().min(1, "Message is required").max(2000),
});

export const joinCourseSchema = z.object({
  code: z.string().min(4, "Code must be at least 4 characters").max(10),
});

export const bulkEnrollSchema = z.object({
  emails: z.array(z.string().email("Invalid email")).min(1).max(200),
});

export const updateProfileSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
});

export const practiceRequestSchema = z.object({
  concept: z.string().min(1, "Concept name is required").max(200),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).optional(),
  count: z.number().int().min(1).max(10).optional(),
});

export const explainRequestSchema = z.object({
  concept: z.string().min(1, "Concept name is required").max(200),
});

export const questionImportSchema = z.object({
  questions: z
    .array(
      z.object({
        type: z.enum([
          "MULTIPLE_CHOICE",
          "SHORT_ANSWER",
          "TRUE_FALSE",
          "ESSAY",
          "FILL_IN_THE_BLANK",
        ]),
        prompt: z.string().min(1).max(5000),
        points: z.number().int().min(0).max(100).optional(),
        difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).optional(),
        explanation: z.string().max(2000).optional(),
        options: z.array(z.string()).optional(),
        answerKey: z.unknown().optional(),
      })
    )
    .min(1, "At least one question is required")
    .max(100),
});
