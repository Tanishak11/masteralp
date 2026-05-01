"use client";

/**
 * UX Wave 7 — Singleton AudioContext.
 *
 * Web Audio requires a user-gesture before playback on most browsers,
 * so the AudioContext is created lazily on the first call. A master
 * gain node hangs off it; mute/unmute flips the gain rather than
 * tearing down the graph.
 *
 * Single-tab assumption — we keep one context and reuse it across
 * every chime. Tab visibility changes don't tear it down; the OS
 * handles power management.
 */

let cachedContext: AudioContext | null = null;
let masterGain: GainNode | null = null;
let muted = false;

export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (cachedContext) return cachedContext;
  type WindowWithWebkit = Window & {
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctx =
    window.AudioContext ?? (window as WindowWithWebkit).webkitAudioContext;
  if (!Ctx) return null;
  try {
    cachedContext = new Ctx();
    masterGain = cachedContext.createGain();
    masterGain.gain.value = muted ? 0 : 0.6;
    masterGain.connect(cachedContext.destination);
    return cachedContext;
  } catch {
    return null;
  }
}

export function getMasterGain(): GainNode | null {
  if (!cachedContext) {
    getAudioContext();
  }
  return masterGain;
}

export function setMuted(next: boolean): void {
  muted = next;
  if (masterGain) {
    const ctx = cachedContext;
    if (ctx) {
      masterGain.gain.cancelScheduledValues(ctx.currentTime);
      masterGain.gain.setTargetAtTime(next ? 0 : 0.6, ctx.currentTime, 0.04);
    } else {
      masterGain.gain.value = next ? 0 : 0.6;
    }
  }
}

export function isMuted(): boolean {
  return muted;
}

/** Resume a suspended context — mobile Safari + most desktop browsers
 * suspend on tab switch. Call this from any user-gesture handler before
 * the first chime. */
export async function resumeIfSuspended(): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      /* swallow — gesture timing race */
    }
  }
}
