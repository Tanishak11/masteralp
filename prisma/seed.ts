import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hash } from "bcryptjs";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required");
  }

  const adapter = new PrismaPg(connectionString);
  const db = new PrismaClient({ adapter });

  console.log("Seeding database...");

  const university = await db.university.upsert({
    where: { slug: "demo-university" },
    update: {},
    create: {
      name: "Demo University",
      slug: "demo-university",
      domain: "demo.edu",
    },
  });

  const adminPasswordHash = await hash("admin123", 12);
  const profPasswordHash = await hash("prof123", 12);
  const studentPasswordHash = await hash("student123", 12);

  await db.user.upsert({
    where: { email: "admin@demo.edu" },
    update: {},
    create: {
      email: "admin@demo.edu",
      name: "Admin User",
      passwordHash: adminPasswordHash,
      role: "UNIVERSITY_ADMIN",
      universityId: university.id,
      onboardedAt: new Date(),
    },
  });

  const professor = await db.user.upsert({
    where: { email: "prof@demo.edu" },
    update: {},
    create: {
      email: "prof@demo.edu",
      name: "Dr. Sarah Chen",
      passwordHash: profPasswordHash,
      role: "PROFESSOR",
      universityId: university.id,
      onboardedAt: new Date(),
    },
  });

  const studentNames = [
    "Alex Rivera",
    "Jordan Taylor",
    "Morgan Lee",
    "Casey Brown",
    "Riley Martinez",
  ];

  const students = [];
  for (let i = 0; i < studentNames.length; i++) {
    const student = await db.user.upsert({
      where: { email: `student${i + 1}@demo.edu` },
      update: {},
      create: {
        email: `student${i + 1}@demo.edu`,
        name: studentNames[i],
        passwordHash: studentPasswordHash,
        role: "STUDENT",
        universityId: university.id,
        onboardedAt: new Date(),
      },
    });
    students.push(student);
  }

  const course = await db.course.upsert({
    where: { id: "seed-course-1" },
    update: {},
    create: {
      id: "seed-course-1",
      title: "Introduction to Accounting",
      code: "ACCT 101",
      term: "Spring 2026",
      description: "Fundamentals of financial and managerial accounting, including the accounting cycle, financial statements, and cost analysis.",
      professorId: professor.id,
      universityId: university.id,
    },
  });

  const topicNames = [
    "Financial Statements",
    "Journal Entries",
    "Cost Accounting",
    "Budgeting",
  ];
  const topics = [];
  for (const name of topicNames) {
    const topic = await db.topic.upsert({
      where: { courseId_name: { courseId: course.id, name } },
      update: {},
      create: { courseId: course.id, name },
    });
    topics.push(topic);
  }

  const conceptNames = [
    "Balance Sheet",
    "Income Statement",
    "Debits and Credits",
    "Adjusting Entries",
    "Variable Costs",
    "Fixed Costs",
    "Break-Even Analysis",
    "Cash Flow",
  ];
  const concepts = [];
  for (const name of conceptNames) {
    const concept = await db.concept.upsert({
      where: { courseId_name: { courseId: course.id, name } },
      update: {},
      create: { courseId: course.id, name },
    });
    concepts.push(concept);
  }

  for (const student of students) {
    await db.enrollment.upsert({
      where: {
        courseId_studentId: { courseId: course.id, studentId: student.id },
      },
      update: {},
      create: { courseId: course.id, studentId: student.id },
    });
  }

  const assessment = await db.assessment.upsert({
    where: { id: "seed-assessment-1" },
    update: {},
    create: {
      id: "seed-assessment-1",
      courseId: course.id,
      title: "Midterm Exam",
      type: "EXAM",
      status: "PUBLISHED",
      publishedAt: new Date(),
      timeLimit: 60,
      totalPoints: 20,
    },
  });

  const questionData = [
    {
      prompt: "Which financial statement shows a company's financial position at a specific point in time?",
      type: "MULTIPLE_CHOICE" as const,
      options: ["Income Statement", "Balance Sheet", "Cash Flow Statement", "Statement of Equity"],
      answerKey: { correctIndex: 1 },
      difficulty: "EASY" as const,
      points: 2,
    },
    {
      prompt: "An increase in an asset account is recorded as a:",
      type: "MULTIPLE_CHOICE" as const,
      options: ["Credit", "Debit", "Journal", "Ledger"],
      answerKey: { correctIndex: 1 },
      difficulty: "MEDIUM" as const,
      points: 2,
    },
    {
      prompt: "What is break-even analysis used for?",
      type: "MULTIPLE_CHOICE" as const,
      options: [
        "Determining the point where revenue equals costs",
        "Calculating tax liability",
        "Preparing the balance sheet",
        "Auditing financial records",
      ],
      answerKey: { correctIndex: 0 },
      difficulty: "MEDIUM" as const,
      points: 2,
    },
    {
      prompt: "True or False: Revenue is recognized when cash is received.",
      type: "TRUE_FALSE" as const,
      options: ["True", "False"],
      answerKey: { correctIndex: 1 },
      difficulty: "EASY" as const,
      points: 2,
    },
    {
      prompt: "Explain the difference between variable costs and fixed costs, and provide one example of each.",
      type: "SHORT_ANSWER" as const,
      difficulty: "HARD" as const,
      points: 4,
    },
  ];

  for (let i = 0; i < questionData.length; i++) {
    const q = questionData[i];
    const existing = await db.question.findFirst({
      where: { assessmentId: assessment.id, prompt: q.prompt },
    });
    if (!existing) {
      await db.question.create({
        data: {
          assessmentId: assessment.id,
          type: q.type,
          prompt: q.prompt,
          points: q.points,
          difficulty: q.difficulty,
          options: q.options as string[] | undefined,
          answerKey: q.answerKey as object | undefined,
          sortOrder: i,
          concepts: {
            create: [{ conceptId: concepts[Math.min(i, concepts.length - 1)].id }],
          },
        },
      });
    }
  }

  console.log("\nSeed complete!");
  console.log("---");
  console.log("Admin:     admin@demo.edu / admin123");
  console.log("Professor: prof@demo.edu / prof123");
  console.log("Students:  student1@demo.edu through student5@demo.edu / student123");
  console.log(`Course:    ${course.code} - ${course.title}`);
  console.log(`Assessment: ${assessment.title} (${questionData.length} questions)`);

  await db.$disconnect();
}

main().catch((e) => {
  console.error("Seed failed:", e);
  process.exit(1);
});
