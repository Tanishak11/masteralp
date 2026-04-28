"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import type { AgentTrace } from "@/lib/agents/types";
import type {
  JourneyNodeVM,
  JourneyViewModel,
} from "@/lib/services/path-view-model";

import { AdminTracePill } from "./admin/AdminTracePill";
import { AgentActivityOverlay } from "./AgentActivityOverlay";
import { CoachRail } from "./coach/CoachRail";
import { CoachRailMobileSheet } from "./coach/CoachRailMobileSheet";
import { JourneyPath } from "./JourneyPath";
import { useReplayAgentActivity } from "./useAgentActivity";
import { WhyThisSheet } from "./WhyThisSheet";

interface Props {
  vm: JourneyViewModel;
  courseId: string;
  /// Where the plan came from. Drives whether we replay (from agentTrace) or
  /// not. We always have a vm in this client — cold-start "no plan yet" is
  /// handled upstream by the server component returning <PlannerError /> or
  /// the page-level skeleton.
  source: "lru" | "postgres" | "fresh" | "director-cached" | "director-fresh";
  /// Stored agent trace, if available. LRU hits don't carry one — that's fine,
  /// the replay helper synthesizes equal-duration steps from the canonical
  /// narrative when no real durations exist.
  trace: AgentTrace | null;
  /// Currently signed-in user's role. Threaded through to AdminTracePill so the
  /// trace drawer renders only for staff. Students see nothing.
  role: string;
}

/// How long the overlay stays visible after the replay reports `done`.
const OVERLAY_LINGER_MS = 320;

type WhySource =
  | { kind: "today" }
  | { kind: "node"; node: JourneyNodeVM };

/**
 * Client-side wrapper around <JourneyPath/>. Renders the existing path scene
 * and a brief scripted-replay overlay so the student sees the agent narrative
 * even on a warm cache hit. The overlay fades after the replay completes.
 *
 * Also owns the WhyThisSheet — the sheet is rendered once here and opened by
 * either the BestNextActionCard ("Why this concept?") or any TopicCardPopover
 * ("Explain why"). Lifting the state means the popovers can close before the
 * sheet animates in.
 */
export function JourneyPathClient({ vm, courseId, source, trace, role }: Props) {
  const router = useRouter();
  const [overlayVisible, setOverlayVisible] = useState(true);
  const [whyOpen, setWhyOpen] = useState(false);
  const [whySource, setWhySource] = useState<WhySource | null>(null);

  const { steps, status } = useReplayAgentActivity({
    enabled: true,
    trace,
  });

  useEffect(() => {
    if (status !== "done") return;
    const t = setTimeout(() => setOverlayVisible(false), OVERLAY_LINGER_MS);
    return () => clearTimeout(t);
  }, [status]);

  // Subscribe to the Director SSE so the path tab live-updates when the
  // working memory or plan changes. On state_patch we re-run the RSC; the
  // page rebuilds its ViewModel with fresh data.
  useEffect(() => {
    const ctrl = new AbortController();
    let cancelled = false;
    let lastVersion = -1;

    (async () => {
      try {
        const res = await fetch(
          `/api/mastery-path/director/stream?courseId=${encodeURIComponent(courseId)}`,
          { signal: ctrl.signal },
        );
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const frames = buf.split("\n\n");
          buf = frames.pop() ?? "";
          for (const frame of frames) {
            const lines = frame.split("\n");
            let event = "";
            let data = "";
            for (const line of lines) {
              if (line.startsWith("event: ")) event = line.slice(7);
              else if (line.startsWith("data: ")) data = line.slice(6);
            }
            if (!event || !data) continue;
            try {
              const parsed = JSON.parse(data) as { version?: number };
              if (event === "hello") {
                if (typeof parsed.version === "number") {
                  lastVersion = parsed.version;
                }
              } else if (event === "state_patch") {
                if (
                  typeof parsed.version === "number" &&
                  parsed.version !== lastVersion
                ) {
                  lastVersion = parsed.version;
                  // Director state changed — re-run the RSC to pick up
                  // the fresh plan.
                  router.refresh();
                }
              }
            } catch {
              // Malformed frame — ignore and continue.
            }
          }
        }
      } catch {
        // Stream errored or aborted — fall back to whatever's on screen.
      }
    })();

    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [courseId, router]);

  const headline =
    source === "fresh" || source === "director-fresh"
      ? "Building your personal path…"
      : "Replaying your last plan";

  const openWhyForToday = useCallback(() => {
    setWhySource({ kind: "today" });
    setWhyOpen(true);
  }, []);

  const openWhyForNode = useCallback((node: JourneyNodeVM) => {
    setWhySource({ kind: "node", node });
    setWhyOpen(true);
  }, []);

  // The popover-level evidence is a degraded view of the planner's structured
  // why: we have a per-concept reason but no five-source evidence breakdown.
  // Synthesize a minimal evidence shape from the node fields so the same Sheet
  // component handles both code paths.
  const sheetProps = (() => {
    if (!whySource) return null;
    if (whySource.kind === "today") {
      return {
        title: vm.todayAction.title,
        summary: vm.todayAction.why.summary,
        evidence: vm.todayAction.why.evidence,
      };
    }
    const n = whySource.node;
    return {
      title: n.name,
      summary: n.reasonRecommended,
      evidence: {
        fromAssessment: null,
        fromMaterial: null,
        fromMastery: `Current mastery is ${Math.round(n.mastery)}%${
          n.examRelevancePct.value > 0
            ? `; exam relevance ${n.examRelevancePct.value}%.`
            : "."
        }`,
        fromDeadline: null,
        fromMemory: null,
        confidencePct: n.confidencePct,
      },
    };
  })();

  return (
    <>
      <div className="flex w-full flex-col gap-4">
        <JourneyPath
          vm={vm}
          courseId={courseId}
          onExplainWhy={openWhyForNode}
          overlay={
            <AgentActivityOverlay
              steps={steps}
              visible={overlayVisible}
              headline={headline}
            />
          }
        />
        <div className="hidden lg:block">
          <CoachRail vm={vm} courseId={courseId} onWhy={openWhyForToday} />
        </div>
      </div>
      <CoachRailMobileSheet vm={vm} courseId={courseId} onWhy={openWhyForToday} />
      <AdminTracePill role={role} courseId={courseId} />
      {sheetProps && (
        <WhyThisSheet
          open={whyOpen}
          onOpenChange={setWhyOpen}
          title={sheetProps.title}
          summary={sheetProps.summary}
          evidence={sheetProps.evidence}
        />
      )}
    </>
  );
}
