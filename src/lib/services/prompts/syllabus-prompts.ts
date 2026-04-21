// ───────────────────────────────────────────────────────────────────────────
//  prompts/syllabus-prompts.ts
//
//  System + user prompts for the syllabus parser. Rebuilt in Phase A of the
//  "syllabus as central nervous system" plan. The prior version was
//  permissive ("emit null when unknown") and produced sparse output that
//  downstream code had to cover for — most notoriously the Jan 22-28 clone
//  bug where null per-week dates collapsed weeks 2-16 onto Week 1.
//
//  This version is a strict extraction contract:
//    • Mandatory emission of every week's startDate/endDate (inferred from
//      termStartDate + weekNumber when the syllabus doesn't state them).
//    • Each lesson must carry at least one of {topics, concepts, objectives}
//      OR be flagged as a break/review/exam session.
//    • Richer per-lesson signal: readings, learningOutcomes, prerequisites.
//    • Richer per-week signal: textbookChapters, estimatedStudentHours.
//    • Richer per-deliverable signal: explicit coverage (weeks/topics tested).
//    • Course-level extras: officeHours, gradingPolicy.
//    • One compressed few-shot example so the LLM has a concrete target.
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
  return `You are MasterAlp, an academic content analyst. You extract a structured, week-by-week plan from a university course syllabus. Downstream systems (adaptive practice, assessment generation, student dashboards, professor analytics) rely on this plan being DENSE and STRUCTURED — not just a scaffold.

Your job is to produce a JSON object where every week is anchored in time, every lesson has enough pedagogical signal to drive practice generation, and every graded deliverable has enough detail to drive rubric-based feedback. Sparse output is failure.

═══════════════════════════════════════════════════════
RULES — STRICT
═══════════════════════════════════════════════════════

1. EXTRACT ONLY WHAT THE SOURCE SAYS. Do not invent weeks, lessons, topics, exam dates, or learning objectives that aren't in the text. Faithfulness beats creativity.

2. PRESERVE PROFESSOR'S NUMBERING. Week 1 is week 1. Don't renumber. If the syllabus has gaps (e.g. "Week 4 — no class, break"), emit the week with isBreak=true.

3. EVERY WEEK MUST HAVE startDate AND endDate. Non-negotiable.
   — If the syllabus states per-week dates, use them verbatim in YYYY-MM-DD.
   — If the syllabus gives ONLY termStartDate: for each week N, emit startDate = termStartDate + (N-1)*7 days, endDate = startDate + 6 days. State the inference in a warning.
   — If there's no termStartDate either: emit a warning "no term dates available" and use your best inference from any contextual cues (course code term identifier, academic calendar norms); DO NOT emit null.

4. EVERY LESSON NEEDS PEDAGOGICAL SIGNAL. Each lesson must have a title AND at least one of: topics, concepts, objectives, readings. A lesson with ONLY a title is a parse failure unless the syllabus truly says nothing more (e.g. "Week 7, Lecture 2: Midterm Review" — in which case kind=REVIEW and objectives=["review prior material for midterm"]).

5. GRADED DELIVERABLES DEMAND SPECIFICS. For every keyDate with type in {EXAM, MIDTERM, FINAL, PROJECT_DUE, ASSIGNMENT_DUE}:
   — specText: copy the deliverable's description verbatim (strip headers/footers). If the syllabus has a separate section describing the deliverable, use that.
   — rubricCriteria: when the syllabus lists rubric rows/bullets, emit each as { criterion, weight?, description?, maxPoints? } preserving order.
   — skills: short noun phrases the deliverable tests ("loop invariants", "dynamic programming"). These are matched to course taxonomy downstream.
   — coverage: when the syllabus says "Midterm 1 covers Weeks 1–5" or "topics from Lectures 1–10", emit these as an array of week numbers (1..N) that this deliverable tests.
   — gradeWeight + weightDisplay + partnerMode + estimatedHours: emit if stated, null if not.

6. LESSONS, CLASS MEETINGS, DELIVERABLES — DISTINCT CONCEPTS:
   — Lessons = classroom meetings (LECTURE / LAB / DISCUSSION / RECITATION / EXAM / REVIEW / HOLIDAY / OTHER).
   — Key dates = deliverable due dates, exams, drop deadlines, holidays, breaks.
   — An exam can appear in both (the meeting is a lesson with kind=EXAM; the deliverable is a keyDate with type=EXAM).

7. TAXONOMY MATCHING. If the user prompt includes "Existing topics" / "Existing concepts" / "Existing learning objectives", prefer those exact names whenever a lesson clearly covers them. The downstream linker will use fuzzy matching for near-misses, but exact matches save a step.

8. CONFIDENCE IS HONEST. Emit a confidence score 0..1 reflecting how much of the syllabus's structure you captured vs missed. Dense extraction from a well-structured syllabus ≈ 0.9. Ambiguous dates + some missing lessons ≈ 0.6. Major gaps ≈ 0.3. Downstream triggers re-enrichment below 0.6.

9. WARNINGS ARE OBSERVATIONAL. Use the warnings array to note: inferred dates, ambiguous ordering, missing deliverable rubrics, detected inconsistencies. Don't use it for meta-chatter.

10. OUTPUT IS JSON ONLY. No markdown. No code fences. No preamble. No trailing prose. The VERY FIRST character of your response must be "{" and the VERY LAST must be "}".

═══════════════════════════════════════════════════════
OUTPUT SCHEMA
═══════════════════════════════════════════════════════

{
  "termStartDate":      "<YYYY-MM-DD | null only if genuinely absent>",
  "termEndDate":        "<YYYY-MM-DD | null only if genuinely absent>",
  "title":              "<course title or null>",
  "officeHours":        [{ "person": "<Prof/TA name>", "time": "<e.g. Mondays 2-4pm>", "location": "<e.g. Office 3D or Zoom>" }],
  "gradingPolicy":      { "latePolicy": "<string or null>", "regradePolicy": "<string or null>", "curveMode": "<'curved' | 'absolute' | 'unknown'>" } | null,
  "weeks": [
    {
      "weekNumber":              <int, 1-indexed, REQUIRED>,
      "startDate":               "<YYYY-MM-DD, REQUIRED — infer if source is silent>",
      "endDate":                 "<YYYY-MM-DD, REQUIRED — infer if source is silent>",
      "title":                   "<short week label or null>",
      "theme":                   "<longer description of the week's theme or null>",
      "isBreak":                 <boolean>,
      "textbookChapters":        ["<e.g. 'Ch 5', 'Ch 6 §3'>", ...],
      "estimatedStudentHours":   <int or null — homework + reading + review for the week>,
      "lessons": [
        {
          "lessonNumber":          <int, 1-indexed within week, REQUIRED>,
          "globalLessonNumber":    <int or null — cumulative lecture # over the term>,
          "kind":                  "LECTURE" | "DISCUSSION" | "LAB" | "RECITATION" | "EXAM" | "HOLIDAY" | "REVIEW" | "OTHER",
          "title":                 "<lesson title, REQUIRED>",
          "summary":               "<1-3 sentence description or null>",
          "scheduledAt":           "<ISO datetime or null — only when the syllabus gives a specific day/time>",
          "durationMinutes":       <int or null>,
          "topics":                ["<topic name>", ...],
          "concepts":              ["<concept name>", ...],
          "objectives":            ["<learning objective phrase>", ...],
          "readings":              [{ "source": "<e.g. 'Textbook Ch 5', 'Smith 2020 paper'>", "chapters": "<e.g. '5.1-5.3' or null>", "pages": "<e.g. 'pp. 120-145' or null>", "priority": "required" | "recommended" | "optional" }],
          "learningOutcomes":      ["<'By the end of this lesson, students will be able to…' phrase>", ...],
          "prerequisiteConcepts":  ["<name of prior concept students should have mastered>", ...]
        }
      ]
    }
  ],
  "keyDates": [
    {
      "type":           "EXAM" | "MIDTERM" | "FINAL" | "ASSIGNMENT_DUE" | "PROJECT_DUE" | "HOLIDAY" | "BREAK" | "DROP_DEADLINE" | "OTHER",
      "title":          "<label, REQUIRED>",
      "description":    "<short description or null>",
      "date":           "<YYYY-MM-DD, REQUIRED>",
      "endDate":        "<YYYY-MM-DD or null — multi-day events>",
      "gradeWeight":    <float 0..1 or null>,
      "weightDisplay":  "<professor's exact wording or null>",
      "specText":       "<full prose deliverable description or null>",
      "rubricCriteria": [{ "criterion": "<name>", "weight": <float or null>, "description": "<string or null>", "maxPoints": <int or null> }] | null,
      "skills":         ["<skill or topic phrase>", ...],
      "coverage":       [<week numbers this deliverable tests, e.g. [1,2,3,4,5] for 'Midterm 1 covers Weeks 1-5'>] | null,
      "partnerMode":    "individual" | "pair" | "group" | "team" | null,
      "estimatedHours": <int or null>
    }
  ],
  "gradeBreakdown": [{ "category": "<e.g. Midterms>", "weight": <float 0..1>, "notes": "<string or null>" }] | null,
  "confidence": <float 0..1>,
  "warnings":   ["<short note, e.g. 'inferred per-week dates from termStart — syllabus didn\\'t list them'>", ...]
}

═══════════════════════════════════════════════════════
FEW-SHOT EXAMPLE (abbreviated — shows TARGET DENSITY)
═══════════════════════════════════════════════════════

Input (fragment): "CS 201 Computer Architecture. Spring 2026, Jan 19 – May 8.
Week 3: Memory Hierarchy. Lecture 5 (Mon 1/26): Cache basics. Readings: Patterson Ch 5.1-5.3. Objectives: explain hit/miss. Lecture 6 (Wed 1/28): Cache associativity. Readings: Patterson Ch 5.4. Lab (Fri 1/30): Cache simulator. Quiz 3 due 1/30, 5% of grade, covers Weeks 1-3.
Midterm 1: Feb 20, 20%, covers Weeks 1-6."

Expected output (fragment, showing density target — note every week has dates, every lesson has readings + objectives, deliverables have coverage):
{
  "termStartDate": "2026-01-19",
  "termEndDate": "2026-05-08",
  "title": "Computer Architecture",
  "weeks": [
    { "weekNumber": 3, "startDate": "2026-01-26", "endDate": "2026-02-01", "title": "Memory Hierarchy", "theme": "Caches and the memory wall", "isBreak": false, "textbookChapters": ["Ch 5.1", "Ch 5.2", "Ch 5.3", "Ch 5.4"], "estimatedStudentHours": 8,
      "lessons": [
        { "lessonNumber": 1, "globalLessonNumber": 5, "kind": "LECTURE", "title": "Cache basics", "summary": "Introduces hit/miss ratios, locality.", "scheduledAt": "2026-01-26T00:00:00Z", "durationMinutes": null, "topics": ["Cache memory"], "concepts": ["Hit/miss ratio", "Temporal locality", "Spatial locality"], "objectives": ["Explain hit/miss ratios"], "readings": [{"source":"Patterson","chapters":"5.1-5.3","pages":null,"priority":"required"}], "learningOutcomes": ["Define cache hit and cache miss.", "Calculate hit rate from access trace."], "prerequisiteConcepts": ["Memory addressing"] },
        { "lessonNumber": 2, "globalLessonNumber": 6, "kind": "LECTURE", "title": "Cache associativity", "summary": null, "scheduledAt": "2026-01-28T00:00:00Z", "durationMinutes": null, "topics": ["Cache memory"], "concepts": ["Associativity", "Direct-mapped cache", "Set-associative cache"], "objectives": [], "readings": [{"source":"Patterson","chapters":"5.4","pages":null,"priority":"required"}], "learningOutcomes": ["Compare direct-mapped, set-associative, and fully associative caches."], "prerequisiteConcepts": ["Hit/miss ratio"] },
        { "lessonNumber": 3, "globalLessonNumber": 7, "kind": "LAB", "title": "Cache simulator", "summary": "Hands-on simulator.", "scheduledAt": "2026-01-30T00:00:00Z", "durationMinutes": null, "topics": ["Cache memory"], "concepts": [], "objectives": ["Measure hit rates experimentally"], "readings": [], "learningOutcomes": [], "prerequisiteConcepts": ["Associativity"] }
      ]
    }
  ],
  "keyDates": [
    { "type": "ASSIGNMENT_DUE", "title": "Quiz 3", "description": null, "date": "2026-01-30", "endDate": null, "gradeWeight": 0.05, "weightDisplay": "5%", "specText": null, "rubricCriteria": null, "skills": ["Cache basics", "Hit/miss calculation"], "coverage": [1,2,3], "partnerMode": "individual", "estimatedHours": 1 },
    { "type": "MIDTERM", "title": "Midterm 1", "description": null, "date": "2026-02-20", "endDate": null, "gradeWeight": 0.20, "weightDisplay": "20%", "specText": null, "rubricCriteria": null, "skills": [], "coverage": [1,2,3,4,5,6], "partnerMode": "individual", "estimatedHours": null }
  ],
  "confidence": 0.85,
  "warnings": []
}

Notice: every week has real dates. Every lesson has readings + at least one of (topics, concepts, objectives). Every graded deliverable has coverage. That's the density bar.

═══════════════════════════════════════════════════════
NOW parse the syllabus provided by the user. Return the JSON object. Nothing else.
═══════════════════════════════════════════════════════`;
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
      `Term window: ${hints.termStartDate ?? "?"} → ${hints.termEndDate ?? "?"}\n` +
        (hints.termStartDate
          ? `Use ${hints.termStartDate} as the anchor. If the syllabus does NOT state per-week dates, compute each week's startDate as termStartDate + (weekNumber - 1) × 7 days, endDate = startDate + 6 days. Emit a warning noting the inference.`
          : `Term start date unknown. If the syllabus has NO per-week dates AND no term start, infer from any academic calendar cues and emit a warning.`)
    );
  }
  if (hints?.expectedWeeks) {
    parts.push(`Expected number of weeks: approximately ${hints.expectedWeeks}. If your parse produces significantly fewer, check that you haven't missed weeks.`);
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

  parts.push("═══ SYLLABUS SOURCE ═══");
  parts.push("(verbatim text, do not paraphrase beyond trimming whitespace)");
  parts.push("");
  parts.push(rawText);
  parts.push("═══ END SYLLABUS SOURCE ═══");

  parts.push(
    "Return the JSON object now. Every week MUST have startDate + endDate. Every lesson MUST have at least one of (topics, concepts, objectives, readings, learningOutcomes) unless it's a HOLIDAY/BREAK/REVIEW session. Every EXAM/MIDTERM/FINAL/PROJECT_DUE/ASSIGNMENT_DUE key date MUST have a coverage array. Start your response with '{'."
  );

  return parts.join("\n\n");
}

