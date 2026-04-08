export interface CourseTemplate {
  id: string;
  name: string;
  description: string;
  subject: string;
  topics: { name: string; sortOrder: number }[];
  concepts: { name: string; sortOrder: number }[];
  chapters: { name: string; number: number; sortOrder: number }[];
}

export const COURSE_TEMPLATES: CourseTemplate[] = [
  {
    id: "intro-cs",
    name: "Introduction to Computer Science",
    description:
      "Foundational CS course covering algorithms, data structures, and programming fundamentals.",
    subject: "Computer Science",
    topics: [
      { name: "Variables and Data Types", sortOrder: 0 },
      { name: "Control Flow", sortOrder: 1 },
      { name: "Functions and Scope", sortOrder: 2 },
      { name: "Data Structures", sortOrder: 3 },
      { name: "Algorithms", sortOrder: 4 },
      { name: "Object-Oriented Programming", sortOrder: 5 },
      { name: "Recursion", sortOrder: 6 },
    ],
    concepts: [
      { name: "Primitive types", sortOrder: 0 },
      { name: "Conditionals", sortOrder: 1 },
      { name: "Loops", sortOrder: 2 },
      { name: "Arrays", sortOrder: 3 },
      { name: "Linked lists", sortOrder: 4 },
      { name: "Stacks and queues", sortOrder: 5 },
      { name: "Sorting algorithms", sortOrder: 6 },
      { name: "Big O notation", sortOrder: 7 },
      { name: "Classes and objects", sortOrder: 8 },
      { name: "Inheritance", sortOrder: 9 },
      { name: "Recursive functions", sortOrder: 10 },
    ],
    chapters: [
      { name: "Getting Started", number: 1, sortOrder: 0 },
      { name: "Variables and Types", number: 2, sortOrder: 1 },
      { name: "Making Decisions", number: 3, sortOrder: 2 },
      { name: "Repetition", number: 4, sortOrder: 3 },
      { name: "Functions", number: 5, sortOrder: 4 },
      { name: "Collections", number: 6, sortOrder: 5 },
      { name: "OOP Fundamentals", number: 7, sortOrder: 6 },
      { name: "Algorithms", number: 8, sortOrder: 7 },
    ],
  },
  {
    id: "calc-1",
    name: "Calculus I",
    description:
      "Single-variable calculus covering limits, derivatives, and integrals.",
    subject: "Mathematics",
    topics: [
      { name: "Limits and Continuity", sortOrder: 0 },
      { name: "Derivatives", sortOrder: 1 },
      { name: "Applications of Derivatives", sortOrder: 2 },
      { name: "Integration", sortOrder: 3 },
      { name: "Applications of Integration", sortOrder: 4 },
    ],
    concepts: [
      { name: "Limit definition", sortOrder: 0 },
      { name: "Squeeze theorem", sortOrder: 1 },
      { name: "Continuity", sortOrder: 2 },
      { name: "Power rule", sortOrder: 3 },
      { name: "Chain rule", sortOrder: 4 },
      { name: "Product/quotient rule", sortOrder: 5 },
      { name: "Related rates", sortOrder: 6 },
      { name: "Optimization", sortOrder: 7 },
      { name: "Riemann sums", sortOrder: 8 },
      { name: "Fundamental theorem", sortOrder: 9 },
      { name: "U-substitution", sortOrder: 10 },
    ],
    chapters: [
      { name: "Precalculus Review", number: 1, sortOrder: 0 },
      { name: "Limits", number: 2, sortOrder: 1 },
      { name: "The Derivative", number: 3, sortOrder: 2 },
      { name: "Differentiation Rules", number: 4, sortOrder: 3 },
      { name: "Applications", number: 5, sortOrder: 4 },
      { name: "The Integral", number: 6, sortOrder: 5 },
      { name: "Techniques of Integration", number: 7, sortOrder: 6 },
    ],
  },
  {
    id: "intro-psych",
    name: "Introduction to Psychology",
    description:
      "Survey of major psychological theories, research methods, and applications.",
    subject: "Psychology",
    topics: [
      { name: "Research Methods", sortOrder: 0 },
      { name: "Biological Bases of Behavior", sortOrder: 1 },
      { name: "Sensation and Perception", sortOrder: 2 },
      { name: "Learning and Memory", sortOrder: 3 },
      { name: "Development", sortOrder: 4 },
      { name: "Social Psychology", sortOrder: 5 },
      { name: "Psychological Disorders", sortOrder: 6 },
    ],
    concepts: [
      { name: "Scientific method", sortOrder: 0 },
      { name: "Experimental design", sortOrder: 1 },
      { name: "Neurons and neurotransmitters", sortOrder: 2 },
      { name: "Classical conditioning", sortOrder: 3 },
      { name: "Operant conditioning", sortOrder: 4 },
      { name: "Memory encoding", sortOrder: 5 },
      { name: "Cognitive development", sortOrder: 6 },
      { name: "Attachment theory", sortOrder: 7 },
      { name: "Conformity and obedience", sortOrder: 8 },
      { name: "DSM classification", sortOrder: 9 },
    ],
    chapters: [
      { name: "What is Psychology?", number: 1, sortOrder: 0 },
      { name: "Research Methods", number: 2, sortOrder: 1 },
      { name: "The Brain", number: 3, sortOrder: 2 },
      { name: "Sensation & Perception", number: 4, sortOrder: 3 },
      { name: "Learning", number: 5, sortOrder: 4 },
      { name: "Memory", number: 6, sortOrder: 5 },
      { name: "Development", number: 7, sortOrder: 6 },
      { name: "Social Psychology", number: 8, sortOrder: 7 },
      { name: "Abnormal Psychology", number: 9, sortOrder: 8 },
    ],
  },
];
