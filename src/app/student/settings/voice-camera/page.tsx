"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Mic, Camera, Check, X, Lock } from "lucide-react";
import { usePreferences } from "@/hooks/use-preferences";
import { requestMicrophone, requestCamera, releaseStream } from "@/lib/permissions/media";
import { toast } from "sonner";

/**
 * UX Wave 6 — Voice + Camera consent.
 *
 * Persists the user's grant/deny state into User.preferences.voiceCamera
 * so future capture surfaces don't need to re-prompt. The "test" buttons
 * trigger the actual browser prompt and immediately release the stream
 * — they exist to let the user verify the device works.
 */
export default function VoiceCameraSettings() {
  const { preferences, update } = usePreferences();
  const [testing, setTesting] = useState<"mic" | "cam" | null>(null);

  const mic = preferences?.voiceCamera.micConsent ?? "unset";
  const cam = preferences?.voiceCamera.cameraConsent ?? "unset";

  async function testMic() {
    setTesting("mic");
    const result = await requestMicrophone();
    setTesting(null);
    if (result.state === "granted") {
      releaseStream(result.stream);
      update({ voiceCamera: { micConsent: "granted" } });
      toast.success("Microphone works.");
    } else {
      update({ voiceCamera: { micConsent: "denied" } });
      toast.error("Microphone access denied.");
    }
  }

  async function testCam() {
    setTesting("cam");
    const result = await requestCamera();
    setTesting(null);
    if (result.state === "granted") {
      releaseStream(result.stream);
      update({ voiceCamera: { cameraConsent: "granted" } });
      toast.success("Camera works.");
    } else {
      update({ voiceCamera: { cameraConsent: "denied" } });
      toast.error("Camera access denied.");
    }
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="font-medium flex items-center gap-2">
            <Mic className="h-4 w-4" /> Microphone
          </CardTitle>
          <CardDescription>
            Used by the tutor when you press to talk. Atlas only listens during
            the press; audio is processed once for the response, never stored.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-between gap-3">
          <ConsentBadge state={mic} />
          <Button size="sm" onClick={testMic} disabled={testing === "mic"} variant="outline">
            {testing === "mic" ? "Asking…" : "Test mic"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium flex items-center gap-2">
            <Camera className="h-4 w-4" /> Camera
          </CardTitle>
          <CardDescription>
            Used when you snap a photo of your work for line-by-line
            analysis. Photos are stored under your retention preference.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-between gap-3">
          <ConsentBadge state={cam} />
          <Button size="sm" onClick={testCam} disabled={testing === "cam"} variant="outline">
            {testing === "cam" ? "Asking…" : "Test camera"}
          </Button>
        </CardContent>
      </Card>

      <p className="text-xs text-ink-muted flex items-center gap-1.5">
        <Lock className="h-3 w-3" />
        Atlas honors browser-level permission revokes — you can also revoke
        from the browser&apos;s site settings at any time.
      </p>
    </div>
  );
}

function ConsentBadge({ state }: { state: "unset" | "granted" | "denied" }) {
  if (state === "granted") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-pill bg-progress-soft text-progress-deep px-3 py-1 text-xs font-semibold">
        <Check className="h-3 w-3" /> Granted
      </span>
    );
  }
  if (state === "denied") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-pill bg-destructive/10 text-destructive px-3 py-1 text-xs font-semibold">
        <X className="h-3 w-3" /> Denied
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-pill bg-surface-canvas text-ink-muted px-3 py-1 text-xs font-semibold">
      Not asked
    </span>
  );
}
