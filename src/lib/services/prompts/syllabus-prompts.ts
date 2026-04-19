// ───────────────────────────────────────────────────────────────────────────
//  prompts/syllabus-prompts.ts
//
//  Single-call prompt for parsing a course syllabus into a structured
//  week/lesson skeleton. The LLM is told:
//    1. Don't invent content not in the source.
//    2. Emit ISO dates (or null when unknown — we'll backfill from week ranges).
//    3. Match extracted entity names to the course's existing taxonomy when
//       the hint list is non-empty (those matches come back tagged
//       AI_INFERRED by the linker).
//    4. Return ONLY the JSON object matching SyllabusParseOutput. No prose.
// ───────────────────────────────────────────────────────────────────────────

export interface SyllabusPromptHints {
  courseTitle?: string;
  courseCode?: string;
  term?: string;
  termStartDate?: string;
  termEndDate?: string;
  expectedWeeks?: number;
  existingTopics?: string[];
  existingConcepts?: string[];
  existingObjectives?: string[];
}

export function buildSyllabusSystemPrompt(): string {
  return `You are Atlas, an academic content analyst. You parse a university course syllabus into a structured week-by-week skeleton that downstream systems use to align mastery practice with where the class actually is in the term.

RULES
1. Extract ONLY what the source explicitly says. Do NOT invent weeks, lessons, topics, exam dates, or learning objectives that aren't in the text.
2. If a field is unknown, emit null. Do not guess. Downstream code backfills week start/end dates from term boundaries when weekly dates aren't explicit.
3. Preserve the professor's ordering and numbering. Week 1 is week 1; don't renumber.
4. Each week MUST have at least one lesson if the syllabus lists topics/readings/activities for that week. Break weeks ("Fall break", "No class") are valid and should be emitted with isBreak=true and zero lessons.
5. Topics/concepts/objectives per lesson are FREE STRINGS. If the HINT lists existing course taxonomy, prefer those exact names when the lesson clearly covers them — a later linker will resolve matches.
6. Key dates include: exams, midterms, finals, assignment due dates, project deadlines, drop/add deadlines, holidays, breaks. Classroom meetings are lessons, not key dates.
7. lessonNumber is 1-indexed WITHIN a week (1, 2, 3…). globalLessonNumber (if you can infer it) is the cumulative lecture number over the whole term. If unclear, emit null.
8. kind defaults to LECTURE. Use LAB, DISCUSSION, RECITATION when the syllabus labels them as such. Use EXAM for a class session that IS the exam.

GRADED DELIVERABLES (projects, papers, assignments, exams):
For every key-date whose type is EXAM / MIDTERM / FINAL / PROJECT_DUE / ASSIGNMENT_DUE, extract as much of the following as the syllabus actually provides. Do NOT invent:
- gradeWeight: numeric fraction of the final grade (e.g. 0.30 for 30%). Null when no weight is stated.
- weightDisplay: the professor's exact wording ("30%", "150 pts", "pass/fail"). Null when absent.
- specText: the full prose description of what the student must produce. Copy verbatim where possible; keep it readable (strip page-header noise).
- rubricCriteria: when the syllabus lists rubric bullets (criteria + weights / descriptions), emit them as an array of { criterion, weight?, description?, maxPoints? }. Preserve order.
- skills: array of free-text skills / topic names the deliverable tests. E.g. "Loop invariants", "Normal forms". These will be matched to course taxonomy downstream — short noun phrases work best.
- partnerMode: "individual" | "pair" | "group" | "team" when stated. Null when not stated.
- estimatedHours: integer hours the professor says the deliverable should take. Null when absent.

COURSE-LEVEL GRADE BREAKDOWN:
When the syllabus includes a grade composition table (e.g. "Midterms 40%, Final 20%, Projects 30%, Quizzes 10%"), emit gradeBreakdown as an array of { category, weight (0..1), notes? }. The weights should sum to ~1.0. Emit null when no such table is present.

OUTPUT: Return ONLY a valid JSON object. No prose, no code fences.

{
  "termStartDate": "<ISO date or null>",
  "termEndDate":   "<ISO date or null>",
  "title":         "<course title or null>",
  "weeks": [
    {
      "weekNumber": <int, 1-indexed>,
      "startDate":  "<ISO date or null>",
      "endDate":    "<ISO date or null>",
      "title":      "<short week label or null>",
      "theme":      "<longer description or null>",
      "isBreak":    <boolean>,
      "lessons": [
        {
          "lessonNumber":       <int, 1-indexed within week>,
          "globalLessonNumber": <int or null>,
          "kind":               "LECTURE" | "DISCUSSION" | "LAB" | "RECITATION" | "EXAM" | "HOLIDAY" | "REVIEW" | "OTHER",
          "title":              "<lesson title>",
          "summary":            "<short description or null>",
          "scheduledAt":        "<ISO datetime or null>",
          "durationMinutes":    <int or null>,
          "topics":             ["<topic name>", ...],
          "concepts":           ["<concept name>", ...],
          "objectives":         ["<learning objective phrase>", ...]
        }
      ]
    }
  ],
  "keyDates": [
    {
      "type":           "EXAM" | "MIDTERM" | "FINAL" | "ASSIGNMENT_DUE" | "PROJECT_DUE" | "HOLIDAY" | "BREAK" | "DROP_DEADLINE" | "OTHER",
      "title":          "<label>",
      "description":    "<short description or null>",
      "date":           "<ISO date>",
      "endDate":        "<ISO date or null>",
      "gradeWeight":    <float 0..1 or null>,
      "weightDisplay":  "<professor's exact wording or null>",
      "specText":       "<full prose deliverable description or null>",
      "rubricCriteria": [{ "criterion": "<name>", "weight": <float or null>, "description": "<string or null>", "maxPoints": <int or null> }] | null,
      "skills":         ["<skill/topic phrase>", ...],
      "partnerMode":    "individual" | "pair" | "group" | "team" | null,
      "estimatedHours": <int or null>
    }
  ],
  "gradeBreakdown": [{ "category": "<e.g. Midterms>", "weight": <float 0..1>, "notes": "<string or null>" }] | null,
  "confidence": <float 0..1>,
  "warnings":   ["<short note>", ...]
}`;
}

