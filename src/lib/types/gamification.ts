export interface ScoringConfig {
  correct: Record<number, number>;
  wrong: Record<number, number>;
  difficultyMultiplier: Record<string, number>;
}

export const DEFAULT_SCORING: ScoringConfig = {
  correct: { 1: 12, 2: 14, 3: 16, 4: 18, 5: 20 },
  wrong: { 1: -3, 2: -5, 3: -7, 4: -10, 5: -14 },
  difficultyMultiplier: { EASY: 1.0, MEDIUM: 1.2, HARD: 1.5 },
};

export interface ReadinessWeights {
  practiceAccuracy: number;
  calibration: number;
  weakTopicImprovement: number;
  studyPlanCompletion: number;
  recency: number;
}

export const DEFAULT_READINESS_WEIGHTS: ReadinessWeights = {
  practiceAccuracy: 0.35,
  calibration: 0.20,
  weakTopicImprovement: 0.20,
  studyPlanCompletion: 0.15,
  recency: 0.10,
};

export interface XpRewards {
  completeExplanation: number;
  finishTopicPractice: number;
  improveWeakTopic: number;
  finishRetakePrepRound: number;
  goodCalibrationStreak: number;
  becomeTopicReady: number;
  completeMicroLesson: number;
  passBossRound: number;
  dailyStudyComplete: number;
}

export const DEFAULT_XP_REWARDS: XpRewards = {
  completeExplanation: 15,
  finishTopicPractice: 30,
  improveWeakTopic: 40,
  finishRetakePrepRound: 35,
  goodCalibrationStreak: 25,
  becomeTopicReady: 50,
  completeMicroLesson: 10,
  passBossRound: 75,
  dailyStudyComplete: 20,
};

export interface BadgeDefinition {
  slug: string;
  name: string;
  description: string;
  category: string;
  iconName: string;
  threshold: Record<string, number>;
}

export const BADGE_DEFINITIONS: BadgeDefinition[] = [
  {
    slug: "calibrated-thinker",
    name: "Calibrated Thinker",
    description: "Accurate confidence across 10+ questions",
    category: "CALIBRATION",
    iconName: "Brain",
    threshold: { wellCalibratedCount: 10 },
  },
  {
    slug: "bounce-back",
    name: "Bounce Back",
    description: "Major improvement in a weak topic",
    category: "RECOVERY",
    iconName: "TrendingUp",
    threshold: { improvementPercent: 30 },
  },
  {
    slug: "locked-in",
    name: "Locked In",
    description: "7-day study streak",
    category: "CONSISTENCY",
    iconName: "Flame",
    threshold: { streakDays: 7 },
  },
  {
    slug: "no-guesswork",
    name: "No Guesswork",
    description: "Low overconfidence rate across 15+ questions",
    category: "CALIBRATION",
    iconName: "Target",
    threshold: { minResponses: 15, maxOverconfidentRate: 0.15 },
  },
  {
    slug: "recovery-mode",
    name: "Recovery Mode",
    description: "Completed a full retake-prep cycle",
    category: "RETAKE",
    iconName: "RotateCcw",
    threshold: { retakePrepCycles: 1 },
  },
  {
    slug: "retake-ready",
    name: "Retake Ready",
    description: "Overall readiness above 85%",
    category: "RETAKE",
    iconName: "Rocket",
    threshold: { readinessScore: 85 },
  },
  {
    slug: "professor-material-master",
    name: "Professor Material Mastered",
    description: "Strong performance on professor-uploaded material topics",
    category: "MATERIAL",
    iconName: "GraduationCap",
    threshold: { profMaterialTopicsMastered: 3 },
  },
  {
    slug: "boss-slayer",
    name: "Boss Slayer",
    description: "Passed a Boss Round challenge",
    category: "MASTERY",
    iconName: "Shield",
    threshold: { bossRoundsPassed: 1 },
  },
  {
    slug: "ten-streak",
    name: "Unstoppable",
    description: "14-day study streak",
    category: "CONSISTENCY",
    iconName: "Zap",
    threshold: { streakDays: 14 },
  },
  {
    slug: "first-mastery",
    name: "First Mastery",
    description: "Mastered your first topic",
    category: "MASTERY",
    iconName: "Star",
    threshold: { topicsMastered: 1 },
  },
];

export interface QuestDefinition {
  type: string;
  title: string;
  description: string;
  target: number;
  xpReward: number;
  daily: boolean;
}

export const DAILY_QUEST_TEMPLATES: QuestDefinition[] = [
  {
    type: "DAILY_PRACTICE",
    title: "Complete 5 practice questions",
    description: "Answer 5 practice questions with confidence ratings",
    target: 5,
    xpReward: 20,
    daily: true,
  },
  {
    type: "DAILY_WEAK_TOPIC",
    title: "Fix your weakest topic",
    description: "Practice a topic where your mastery is below 50%",
    target: 1,
    xpReward: 30,
    daily: true,
  },
  {
    type: "DAILY_MICRO_LESSON",
    title: "Complete a quick learn",
    description: "Read one micro-lesson and complete the concept check",
    target: 1,
    xpReward: 15,
    daily: true,
  },
  {
    type: "DAILY_CALIBRATION",
    title: "Improve confidence accuracy",
    description: "Get 3 confidence-calibrated answers in a row",
    target: 3,
    xpReward: 25,
    daily: true,
  },
  {
    type: "DAILY_STUDY_BLOCK",
    title: "Finish today's study block",
    description: "Complete all assigned missions for today",
    target: 1,
    xpReward: 25,
    daily: true,
  },
];

export const MILESTONE_QUEST_TEMPLATES: QuestDefinition[] = [
  {
    type: "RETAKE_PREP_5",
    title: "Complete 5 retake-prep questions",
    description: "Practice retake questions with confidence tracking",
    target: 5,
    xpReward: 35,
    daily: false,
  },
  {
    type: "TOPIC_UPGRADE",
    title: "Move a topic from Learning to Strong",
    description: "Improve mastery in any topic to Strong status",
    target: 1,
    xpReward: 40,
    daily: false,
  },
  {
    type: "REVIEW_MATERIAL",
    title: "Review one professor material summary",
    description: "Read a micro-lesson based on professor materials",
    target: 1,
    xpReward: 15,
    daily: false,
  },
];

export interface MicroLessonContent {
  title: string;
  hook: string;
  whyItMatters: string;
  teachingBeats: string[];
  analogy: string | null;
  commonMistake: string | null;
  recap: string;
  conceptCheck: {
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  } | null;
  /** Snippet-backed citations shown to students. Stored as JSON in
   *  `micro_lessons.sourceReferences`; legacy rows contain plain title
   *  strings (no snippet), so the rendering layer accepts both shapes. */
  sourceReferences: Array<string | { topic: string; snippet: string }>;
  lessonType: string;
  difficulty: string;
}
