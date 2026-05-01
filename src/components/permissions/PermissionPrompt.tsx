"use client";

import { useState } from "react";
import { Mic, Camera, Lock, AlertTriangle } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { requestMicrophone, requestCamera } from "@/lib/permissions/media";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 6 — Mascot-anchored permission prompt.
 *
 * Used by W3 vision and future voice surfaces to ask for camera/mic
 * access with context — explaining what Atlas wants and why before
 * triggering the browser's native prompt. Persists the consent
 * result into User.preferences.voiceCamera so we don't ask again on
 * every page load.
 *
 * Does NOT replace the browser prompt — only prefaces it with copy
 * the user has actually read.
 */
export function PermissionPrompt({
  kind,
  onGranted,
  onDenied,
  onClose,
}: {
  kind: "microphone" | "camera";
  onGranted?: (stream: MediaStream) => void;
  onDenied?: (reason: string) => void;
  onClose?: () => void;
}) {
  const { preferences, update } = usePreferences();
  const [requesting, setRequesting] = useState(false);
  const [denied, setDenied] = useState<string | null>(null);

  const Icon = kind === "microphone" ? Mic : Camera;
  const titles = {
    microphone: "Atlas would like to use your microphone.",
    camera: "Atlas would like to use your camera.",
  };
  const reasons = {
    microphone:
      "I'll only listen when you press the talk button — never in the background. Audio is processed once for the response, then discarded.",
    camera:
      "Used only when you snap a photo of your work for line-by-line analysis. Photos are stored under your retention preference and you can redact any frame from Privacy.",
  };

  async function handleRequest() {
    setRequesting(true);
    setDenied(null);
    const result =
      kind === "microphone" ? await requestMicrophone() : await requestCamera();
    setRequesting(false);
    if (result.state === "granted") {
      const key = kind === "microphone" ? "micConsent" : "cameraConsent";
      update({ voiceCamera: { [key]: "granted" } });
      onGranted?.(result.stream!);
      onClose?.();
    } else {
      const key = kind === "microphone" ? "micConsent" : "cameraConsent";
      update({ voiceCamera: { [key]: "denied" } });
      const reason =
        result.errorReason === "denied"
          ? "You declined. You can re-enable from Settings → Voice + Camera."
          : result.errorReason === "no-device"
            ? "No matching device found."
            : result.errorReason === "blocked"
              ? "Your browser blocked the request — try the address bar's lock icon."
              : "Something went wrong. Try again?";
      setDenied(reason);
      onDenied?.(reason);
    }
  }

  const consent =
    preferences?.voiceCamera[kind === "microphone" ? "micConsent" : "cameraConsent"];

  return (
    <div className="rounded-pebble bg-surface-elevated shadow-depth-floating border border-border p-6 max-w-md flex items-start gap-4">
      <AtlasMascot pose="encouraging" size={72} animate />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink-strong flex items-center gap-1.5">
          <Icon className="h-4 w-4 text-progress" />
          {titles[kind]}
        </p>
        <p className="mt-1.5 text-sm text-ink leading-relaxed">{reasons[kind]}</p>
        <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-ink-muted">
          <Lock className="h-3 w-3" /> Stored in your browser only. Revoke any time.
        </p>
        {denied && (
          <p
            role="alert"
            className="mt-3 rounded-tile border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive flex items-start gap-1.5"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            {denied}
          </p>
        )}
        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={handleRequest}
            disabled={requesting || consent === "granted"}
            className="rounded-pill bg-progress text-white px-4 py-1.5 text-xs font-semibold shadow-depth-1 hover:opacity-90 disabled:opacity-50"
          >
            {consent === "granted"
              ? "Already enabled"
              : requesting
                ? "Asking your browser…"
                : `Allow ${kind}`}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-ink-muted hover:text-ink-strong"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
