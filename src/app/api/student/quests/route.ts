import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getDailyQuests } from "@/lib/services/gamification-scoring";
import { DAILY_QUEST_TEMPLATES } from "@/lib/types/gamification";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");

  if (!courseId) {
    return NextResponse.json(
      { error: "courseId is required" },
      { status: 400 }
    );
  }

  try {
    let quests = await getDailyQuests(userId, courseId);

    if (quests.length === 0) {
      const shuffled = [...DAILY_QUEST_TEMPLATES].sort(
        () => Math.random() - 0.5
      );
      const todaysQuests = shuffled.slice(0, 3);

      for (const template of todaysQuests) {
        await db.questProgress.create({
          data: {
            studentId: userId,
            courseId,
            questType: template.type,
            title: template.title,
            description: template.description,
            target: template.target,
            xpReward: template.xpReward,
            expiresAt: getEndOfDay(),
          },
        });
      }

      quests = await getDailyQuests(userId, courseId);
    }

    return NextResponse.json(quests);
  } catch (err) {
    logger.error("Failed to get daily quests", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to load quests" },
      { status: 500 }
    );
  }
}

function getEndOfDay(): Date {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
}
