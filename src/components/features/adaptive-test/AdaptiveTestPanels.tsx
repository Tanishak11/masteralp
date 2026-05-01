"use client";

import { useEffect, useState, useRef } from "react";
import { SeThermometer } from "./SeThermometer";
import { DifficultyTrack, type DifficultyPoint } from "./DifficultyTrack";
import { StopEarlyButton } from "./StopEarlyButton";

/**
 * UX Wave 3 — client wrapper that polls the adaptive-test snapshot and
 * renders the SE thermometer + difficulty track + stop-early action.
 *
 * Polls every 2.5s while the test is ACTIVE (the legacy player drives
 * the question lifecycle independently; we just mirror its state here).
 * Stops polling when the test closes.
 */

type SnapshotShape = {
  seCurrent: number;
  targetSE: number;
  abilityCurrent: number;
  itemsServed: DifficultyPoint[];
  status: "ACTIVE" | "COMPLETED" | "ABORTED";
};

type Props = {
  testId: string;
  initialSnapshot: SnapshotShape;
  exitHref: string;
};

export function AdaptiveTestPanels({ testId, initialSnapshot, exitHref }: Props) {
  const [snap, setSnap] = useState<SnapshotShape>(initialSnapshot);
  const stopped = useRef(false);

  useEffect(() => {
    if (snap.status !== "ACTIVE") {
      stopped.current = true;
      return;
    }
    let cancelled = false;
    async function tick() {
      try {
        const r = await fetch(`/api/student/adaptive-tests/${testId}/snapshot`);
        if (r.ok) {
          const j = (await r.json()) as { snapshot?: SnapshotShape };
          if (!cancelled && j.snapshot) setSnap(j.snapshot);
        }
      } catch { /* swallow */ }
    }
    const handle = setInterval(tick, 2500);
    return () => {
      cancelled = true;
      clearInterval(handle);
    };
  }, [testId, snap.status]);

  const seReady = snap.seCurrent <= snap.targetSE;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SeThermometer seCurrent={snap.seCurrent} targetSE={snap.targetSE} />
      <DifficultyTrack items={snap.itemsServed} ability={snap.abilityCurrent} />
      <div className="lg:col-span-2 flex items-center justify-end">
        <StopEarlyButton testId={testId} available={seReady && snap.status === "ACTIVE"} exitHref={exitHref} />
      </div>
    </div>
  );
}