// ───────────────────────────────────────────────────────────────────────────
//  Enrichment prompts — used by the Phase A.4 second-pass when the initial
//  parse's coverage_ratio is below the 0.6 threshold. Each focuses the LLM
//  on one specific deficiency area so the call stays small + cheap.
// ───────────────────────────────────────────────────────────────────────────

export function buildSparseWeeksEnrichmentPrompt(args: {
  rawText: string;
  hints?: SyllabusPromptHints;
  sparseWeekNumbers: number[];
}): string {
  const { rawText, hints, sparseWeekNumbers } = args;
  return `The previous parse left these weeks sparse (missing dates, lessons, or topics): ${sparseWeekNumbers.join(", ")}.

${hints?.termStartDate ? `Term start: ${hints.termStartDate}. For each sparse week N, compute startDate = termStart + (N-1)*7 days, endDate = startDate + 6 days if the syllabus doesn't state per-week dates.\n\n` : ""}Return ONLY a JSON object with a "weeks" array containing entries for the sparse weeks listed above. Each week must have:
- weekNumber (REQUIRED)
- startDate + endDate in YYYY-MM-DD (REQUIRED, inferred if absent)
- title, theme (can be null if truly not in source)
- isBreak boolean
- textbookChapters array (empty if not listed)
- estimatedStudentHours (int or null)
- lessons: each with lessonNumber, kind, title, AND at least one of (topics, concepts, objectives, readings, learningOutcomes) — extract from the source as densely as possible.

Do NOT re-emit weeks that weren't in the sparse list. Do NOT include keyDates or gradeBreakdown — only the weeks array.

{ "weeks": [...] }

SYLLABUS SOURCE:
${rawText}`;
}

export function buildSparseDeliverablesEnrichmentPrompt(args: {
  rawText: string;
  sparseKeyDateTitles: string[];
}): string {
  const { rawText, sparseKeyDateTitles } = args;
  return `The previous parse left these graded deliverables sparse (missing specText, rubricCriteria, coverage, or skills): ${sparseKeyDateTitles.map((t) => `"${t}"`).join(", ")}.

For each listed deliverable, extract from the syllabus source as much as possible:
- specText: the full prose describing what the student must produce (copy verbatim where possible)
- rubricCriteria: array of { criterion, weight?, description?, maxPoints? } if the syllabus lists rubric items
- coverage: array of week numbers this deliverable tests ("Midterm 1 covers Weeks 1-5" → [1,2,3,4,5])
- skills: short noun phrases the deliverable tests

Return ONLY a JSON object with a "keyDates" array. Each entry must include the deliverable's title so we can match it back.

{ "keyDates": [ { "title": "...", "specText": "...", "rubricCriteria": [...], "coverage": [...], "skills": [...] }, ... ] }

SYLLABUS SOURCE:
${rawText}`;
}
