import type * as React from "react";

import { computeAnchors } from "./journey-layout";
import { JourneyHeader } from "./JourneyHeader";
import { JourneyNode } from "./JourneyNode";
import { JourneySummit } from "./JourneySummit";
import { JourneyTrail } from "./JourneyTrail";
import type { JourneyNodeVM, JourneyViewModel } from "@/lib/services/path-view-model";

interface Props {
  vm: JourneyViewModel;
  courseId: string;
  /// Optional overlay (e.g. AgentActivityOverlay during a live run) that the
  /// parent renders inside the scene. We accept it as a slot so this component
  /// stays a pure server component.
  overlay?: React.ReactNode;
  /// Bubbles up from a node's TopicCardPopover when the student clicks
  /// "Explain why". The page-level client lifts this so the WhyThisSheet
  /// renders once at the top, not once per node.
  onExplainWhy: (node: JourneyNodeVM) => void;
}

const VIEW_W = 1600;
const VIEW_H = 720;

export function JourneyPath({ vm, courseId, overlay, onExplainWhy }: Props) {
  const anchors = computeAnchors(vm.nodes.length);
  const todayIdx = vm.nodes.findIndex((n) => n.state === "today");
  const todayAnchor = todayIdx >= 0 ? (anchors.trail[todayIdx] ?? null) : null;

  return (
    <div className="journey-scene relative aspect-[16/9] w-full overflow-hidden rounded-2xl ring-1 ring-white/10 sm:aspect-[16/8] lg:aspect-[16/9]">
      <JourneyTrail
        anchors={anchors.trailWithSummit}
        todayAnchor={todayAnchor}
        width={VIEW_W}
        height={VIEW_H}
      />

      {vm.nodes.map((node, i) => {
        const pos = anchors.trail[i];
        if (!pos) return null;
        return (
          <JourneyNode
            key={node.id}
            node={node}
            courseId={courseId}
            position={pos}
            index={i}
            onExplainWhy={onExplainWhy}
          />
        );
      })}

      <div className="absolute left-5 top-4 z-10 sm:left-9 sm:top-7">
        <JourneyHeader />
      </div>

      <div
        className="absolute right-5 top-5 z-10 sm:right-9 sm:top-7"
      >
        <JourneySummit summit={vm.summit} />
      </div>

      {overlay}
    </div>
  );
}
