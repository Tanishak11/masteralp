import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { hash } from "bcryptjs";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required");
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const db = new PrismaClient({ adapter });

type DB = typeof db;

async function generateDiagnosticForSeed(prisma: DB, attemptId: string, studentId: string) {
  const attempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      responses: {
        include: {
          question: {
            include: {
              topics: { include: { topic: true } },
              concepts: { include: { concept: true } },
              objectives: { include: { learningObjective: true } },
            },
          },
        },
      },
    },
  });
  if (!attempt) return;

  const topicPerf = new Map<string, { name: string; correct: number; total: number }>();
  const conceptPerf = new Map<string, { name: string; correct: number; total: number }>();
  const signals: { type: string; prompt?: string }[] = [];

  for (const response of attempt.responses) {
    const isCorrect = response.isCorrect === true;
    for (const { topic } of response.question.topics) {
      const existing = topicPerf.get(topic.id) || { name: topic.name, correct: 0, total: 0 };
      existing.total++;
      if (isCorrect) existing.correct++;
      topicPerf.set(topic.id, existing);
    }
    for (const { concept } of response.question.concepts) {
      const existing = conceptPerf.get(concept.id) || { name: concept.name, correct: 0, total: 0 };
      existing.total++;
      if (isCorrect) existing.correct++;
      conceptPerf.set(concept.id, existing);
    }
    if ((response.confidence === "HIGH" || response.confidence === "VERY_HIGH") && !isCorrect) {
      signals.push({ type: "HIGH_CONFIDENCE_INCORRECT", prompt: response.question.prompt.slice(0, 100) });
    }
  }

  const toArr = (map: Map<string, { name: string; correct: number; total: number }>) =>
    Array.from(map.entries()).map(([id, d]) => ({
      id, name: d.name, correct: d.correct, total: d.total,
      percentage: d.total > 0 ? (d.correct / d.total) * 100 : 0,
    }));

  const topicList = toArr(topicPerf);
  const conceptList = toArr(conceptPerf);
  const weakTopics = topicList.filter((t) => t.percentage < 70).sort((a, b) => a.percentage - b.percentage);
  const weakConcepts = conceptList.filter((c) => c.percentage < 70).sort((a, b) => a.percentage - b.percentage);
  const strongAreas = [...topicList.filter((t) => t.percentage >= 80), ...conceptList.filter((c) => c.percentage >= 80)];

  const summaryParts: string[] = [];
  if (weakTopics.length > 0) summaryParts.push(`Struggled with ${weakTopics.map((t) => t.name).join(", ")}`);
  if (weakConcepts.length > 0) summaryParts.push(`Weak concepts: ${weakConcepts.map((c) => c.name).join(", ")}`);
  if (signals.length > 0) summaryParts.push("Some high-confidence answers were incorrect");

  await prisma.diagnosticProfile.create({
    data: {
      attemptId,
      studentId,
      weakTopics: weakTopics,
      weakConcepts: weakConcepts,
      weakObjectives: [],
      strongAreas: strongAreas,
      signals: signals,
      summary: summaryParts.join(". ") + ".",
      studyPriorityOrder: [...weakTopics, ...weakConcepts].sort((a, b) => a.percentage - b.percentage),
    },
  });
}

