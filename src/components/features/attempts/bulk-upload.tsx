"use client";

import { useRef, useState } from "react";
import { FileUp, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

// ── Whole-attempt bulk upload ────────────────────────────────────────────
//
// Optional: student attaches one PDF (multi-page scan) or image that covers
// the entire assessment. Professor grades manually from this file; there
// is no AI auto-grading in v1 (we don't know the page→question mapping).
//
// Separate from per-question photo uploads — the student can use both
// together if they want (some typed + some photo + a full scan backup).

const ACCEPT_MIMES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/heic",
  "image/heif",
];
const MAX_BYTES = 25 * 1024 * 1024;

interface BulkUploadProps {
  attemptId: string;
  onChange?: (attached: boolean) => void;
}

interface AttachedBulk {
  name: string;
  mimeType: string;
}

export function BulkUpload({ attemptId, onChange }: BulkUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [attached, setAttached] = useState<AttachedBulk | null>(null);

  async function handleFile(file: File) {
    if (!ACCEPT_MIMES.includes(file.type.toLowerCase())) {
      toast.error("Unsupported file type. Use PDF, PNG, JPEG, WebP, or HEIC.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("File is too large (max 25 MB).");
      return;
    }

    setUploading(true);
    setProgress(0);

    try {
      const signedRes = await fetch(
        `/api/attempts/${attemptId}/bulk/signed-url`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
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

      await putWithProgress(signedBody.upload, file, setProgress);

      const finalRes = await fetch(
        `/api/attempts/${attemptId}/bulk/finalize`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            path: signedBody.path,
            signature: signedBody.signature,
            expiresAt: signedBody.expiresAt,
            mimeType: file.type,
            fileSize: file.size,
          }),
        }
      );
      if (!finalRes.ok) {
        const body = await finalRes.json().catch(() => ({}));
        throw new Error(body.error ?? "Could not save upload");
      }

      setAttached({ name: file.name, mimeType: file.type });
      onChange?.(true);
      toast.success("Full submission attached");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function handleRemove() {
    if (!attached) return;
    try {
      const res = await fetch(`/api/attempts/${attemptId}/bulk`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Could not remove file");
      setAttached(null);
      onChange?.(false);
      toast.success("File removed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Remove failed");
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 mb-5">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_MIMES.join(",")}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />

      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 shrink-0">
          <FileUp className="h-4 w-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">Submit a single file for the whole assessment</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Wrote everything on paper? Attach one PDF or image and your professor will grade from it.
            You can still type or upload per-question answers too — they&rsquo;ll both show up.
          </p>

          {attached ? (
            <div className="mt-3 flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2">
              <span className="text-sm font-medium truncate flex-1">{attached.name}</span>
              <Button type="button" size="sm" variant="ghost" onClick={handleRemove}>
                <X className="mr-1.5 h-3.5 w-3.5" /> Remove
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-3"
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
                  <FileUp className="mr-1.5 h-3.5 w-3.5" /> Attach full submission
                </>
              )}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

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
    xhr.addEventListener("error", () => reject(new Error("Network error during upload")));
    xhr.send(file);
  });
}
