"use client";

import { useCallback, useRef, useState } from "react";
import { Camera, Loader2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  VisionDiagnosisCard,
  type VisionDiagnosis,
} from "./VisionDiagnosisCard";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB upload cap (matches gemini practical limit)
const ALLOWED = ["image/jpeg", "image/png", "image/webp"] as const;

interface Props {
  courseId: string;
  defaultMode?: "diagnose" | "transcribe" | "grade";
  taskDescription: string;
  /// Pre-fill conceptHint if rendered inside a concept-scoped surface
  /// (e.g. SessionPlayer's question phase).
  conceptHintId?: string | null;
  sessionId?: string | null;
  attemptResponseId?: string | null;
  /// Callback when a diagnosis lands. The Director uses this in the
  /// session player to route remediation; the homework page collects
  /// these for a per-problem panel.
  onDiagnosis?: (result: {
    workAnalysisId: string;
    diagnosis: VisionDiagnosis;
    imageUrl: string;
  }) => void;
  /// Render-only flag: when true, we don't render our own diagnosis
  /// card after upload (the parent owns the layout and renders one).
  hideInlineCard?: boolean;
}

export function CameraAttachment({
  courseId,
  defaultMode = "diagnose",
  taskDescription,
  conceptHintId = null,
  sessionId = null,
  attemptResponseId = null,
  onDiagnosis,
  hideInlineCard,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    workAnalysisId: string;
    diagnosis: VisionDiagnosis;
    imageUrl: string;
  } | null>(null);

  const handlePick = useCallback(() => {
    inputRef.current?.click();
  }, []);

  const handleFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = ""; // reset so the same file can be re-picked
      if (!file) return;
      if (file.size > MAX_BYTES) {
        setError("Photo is too large; keep it under 10 MB.");
        return;
      }
      const mime = file.type as (typeof ALLOWED)[number];
      if (!ALLOWED.includes(mime)) {
        setError("Photo must be JPEG, PNG, or WEBP.");
        return;
      }

      setBusy(true);
      setError(null);
      try {
        const buffer = await file.arrayBuffer();
        const imageBase64 = arrayBufferToBase64(buffer);
        const res = await fetch("/api/mastery-path/work-analysis", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            courseId,
            imageBase64,
            imageMimeType: mime,
            mode: defaultMode,
            taskDescription,
            conceptHintId,
            sessionId,
            attemptResponseId,
          }),
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(j.error ?? `Server returned ${res.status}`);
        }
        const data = (await res.json()) as {
          workAnalysisId: string;
          diagnosis: VisionDiagnosis;
          imageUrl: string;
        };
        setResult(data);
        onDiagnosis?.(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [
      attemptResponseId,
      conceptHintId,
      courseId,
      defaultMode,
      onDiagnosis,
      sessionId,
      taskDescription,
    ],
  );

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept={ALLOWED.join(",")}
        capture="environment"
        className="hidden"
        onChange={handleFile}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handlePick}
          disabled={busy}
        >
          {busy ? (
            <Loader2 className="mr-2 h-3 w-3 animate-spin" />
          ) : (
            <Camera className="mr-2 h-3 w-3" />
          )}
          Photograph your work
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handlePick}
          disabled={busy}
        >
          <Upload className="mr-2 h-3 w-3" />
          Upload image
        </Button>
        {result && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setResult(null)}
          >
            <X className="mr-1 h-3 w-3" />
            Clear
          </Button>
        )}
      </div>
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
      {!hideInlineCard && result && (
        <VisionDiagnosisCard
          diagnosis={result.diagnosis}
          imageUrl={result.imageUrl}
        />
      )}
    </div>
  );
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(
      null,
      Array.from(bytes.subarray(i, i + chunk)),
    );
  }
  return btoa(binary);
}
