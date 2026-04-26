"use client";

import { use } from "react";
import { SessionPlayer } from "@/components/features/session/SessionPlayer";

export default function SessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);
  return <SessionPlayer sessionId={sessionId} exitHref="/student/study-plan" />;
}
