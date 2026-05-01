import type * as React from "react";

import { computeAnchors } from "./journey-layout";
import { JourneyHeader } from "./JourneyHeader";
import { JourneyNode } from "./JourneyNode";
import { JourneySummit } from "./JourneySummit";
import { JourneyTrail } from "./JourneyTrail";
import { Use3D } from "@/components/3d/Use3D";
import { MountainScene, type MountainLandmarkVM } from "@/components/3d/MountainScene";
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

  // UX Wave 7 — 3D landmark VMs from the same anchor data the SVG mountain
  // uses. State is mapped from JourneyNodeVM.state so the 3D scene mirrors
  // the 2D view. Decorative=true so existing JourneyNode DOM overlays
  // continue to drive clicks; the 3D scene is a visual backdrop.
  const landmarks: MountainLandmarkVM[] = vm.nodes.map((n, i) => {
    const pos = anchors.trail[i] ?? { x: 0.5, y: 0.5 };
    const state =
      n.state === "today"
        ? "active"
        : n.state === "mastered"
          ? "mastered"
          : "unlearned";
    return { id: n.id, x: pos.x, y: pos.y, state, label: n.name };
  });

  return (
    <div className="journey-scene relative aspect-[16/9] w-full overflow-hidden rounded-2xl ring-1 ring-white/10 sm:aspect-[16/8] lg:aspect-[16/9]">
      <Use3D
        scene={
          <div className="absolute inset-0">
            <MountainScene
              landmarks={landmarks}
              todayIndex={todayIdx >= 0 ? todayIdx : null}
              decorative
              height={VIEW_H}
            />
          </div>
        }
        fallback={
          <JourneyTrail
            anchors={anchors.trailWithSummit}
            todayAnchor={todayAnchor}
            width={VIEW_W}
            height={VIEW_H}
          />
        }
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