async function main() {
  console.log("Seeding database...");

  // Clean existing data
  await db.gradeRecoveryRecord.deleteMany();
  await db.retakeVersion.deleteMany();
  await db.remediationPlan.deleteMany();
  await db.diagnosticProfile.deleteMany();
  await db.attemptResponse.deleteMany();
  await db.assessmentAttempt.deleteMany();
  await db.questionBankEntry.deleteMany();
  await db.questionBank.deleteMany();
  await db.questionObjective.deleteMany();
  await db.questionChapter.deleteMany();
  await db.questionConcept.deleteMany();
  await db.questionTopic.deleteMany();
  await db.question.deleteMany();
  await db.assessmentPolicy.deleteMany();
  await db.assessment.deleteMany();
  await db.courseMaterial.deleteMany();
  await db.learningObjective.deleteMany();
  await db.chapter.deleteMany();
  await db.concept.deleteMany();
  await db.topic.deleteMany();
  await db.enrollment.deleteMany();
  await db.course.deleteMany();
  await db.user.deleteMany();
  await db.university.deleteMany();

  // University
  const university = await db.university.create({
    data: {
      name: "Pacific Business University",
      slug: "pacific-business",
      domain: "pacific.edu",
    },
  });

  // Users
  const passwordHash = await hash("password123", 12);

  const professor = await db.user.create({
    data: {
      name: "Dr. Sarah Chen",
      email: "professor@atlas.edu",
      passwordHash,
      role: "PROFESSOR",
      universityId: university.id,
    },
  });

  const students = await Promise.all(
    [
      { name: "Alex Johnson", email: "alex@atlas.edu" },
      { name: "Maria Garcia", email: "maria@atlas.edu" },
      { name: "James Wilson", email: "james@atlas.edu" },
      { name: "Emily Davis", email: "emily@atlas.edu" },
      { name: "Michael Brown", email: "michael@atlas.edu" },
      { name: "Sofia Martinez", email: "sofia@atlas.edu" },
      { name: "David Lee", email: "david@atlas.edu" },
      { name: "Rachel Kim", email: "rachel@atlas.edu" },
    ].map((s) =>
      db.user.create({
        data: { ...s, passwordHash, role: "STUDENT", universityId: university.id },
      })
    )
  );

  // Courses
  const acctCourse = await db.course.create({
    data: {
      title: "Managerial Accounting",
      code: "ACCT 202",
      term: "Spring 2026",
      description: "Introduction to managerial accounting concepts including cost behavior, CVP analysis, budgeting, and performance evaluation.",
      universityId: university.id,
      professorId: professor.id,
    },
  });

  const finCourse = await db.course.create({
    data: {
      title: "Corporate Finance",
      code: "FIN 301",
      term: "Spring 2026",
      description: "Principles of corporate finance including time value of money, capital budgeting, risk and return, and capital structure.",
      universityId: university.id,
      professorId: professor.id,
    },
  });

  // Enroll all students in both courses
  for (const student of students) {
    await db.enrollment.create({
      data: { courseId: acctCourse.id, studentId: student.id },
    });
    await db.enrollment.create({
      data: { courseId: finCourse.id, studentId: student.id },
    });
  }

  // --- ACCT 202 Taxonomy ---
  const acctTopics = await Promise.all(
    [
      "Cost Behavior",
      "Cost-Volume-Profit Analysis",
      "Budgeting",
      "Standard Costing",
      "Performance Evaluation",
    ].map((name, i) =>
      db.topic.create({ data: { courseId: acctCourse.id, name, sortOrder: i } })
    )
  );

  const acctConcepts = await Promise.all(
    [
      "Fixed vs Variable Costs",
      "Contribution Margin",
      "Break-Even Point",
      "Operating Leverage",
      "Flexible Budgets",
      "Variance Analysis",
      "ROI and Residual Income",
    ].map((name, i) =>
      db.concept.create({ data: { courseId: acctCourse.id, name, sortOrder: i } })
    )
  );

  const acctChapters = await Promise.all(
    [
      { name: "Cost Concepts and Classification", number: 1 },
      { name: "CVP Relationships", number: 2 },
      { name: "Profit Planning", number: 3 },
      { name: "Standard Costs and Variances", number: 4 },
      { name: "Segment Reporting and Decentralization", number: 5 },
    ].map((ch, i) =>
      db.chapter.create({
        data: { courseId: acctCourse.id, ...ch, sortOrder: i },
      })
    )
  );

  const acctObjectives = await Promise.all(
    [
      { code: "LO1.1", description: "Classify costs by behavior pattern" },
      { code: "LO1.2", description: "Calculate contribution margin and contribution margin ratio" },
      { code: "LO2.1", description: "Compute break-even point in units and dollars" },
      { code: "LO2.2", description: "Apply CVP analysis to target profit scenarios" },
      { code: "LO3.1", description: "Prepare a flexible budget" },
      { code: "LO4.1", description: "Compute and interpret price and quantity variances" },
      { code: "LO5.1", description: "Calculate ROI and residual income for segments" },
    ].map((obj, i) =>
      db.learningObjective.create({
        data: { courseId: acctCourse.id, ...obj, sortOrder: i },
      })
    )
  );

  // --- ACCT 202: Midterm Quiz ---
  const midtermQuiz = await db.assessment.create({
    data: {
      courseId: acctCourse.id,
      title: "Midterm Quiz — Cost Behavior & CVP",
      type: "QUIZ",
      instructions: "Answer all questions. You have 45 minutes. Select the best answer for each multiple choice question.",
      timeLimit: 45,
      status: "PUBLISHED",
      publishedAt: new Date("2026-02-15"),
      totalPoints: 50,
      policy: {
        create: {
          retakesEnabled: true,
          retakeLimit: 1,
          retakeWindowDays: 7,
          remediationRequired: true,
          pointsRecoveryEnabled: true,
          recoveryModel: "WEIGHTED_AVERAGE",
          recoveryCap: 85,
          retakeEligibilityThreshold: 70,
          aiQuestionGenEnabled: true,
          professorApprovalRequired: true,
          questionSourceMode: "HYBRID",
          sameObjectiveRequired: true,
          sameDifficultyRequired: true,
        },
      },
    },
  });

  // Questions for midterm quiz
  const q1 = await db.question.create({
    data: {
      assessmentId: midtermQuiz.id,
      type: "MULTIPLE_CHOICE",
      prompt: "A cost that remains constant in total as activity changes within the relevant range is called a:",
      points: 5,
      difficulty: "EASY",
      options: ["Variable cost", "Fixed cost", "Mixed cost", "Step cost"],
      answerKey: { correctIndex: 1 },
      explanation: "Fixed costs remain constant in total regardless of changes in the activity level within the relevant range.",
      sortOrder: 0,
    },
  });
  await db.questionTopic.create({ data: { questionId: q1.id, topicId: acctTopics[0].id } });
  await db.questionConcept.create({ data: { questionId: q1.id, conceptId: acctConcepts[0].id } });
  await db.questionChapter.create({ data: { questionId: q1.id, chapterId: acctChapters[0].id } });
  await db.questionObjective.create({ data: { questionId: q1.id, learningObjectiveId: acctObjectives[0].id } });

  const q2 = await db.question.create({
    data: {
      assessmentId: midtermQuiz.id,
      type: "MULTIPLE_CHOICE",
      prompt: "If a company sells 10,000 units at $25 each, variable costs are $15 per unit, and fixed costs are $60,000, what is the contribution margin ratio?",
      points: 5,
      difficulty: "MEDIUM",
      options: ["40%", "60%", "25%", "75%"],
      answerKey: { correctIndex: 0 },
      explanation: "CM per unit = $25 - $15 = $10. CM ratio = $10 / $25 = 40%.",
      sortOrder: 1,
    },
  });
  await db.questionTopic.create({ data: { questionId: q2.id, topicId: acctTopics[1].id } });
  await db.questionConcept.create({ data: { questionId: q2.id, conceptId: acctConcepts[1].id } });
  await db.questionChapter.create({ data: { questionId: q2.id, chapterId: acctChapters[1].id } });
  await db.questionObjective.create({ data: { questionId: q2.id, learningObjectiveId: acctObjectives[1].id } });

  const q3 = await db.question.create({
    data: {
      assessmentId: midtermQuiz.id,
      type: "MULTIPLE_CHOICE",
      prompt: "A company has fixed costs of $120,000 and a contribution margin per unit of $30. How many units must be sold to break even?",
      points: 5,
      difficulty: "MEDIUM",
      options: ["3,000 units", "4,000 units", "5,000 units", "6,000 units"],
      answerKey: { correctIndex: 1 },
      explanation: "Break-even units = Fixed costs / CM per unit = $120,000 / $30 = 4,000 units.",
      sortOrder: 2,
    },
  });
  await db.questionTopic.create({ data: { questionId: q3.id, topicId: acctTopics[1].id } });
  await db.questionConcept.create({ data: { questionId: q3.id, conceptId: acctConcepts[2].id } });
  await db.questionChapter.create({ data: { questionId: q3.id, chapterId: acctChapters[1].id } });
  await db.questionObjective.create({ data: { questionId: q3.id, learningObjectiveId: acctObjectives[2].id } });

  const q4 = await db.question.create({
    data: {
      assessmentId: midtermQuiz.id,
      type: "TRUE_FALSE",
      prompt: "Operating leverage is higher when a company has a greater proportion of variable costs relative to fixed costs.",
      points: 5,
      difficulty: "MEDIUM",
      options: ["True", "False"],
      answerKey: { correct: false },
      explanation: "Operating leverage is higher when fixed costs represent a larger proportion of total costs. Higher fixed costs mean greater operating leverage.",
      sortOrder: 3,
    },
  });
  await db.questionTopic.create({ data: { questionId: q4.id, topicId: acctTopics[1].id } });
  await db.questionConcept.create({ data: { questionId: q4.id, conceptId: acctConcepts[3].id } });
  await db.questionChapter.create({ data: { questionId: q4.id, chapterId: acctChapters[1].id } });
  await db.questionObjective.create({ data: { questionId: q4.id, learningObjectiveId: acctObjectives[2].id } });

  const q5 = await db.question.create({
    data: {
      assessmentId: midtermQuiz.id,
      type: "MULTIPLE_CHOICE",
      prompt: "Which of the following would NOT cause the break-even point to increase?",
      points: 5,
      difficulty: "HARD",
      options: [
        "An increase in fixed costs",
        "A decrease in selling price per unit",
        "An increase in variable cost per unit",
        "An increase in selling price per unit",
      ],
      answerKey: { correctIndex: 3 },
      explanation: "An increase in selling price increases CM per unit, which lowers the break-even point.",
      sortOrder: 4,
    },
  });
  await db.questionTopic.create({ data: { questionId: q5.id, topicId: acctTopics[1].id } });
  await db.questionConcept.create({ data: { questionId: q5.id, conceptId: acctConcepts[2].id } });
  await db.questionChapter.create({ data: { questionId: q5.id, chapterId: acctChapters[1].id } });
  await db.questionObjective.create({ data: { questionId: q5.id, learningObjectiveId: acctObjectives[2].id } });

  const q6 = await db.question.create({
    data: {
      assessmentId: midtermQuiz.id,
      type: "MULTIPLE_CHOICE",
      prompt: "A flexible budget adjusts for changes in:",
      points: 5,
      difficulty: "EASY",
      options: ["Fixed costs only", "Activity level", "Selling price", "Market conditions"],
      answerKey: { correctIndex: 1 },
      explanation: "A flexible budget is prepared for the actual level of activity achieved, adjusting variable cost budgets accordingly.",
      sortOrder: 5,
    },
  });
  await db.questionTopic.create({ data: { questionId: q6.id, topicId: acctTopics[2].id } });
  await db.questionConcept.create({ data: { questionId: q6.id, conceptId: acctConcepts[4].id } });
  await db.questionChapter.create({ data: { questionId: q6.id, chapterId: acctChapters[2].id } });
  await db.questionObjective.create({ data: { questionId: q6.id, learningObjectiveId: acctObjectives[4].id } });

  const q7 = await db.question.create({
    data: {
      assessmentId: midtermQuiz.id,
      type: "MULTIPLE_CHOICE",
      prompt: "If actual quantity purchased is 5,200 units at $4.10 per unit, and the standard is 5,000 units at $4.00, what is the materials price variance?",
      points: 5,
      difficulty: "HARD",
      options: ["$500 unfavorable", "$520 unfavorable", "$800 unfavorable", "$520 favorable"],
      answerKey: { correctIndex: 1 },
      explanation: "Price variance = (Actual price - Standard price) × Actual quantity = ($4.10 - $4.00) × 5,200 = $520 unfavorable.",
      sortOrder: 6,
    },
  });
  await db.questionTopic.create({ data: { questionId: q7.id, topicId: acctTopics[3].id } });
  await db.questionConcept.create({ data: { questionId: q7.id, conceptId: acctConcepts[5].id } });
  await db.questionChapter.create({ data: { questionId: q7.id, chapterId: acctChapters[3].id } });
  await db.questionObjective.create({ data: { questionId: q7.id, learningObjectiveId: acctObjectives[5].id } });

  const q8 = await db.question.create({
    data: {
      assessmentId: midtermQuiz.id,
      type: "SHORT_ANSWER",
      prompt: "Calculate the break-even point in sales dollars if fixed costs are $200,000 and the contribution margin ratio is 40%.",
      points: 5,
      difficulty: "MEDIUM",
      answerKey: { acceptedAnswers: ["$500,000", "500000", "$500000", "500,000"] },
      explanation: "Break-even in dollars = Fixed costs / CM ratio = $200,000 / 0.40 = $500,000.",
      sortOrder: 7,
    },
  });
  await db.questionTopic.create({ data: { questionId: q8.id, topicId: acctTopics[1].id } });
  await db.questionConcept.create({ data: { questionId: q8.id, conceptId: acctConcepts[2].id } });
  await db.questionObjective.create({ data: { questionId: q8.id, learningObjectiveId: acctObjectives[2].id } });

  const q9 = await db.question.create({
    data: {
      assessmentId: midtermQuiz.id,
      type: "LONG_ANSWER",
      prompt: "Explain how a company with high operating leverage differs from one with low operating leverage in terms of risk and potential return. Use a numerical example to support your answer.",
      points: 10,
      difficulty: "HARD",
      baselineAnswer: "A company with high operating leverage has a larger proportion of fixed costs. Small changes in revenue lead to disproportionately larger changes in profit. For example, a 10% increase in sales might lead to a 30% increase in profit for a high-leverage firm, but only a 12% increase for a low-leverage firm. The risk is that a decrease in sales will also have an amplified negative effect on profits.",
      rubric: "Full marks: Clear explanation of OL concept (3pts), correct numerical example (4pts), discussion of both upside and downside risk (3pts). Partial credit for incomplete but correct reasoning.",
      sortOrder: 8,
    },
  });
  await db.questionTopic.create({ data: { questionId: q9.id, topicId: acctTopics[1].id } });
  await db.questionConcept.create({ data: { questionId: q9.id, conceptId: acctConcepts[3].id } });
  await db.questionObjective.create({ data: { questionId: q9.id, learningObjectiveId: acctObjectives[2].id } });

  const q10 = await db.question.create({
    data: {
      assessmentId: midtermQuiz.id,
      type: "MULTIPLE_CHOICE",
      prompt: "A segment has controllable margin of $80,000 and average operating assets of $500,000. What is the segment's ROI?",
      points: 5,
      difficulty: "MEDIUM",
      options: ["12%", "16%", "20%", "25%"],
      answerKey: { correctIndex: 1 },
      explanation: "ROI = Controllable margin / Average operating assets = $80,000 / $500,000 = 16%.",
      sortOrder: 9,
    },
  });
  await db.questionTopic.create({ data: { questionId: q10.id, topicId: acctTopics[4].id } });
  await db.questionConcept.create({ data: { questionId: q10.id, conceptId: acctConcepts[6].id } });
  await db.questionChapter.create({ data: { questionId: q10.id, chapterId: acctChapters[4].id } });
  await db.questionObjective.create({ data: { questionId: q10.id, learningObjectiveId: acctObjectives[6].id } });

  const allQuestions = [q1, q2, q3, q4, q5, q6, q7, q8, q9, q10];

  // --- Create student attempts with mixed performance ---
  const studentPerformance: Record<number, number[]> = {
    // index in students array -> correct answer indices for questions
    0: [1, 0, 1, 0, 3, 1, 1, -1, -1, 1], // Alex: mostly correct (80%)
    1: [1, 0, 1, 1, 0, 1, 2, -1, -1, 0], // Maria: mixed (50%)
    2: [1, 2, 0, 0, 3, 0, 1, -1, -1, 1], // James: decent (60%)
    3: [0, 0, 1, 0, 3, 1, 1, -1, -1, 1], // Emily: good (70%)
    4: [1, 1, 1, 0, 2, 1, 0, -1, -1, 0], // Michael: struggling (40%)
    5: [1, 0, 1, 0, 3, 1, 1, -1, -1, 1], // Sofia: strong (80%)
    6: [1, 0, 0, 1, 0, 0, 2, -1, -1, 0], // David: weak (30%)
    7: [1, 0, 1, 0, 0, 1, 1, -1, -1, 0], // Rachel: average (60%)
  };

  const confidences: string[] = ["LOW", "MEDIUM", "HIGH", "VERY_HIGH"];

  for (let si = 0; si < students.length; si++) {
    const student = students[si];
    const answers = studentPerformance[si];

    const attempt = await db.assessmentAttempt.create({
      data: {
        assessmentId: midtermQuiz.id,
        studentId: student.id,
        attemptType: "ORIGINAL",
        status: "SUBMITTED",
        startedAt: new Date("2026-02-15T10:00:00"),
        submittedAt: new Date("2026-02-15T10:35:00"),
        duration: 2100,
        maxPossible: 50,
      },
    });

    let totalScore = 0;

    for (let qi = 0; qi < allQuestions.length; qi++) {
      const question = allQuestions[qi];
      const givenAnswer = answers[qi];

      let answer: unknown;
      let isCorrect = false;

      if (question.type === "MULTIPLE_CHOICE") {
        answer = { selectedIndex: givenAnswer };
        const key = question.answerKey as { correctIndex: number };
        isCorrect = givenAnswer === key.correctIndex;
      } else if (question.type === "TRUE_FALSE") {
        const boolVal = givenAnswer === 0;
        answer = { value: boolVal };
        const key = question.answerKey as { correct: boolean };
        isCorrect = boolVal === key.correct;
      } else if (question.type === "SHORT_ANSWER") {
        answer = { text: givenAnswer === -1 ? "$500,000" : "$400,000" };
        isCorrect = givenAnswer === -1 && si % 2 === 0;
      } else if (question.type === "LONG_ANSWER") {
        answer = {
          text: "Operating leverage refers to the proportion of fixed costs. Higher OL means greater sensitivity to sales changes.",
        };
        isCorrect = false;
      }

      const awardedPoints = isCorrect
        ? question.points
        : question.type === "LONG_ANSWER"
        ? question.points * (0.4 + (si % 3) * 0.15)
        : 0;

      totalScore += awardedPoints;

      await db.attemptResponse.create({
        data: {
          attemptId: attempt.id,
          questionId: question.id,
          answer: answer as object,
          confidence: confidences[Math.floor(Math.random() * 4)] as "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH",
          timeSpent: Math.floor(60 + Math.random() * 180),
          isCorrect,
          awardedPoints,
        },
      });
    }

    const percentage = (totalScore / 50) * 100;

    await db.assessmentAttempt.update({
      where: { id: attempt.id },
      data: {
        status: "GRADED",
        totalScore,
        percentage,
      },
    });

    await generateDiagnosticForSeed(db, attempt.id, student.id);

    // Generate remediation plan for students who scored below 70%
    if (percentage < 70) {
      const diagnostic = await db.diagnosticProfile.findUnique({
        where: { attemptId: attempt.id },
      });
      const weakTopicNames = diagnostic?.weakTopics
        ? (diagnostic.weakTopics as Array<{ name: string; percentage: number }>)
            .map((t) => t.name)
        : [];

      const explanations = weakTopicNames.map((name, idx) => ({
        area: name,
        explanation: `Focus on reviewing "${name}". Revisit the textbook chapter, work through the practice problems, and make sure you can explain the core concepts in your own words.`,
        priority: 100 - idx * 10,
      }));

      const practiceQs = weakTopicNames.slice(0, 2).map((name) => ({
        prompt: `Review and practice problems related to ${name}`,
        relatedArea: name,
        difficulty: "MEDIUM",
      }));

      const remediationStatus = si % 3 === 0 ? "COMPLETED" : si % 3 === 1 ? "IN_PROGRESS" : "NOT_STARTED";

      await db.remediationPlan.create({
        data: {
          attemptId: attempt.id,
          studentId: student.id,
          recommendedMaterials: JSON.parse(JSON.stringify([])),
          aiExplanations: JSON.parse(JSON.stringify(explanations)),
          practiceQuestions: JSON.parse(JSON.stringify(practiceQs)),
          status: remediationStatus,
          completedAt: remediationStatus === "COMPLETED" ? new Date("2026-02-18") : null,
        },
      });

      // Create retake versions for students who completed remediation
      if (remediationStatus === "COMPLETED") {
        await db.retakeVersion.create({
          data: {
            assessmentId: midtermQuiz.id,
            sourceAttemptId: attempt.id,
            approvalStatus: "PENDING_REVIEW",
            generatedQuestions: JSON.parse(JSON.stringify(
              allQuestions.map((q) => ({
                id: q.id,
                prompt: q.prompt,
                type: q.type,
                points: q.points,
                source: "ORIGINAL_BANK",
              }))
            )),
          },
        });
      }
    }
  }

  // Create course materials
  await db.courseMaterial.create({
    data: {
      courseId: acctCourse.id,
      title: "Cost Behavior Study Guide",
      type: "NOTES",
      description: "Comprehensive guide to fixed, variable, and mixed cost behavior analysis with practice problems.",
      source: "PROFESSOR",
      approvedForAi: true,
      tags: JSON.parse(JSON.stringify([acctTopics[0].id, acctConcepts[0].id])),
    },
  });

  await db.courseMaterial.create({
    data: {
      courseId: acctCourse.id,
      title: "CVP Analysis Practice Problems",
      type: "PRACTICE_SET",
      description: "50 practice problems covering break-even, contribution margin, target profit, and multi-product scenarios.",
      source: "PROFESSOR",
      approvedForAi: true,
      tags: JSON.parse(JSON.stringify([acctTopics[1].id, acctConcepts[1].id, acctConcepts[2].id])),
    },
  });

  await db.courseMaterial.create({
    data: {
      courseId: acctCourse.id,
      title: "Variance Analysis Chapter Notes",
      type: "NOTES",
      description: "Detailed notes on standard costing, materials/labor price and quantity variances, with step-by-step examples.",
      source: "PROFESSOR",
      approvedForAi: false,
      tags: JSON.parse(JSON.stringify([acctTopics[3].id, acctConcepts[5].id])),
    },
  });

  console.log("Seed completed!");
  console.log("");
  console.log("Demo accounts:");
  console.log("  Professor: professor@atlas.edu / password123");
  console.log("  Student:   alex@atlas.edu / password123");
  console.log("             maria@atlas.edu / password123");
  console.log("             (all students use password123)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