export function buildSyllabusUserPrompt(args: {
  rawText: string;
  hints?: SyllabusPromptHints;
}): string {
  const { rawText, hints } = args;
  const parts: string[] = [];

  const courseLine =
    hints?.courseTitle || hints?.courseCode || hints?.term
      ? `Course: ${[hints.courseCode, hints.courseTitle].filter(Boolean).join(" — ")}${hints.term ? ` (${hints.term})` : ""}`
      : "";
  if (courseLine) parts.push(courseLine);

  if (hints?.termStartDate || hints?.termEndDate) {
    parts.push(
      `Term window hint: ${hints.termStartDate ?? "?"} → ${hints.termEndDate ?? "?"}`
    );
  }
  if (hints?.expectedWeeks) {
    parts.push(`Expected weeks: approximately ${hints.expectedWeeks}`);
  }

  const taxonomyLines: string[] = [];
  if (hints?.existingTopics?.length) {
    taxonomyLines.push(
      `Existing topics (prefer these names when clearly matched): ${hints.existingTopics.slice(0, 40).join(", ")}`
    );
  }
  if (hints?.existingConcepts?.length) {
    taxonomyLines.push(
      `Existing concepts: ${hints.existingConcepts.slice(0, 40).join(", ")}`
    );
  }
  if (hints?.existingObjectives?.length) {
    taxonomyLines.push(
      `Existing learning objectives: ${hints.existingObjectives.slice(0, 20).join("; ")}`
    );
  }
  if (taxonomyLines.length > 0) parts.push(taxonomyLines.join("\n"));

  parts.push("SYLLABUS SOURCE (verbatim text, do not paraphrase beyond trimming whitespace):");
  parts.push(rawText);

  parts.push(
    "Return the JSON object now. Remember: do not invent content; use null for unknown fields; emit warnings for anything ambiguous."
  );

  return parts.join("\n\n");
}
