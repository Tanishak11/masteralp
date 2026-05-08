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
  const staffPasswordHash = await hash("staff123", 12);

  // Demo accounts are pre-verified so the email-verification gate never
  // strands them when REQUIRE_EMAIL_VERIFICATION is on (e.g. against a
  // prod-like deploy). The auth gate reads `preferences.emailVerifiedAt`.
  const seededAt = new Date().toISOString();
  const demoPreferences = { emailVerifiedAt: seededAt };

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
      preferences: demoPreferences,
    },
  });

  await db.user.upsert({
    where: { email: "staff@demo.edu" },
    update: {},
    create: {
      email: "staff@demo.edu",
      name: "MasterAlp Staff",
      passwordHash: staffPasswordHash,
      role: "MASTERALP_STAFF",
      universityId: university.id,
      onboardedAt: new Date(),
      preferences: demoPreferences,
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
      preferences: demoPreferences,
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
        preferences: demoPreferences,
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
  console.log("Staff:     staff@demo.edu / staff123  (MASTERALP_STAFF — /ops/* access)");
  console.log("Professor: prof@demo.edu / prof123");
  console.log("Students:  student1@demo.edu through student5@demo.edu / student123");
  console.log(`Course:    ${course.code} - ${course.title}`);
  console.log(`Assessment: ${assessment.title} (${questionData.length} questions)`);

  // Flag-gated: load the CS 47 syllabus fixture. See prisma/seeds/README.md
  // for the contract and the placeholder warning.
  if (process.env.SEED_CS47_SYLLABUS === "true") {
    await seedCs47Syllabus(db);
  }

  await db.$disconnect();
}

async function seedCs47Syllabus(db: PrismaClient) {
  const professorEmail = process.env.SEED_CS47_PROFESSOR_EMAIL ?? "prof@demo.edu";
  const courseCode = "CS 47";

  const professor = await db.user.findUnique({
    where: { email: professorEmail },
    select: { id: true },
  });
  if (!professor) {
    console.warn(
      `[cs47-syllabus] Professor with email "${professorEmail}" not found — create the account or set SEED_CS47_PROFESSOR_EMAIL. Skipping.`
    );
    return;
  }

  const course = await db.course.findFirst({
    where: { code: courseCode, professorId: professor.id },
    select: { id: true },
  });
  if (!course) {
    console.warn(
      `[cs47-syllabus] No course with code="${courseCode}" owned by ${professorEmail}. Create the course, then re-run with SEED_CS47_SYLLABUS=true.`
    );
    return;
  }

  const existing = await db.syllabus.findUnique({ where: { courseId: course.id }, select: { id: true } });
  if (existing) {
    console.log("[cs47-syllabus] Syllabus already exists; skipping (delete via API to reseed).");
    return;
  }

  const { readFileSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  const { dirname, resolve } = await import("node:path");
  const here = dirname(fileURLToPath(import.meta.url));
  const fixturePath = resolve(here, "./seeds/cs47-syllabus.json");
  const raw = readFileSync(fixturePath, "utf8");
  const fixture = JSON.parse(raw) as {
    title?: string;
    termStartDate: string;
    termEndDate: string;
    weeks: Array<{
      weekNumber: number;
      startDate: string | null;
      endDate: string | null;
      title?: string | null;
      theme?: string | null;
      isBreak: boolean;
      lessons: Array<{
        lessonNumber: number;
        globalLessonNumber: number | null;
        kind: string;
        title: string;
        summary?: string | null;
        scheduledAt: string | null;
        durationMinutes: number | null;
        topics: string[];
        concepts: string[];
        objectives: string[];
      }>;
    }>;
    keyDates: Array<{
      type: string;
      title: string;
      description: string | null;
      date: string;
      endDate: string | null;
    }>;
  };

  // Fire-and-forget, synchronous over the weeks list — the fixture is tiny.
  const syllabus = await db.syllabus.create({
    data: {
      courseId: course.id,
      title: fixture.title ?? `${courseCode} Syllabus`,
      termStartDate: new Date(fixture.termStartDate),
      termEndDate: new Date(fixture.termEndDate),
      sourceType: "MANUAL",
      sourceRawText: raw,
      parseStatus: "READY",
      parseVersion: 1,
      isPublished: false,
    },
  });

  for (const w of fixture.weeks) {
    const week = await db.syllabusWeek.create({
      data: {
        syllabusId: syllabus.id,
        weekNumber: w.weekNumber,
        startDate: new Date(w.startDate ?? syllabus.termStartDate),
        endDate: new Date(w.endDate ?? syllabus.termEndDate),
        title: w.title ?? null,
        theme: w.theme ?? null,
        isBreak: w.isBreak,
        sortOrder: w.weekNumber,
      },
    });
    for (const l of w.lessons) {
      await db.syllabusLesson.create({
        data: {
          syllabusId: syllabus.id,
          weekId: week.id,
          lessonNumber: l.lessonNumber,
          globalLessonNumber: l.globalLessonNumber,
          // Lesson kind is a string in the fixture; cast to enum — invalid
          // values fall back to LECTURE.
          kind: ["LECTURE","DISCUSSION","LAB","RECITATION","EXAM","HOLIDAY","REVIEW","OTHER"].includes(l.kind)
            ? (l.kind as "LECTURE")
            : "LECTURE",
          title: l.title,
          summary: l.summary ?? null,
          scheduledAt: l.scheduledAt ? new Date(l.scheduledAt) : null,
          durationMinutes: l.durationMinutes,
          sortOrder: l.lessonNumber,
        },
      });
    }
  }

  for (const kd of fixture.keyDates) {
    await db.syllabusKeyDate.create({
      data: {
        syllabusId: syllabus.id,
        type: ["EXAM","MIDTERM","FINAL","ASSIGNMENT_DUE","PROJECT_DUE","HOLIDAY","BREAK","DROP_DEADLINE","OTHER"].includes(kd.type)
          ? (kd.type as "EXAM")
          : "OTHER",
        title: kd.title,
        description: kd.description,
        date: new Date(kd.date),
        endDate: kd.endDate ? new Date(kd.endDate) : null,
      },
    });
  }

  console.log(
    `[cs47-syllabus] Seeded ${fixture.weeks.length} weeks / ${fixture.keyDates.length} key dates on course ${courseCode}.`
  );
}

main().catch((e) => {
  console.error("Seed failed:", e);
  process.exit(1);
});
