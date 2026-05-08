"use client";

import { getAudioContext, getMasterGain } from "./audio-context";

/**
 * UX Wave 7 — Eight procedural chimes via Web Audio.
 *
 * Each chime is a small composition of oscillators + gain envelopes
 * (no audio assets, no CDN). Tonalities chosen to feel warm and
 * non-judgmental: minor-pentatonic for nudges, major-third pop for
 * correct, gentle down-tone for incorrect (never punitive).
 *
 * Levels are normalized at master gain — individual chimes never go
 * above 0.5. Reduced-motion does NOT silence sound (separate axis); a
 * dedicated mute lives in Settings → Accessibility (W6).
 */

export type SoundKind =
  | "mastery-up"
  | "level-up"
  | "streak-save"
  | "correct"
  | "incorrect"
  | "nudge"
  | "session-start"
  | "session-complete";

interface NoteSpec {
  freq: number;
  start: number; // seconds offset from "now"
  dur: number;
  gain?: number;
  type?: OscillatorType;
}

const NOTES: Record<SoundKind, NoteSpec[]> = {
  // ~400ms warm bell (E5 → G#5)
  "mastery-up": [
    { freq: 659.25, start: 0, dur: 0.18, gain: 0.5, type: "sine" },
    { freq: 830.6, start: 0.06, dur: 0.34, gain: 0.4, type: "sine" },
  ],
  // ~1s ascending fanfare (C5 → E5 → G5 → C6)
  "level-up": [
    { freq: 523.25, start: 0, dur: 0.18, gain: 0.45, type: "sine" },
    { freq: 659.25, start: 0.18, dur: 0.18, gain: 0.45, type: "sine" },
    { freq: 783.99, start: 0.36, dur: 0.22, gain: 0.45, type: "sine" },
    { freq: 1046.5, start: 0.54, dur: 0.46, gain: 0.42, type: "sine" },
  ],
  // ~500ms "phoenix" — quick double-rise
  "streak-save": [
    { freq: 587.33, start: 0, dur: 0.16, gain: 0.42, type: "triangle" },
    { freq: 880.0, start: 0.12, dur: 0.16, gain: 0.42, type: "triangle" },
    { freq: 1174.66, start: 0.24, dur: 0.26, gain: 0.34, type: "triangle" },
  ],
  // ~150ms soft tone (major third)
  correct: [
    { freq: 659.25, start: 0, dur: 0.07, gain: 0.4, type: "sine" },
    { freq: 880.0, start: 0.05, dur: 0.1, gain: 0.4, type: "sine" },
  ],
  // ~200ms gentle non-judgmental down-tone
  incorrect: [
    { freq: 466.16, start: 0, dur: 0.12, gain: 0.32, type: "sine" },
    { freq: 392.0, start: 0.08, dur: 0.12, gain: 0.32, type: "sine" },
  ],
  // ~400ms windchime — three slightly detuned bells
  nudge: [
    { freq: 1046.5, start: 0, dur: 0.4, gain: 0.22, type: "triangle" },
    { freq: 1318.51, start: 0.05, dur: 0.4, gain: 0.18, type: "triangle" },
    { freq: 1567.98, start: 0.11, dur: 0.4, gain: 0.14, type: "triangle" },
  ],
  // ~600ms soft drumroll (low pulse)
  "session-start": [
    { freq: 110, start: 0, dur: 0.2, gain: 0.32, type: "sine" },
    { freq: 165, start: 0.16, dur: 0.18, gain: 0.32, type: "sine" },
    { freq: 220, start: 0.34, dur: 0.26, gain: 0.32, type: "sine" },
  ],
  // ~800ms warm bell + soft choir
  "session-complete": [
    { freq: 523.25, start: 0, dur: 0.34, gain: 0.4, type: "sine" },
    { freq: 659.25, start: 0.12, dur: 0.42, gain: 0.34, type: "sine" },
    { freq: 783.99, start: 0.28, dur: 0.5, gain: 0.3, type: "sine" },
  ],
};

export function play(kind: SoundKind): void {
  const ctx = getAudioContext();
  const master = getMasterGain();
  if (!ctx || !master) return;
  const now = ctx.currentTime;
  const notes = NOTES[kind] ?? [];
  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = note.type ?? "sine";
    osc.frequency.value = note.freq;
    // ADSR: 8ms attack, decay over note duration, release tail.
    const peak = note.gain ?? 0.4;
    const startAt = now + note.start;
    const endAt = startAt + note.dur;
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(peak, startAt + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, endAt);
    osc.connect(gain);
    gain.connect(master);
    osc.start(startAt);
    osc.stop(endAt + 0.05);
  }
}

/** Total duration of a chime, useful for scheduling animations. */
export function durationOf(kind: SoundKind): number {
  const notes = NOTES[kind] ?? [];
  return notes.reduce((acc, n) => Math.max(acc, n.start + n.dur), 0);
}
