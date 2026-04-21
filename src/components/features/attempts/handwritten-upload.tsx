"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

// ── Per-question handwritten-answer photo upload ─────────────────────────
//
// Students write their LONG_ANSWER response on paper, photograph it with
// their phone, and attach the image to the question. On mobile the hidden
// <input type="file" capture="environment"> opens the rear camera directly.
//
// Three states:
//   idle       — "Attach photo" button
//   uploading  — spinner + percent (via XHR progress events)
//   attached   — thumbnail + "Replace" / "Remove"
//
// Upload flow mirrors materials:
//   1. POST /photo/signed-url  → get ticket + HMAC signature
//   2. Browser PUTs bytes directly to storage
//   3. POST /photo/finalize    → server records the path on the response

const ACCEPT_MIMES = [
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/heic",
  "image/heif",
];
const MAX_BYTES = 8 * 1024 * 1024;

interface HandwrittenUploadProps {
  attemptId: string;
  questionId: string;
  /** Called after successful upload (or after removal with null). Lets the
   *  parent mark this question as "answered" for the progress bar. */
  onChange?: (attached: boolean) => void;
}

interface AttachedPhoto {
  originalName: string;
  previewUrl: string;
  mimeType: string;
}

export function HandwrittenUpload({
  attemptId,
  questionId,
  onChange,
}: HandwrittenUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [attached, setAttached] = useState<AttachedPhoto | null>(null);

  async function handleFile(file: File) {
    if (!ACCEPT_MIMES.includes(file.type.toLowerCase())) {
      toast.error("Unsupported image type. Use PNG, JPEG, WebP, or HEIC.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("Image is too large (max 8 MB). Try a smaller photo.");
      return;
    }

    setUploading(true);
    setProgress(0);

    try {
      // 1. Mint a signed upload ticket.
      const signedRes = await fetch(
        `/api/attempts/${attemptId}/photo/signed-url`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            questionId,
            fileName: file.name,
            mimeType: file.type,
            fileSize: file.size,
          }),
        }
      );
      const signedBody = await signedRes.json();
      if (!signedRes.ok || !signedBody.supportsDirect) {
        throw new Error(
          signedBody.error ??
            "Direct upload not supported. Ask your admin to configure Supabase storage."
        );
      }

      // 2. PUT the file bytes directly to storage with progress tracking.
      await putWithProgress(signedBody.upload, file, setProgress);

      // 3. Finalize — server writes the photo ref onto the response row.
      const finalRes = await fetch(
        `/api/attempts/${attemptId}/photo/finalize`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            questionId,
            path: signedBody.path,
            signature: signedBody.signature,
            expiresAt: signedBody.expiresAt,
            mimeType: file.type,
            fileSize: file.size,
            originalFileName: file.name,
          }),
        }
      );
      if (!finalRes.ok) {
        const body = await finalRes.json().catch(() => ({}));
        throw new Error(body.error ?? "Could not save upload");
      }

      // Show a local preview without waiting for a signed-read URL.
      const previewUrl = URL.createObjectURL(file);
      setAttached({
        originalName: file.name,
        previewUrl,
        mimeType: file.type,
      });
      onChange?.(true);
      toast.success("Photo attached");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      // Reset the input so picking the same file again still fires onChange.
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function handleRemove() {
    if (!attached) return;
    try {
      const res = await fetch(
        `/api/attempts/${attemptId}/photo?questionId=${encodeURIComponent(questionId)}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Could not remove photo");
      URL.revokeObjectURL(attached.previewUrl);
      setAttached(null);
      onChange?.(false);
      toast.success("Photo removed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Remove failed");
    }
  }

  return (
    <div className="mt-4 rounded-lg border border-dashed border-border/80 bg-muted/20 p-3">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_MIMES.join(",")}
        // `capture="environment"` prompts phones to open the rear camera.
        // Desktop browsers just show a normal file picker.
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />

      {attached ? (
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={attached.previewUrl}
            alt="Handwritten answer"
            className="h-20 w-20 rounded-md object-cover border"
          />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{attached.originalName}</p>
            <p className="text-xs text-muted-foreground">
              Your professor will see this alongside any text you type.
            </p>
            <div className="mt-2 flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => inputRef.current?.click()}
                disabled={uploading}
              >
                <Camera className="mr-1.5 h-3.5 w-3.5" /> Replace
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleRemove}
                disabled={uploading}
              >
                <X className="mr-1.5 h-3.5 w-3.5" /> Remove
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Paperclip className="h-3.5 w-3.5" />
            Prefer handwriting? Snap a photo of your paper answer instead.
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                Uploading… {progress}%
              </>
            ) : (
              <>
                <Camera className="mr-1.5 h-3.5 w-3.5" /> Upload handwritten answer
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}

/** PUT a file to a signed upload URL with XHR so we can surface progress. */
function putWithProgress(
  ticket: { method: string; url: string; headers?: Record<string, string> },
  file: File,
  onProgress: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(ticket.method, ticket.url, true);
    for (const [k, v] of Object.entries(ticket.headers ?? {})) {
      xhr.setRequestHeader(k, v);
    }
    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    });
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Upload failed (${xhr.status})`));
    });
    xhr.addEventListener("error", () =>
      reject(new Error("Network error during upload"))
    );
    xhr.send(file);
  });
}
