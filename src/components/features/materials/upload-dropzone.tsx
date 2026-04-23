"use client";

import { useState, useCallback, useRef } from "react";
import { Upload, FileText, X, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface UploadFile {
  file: File;
  id: string;
  status: "pending" | "uploading" | "done" | "error";
  progress: number;
  error?: string;
  materialId?: string;
}

const ACCEPTED_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
];

const ACCEPTED_EXTENSIONS = ".pdf,.docx,.txt,.md";

interface UploadDropzoneProps {
  folderId?: string | null;
  courseId?: string | null;
  onUploadComplete?: () => void;
  compact?: boolean;
}

export function UploadDropzone({ folderId, courseId, onUploadComplete, compact }: UploadDropzoneProps) {
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  // When checked, the material is uploaded with `studentUse=false`, which
  // keeps it out of every student-facing AI retrieval path (tutor, micro-
  // lessons, study-plan grounding). Professor-side generators still read it.
  const [excludeFromStudentAI, setExcludeFromStudentAI] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = useCallback((newFiles: FileList | File[]) => {
    const fileArray = Array.from(newFiles);
    const validFiles: UploadFile[] = [];

    for (const file of fileArray) {
      if (!ACCEPTED_TYPES.includes(file.type)) {
        toast.error(`${file.name}: Unsupported file type`);
        continue;
      }
      if (file.size > 50 * 1024 * 1024) {
        toast.error(`${file.name}: File exceeds 50MB limit`);
        continue;
      }
      validFiles.push({
        file,
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        status: "pending",
        progress: 0,
      });
    }

    setFiles((prev) => [...prev, ...validFiles]);
  }, []);

  const removeFile = useCallback((id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const uploadFiles = useCallback(async () => {
    const pendingFiles = files.filter((f) => f.status === "pending");
    if (pendingFiles.length === 0) return;

    setIsUploading(true);

    // Mark everything we're about to attempt as uploading.
    setFiles((prev) =>
      prev.map((f) =>
        f.status === "pending"
          ? { ...f, status: "uploading" as const, progress: 10 }
          : f
      )
    );

    const setError = (id: string, error: string) => {
      setFiles((prev) =>
        prev.map((f) =>
          f.id === id ? { ...f, status: "error" as const, error } : f
        )
      );
    };

    const setDone = (id: string, materialId?: string) => {
      setFiles((prev) =>
        prev.map((f) =>
          f.id === id
            ? { ...f, status: "done" as const, progress: 100, materialId }
            : f
        )
      );
    };

    const setProgress = (id: string, progress: number) => {
      setFiles((prev) =>
        prev.map((f) => (f.id === id ? { ...f, progress } : f))
      );
    };

    let successCount = 0;

    // We upload files sequentially so per-file progress is trivially
    // attributable and we don't hammer Supabase with concurrent PUTs from
    // the same browser tab.
    for (const uf of pendingFiles) {
      try {
        // 1) Handshake: ask server for a direct upload URL + signature.
        const handshakeRes = await fetch("/api/materials/upload/signed-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: uf.file.name,
            mimeType: uf.file.type,
            fileSize: uf.file.size,
          }),
        });

        if (!handshakeRes.ok) {
          const err = await handshakeRes
            .json()
            .then((j) => j.error as string | undefined)
            .catch(() => undefined);
          setError(uf.id, err ?? "Could not start upload");
          toast.error(err ?? "Could not start upload");
          continue;
        }

        const handshake = (await handshakeRes.json()) as
          | {
              supportsDirect: true;
              upload: {
                method: "PUT" | "POST";
                url: string;
                headers?: Record<string, string>;
              };
              path: string;
              expiresAt: number;
              signature: string;
            }
          | {
              supportsDirect: false;
              path: string;
              expiresAt: number;
              signature: string;
            };

        if (handshake.supportsDirect) {
          // 2a) PUT bytes directly to Supabase. XHR gives us upload progress
          //     (fetch doesn't expose upload progress in most browsers yet).
          await uploadWithProgress(
            handshake.upload.url,
            handshake.upload.method,
            handshake.upload.headers ?? {},
            uf.file,
            (pct) => setProgress(uf.id, Math.max(10, Math.min(95, pct)))
          );
        } else {
          // 2b) Legacy proxy upload: hit the multipart endpoint. Only used
          //     in local dev where Vercel's body limit doesn't apply.
          const fd = new FormData();
          fd.append("files", uf.file);
          if (folderId) fd.append("folderId", folderId);
          if (courseId) fd.append("courseId", courseId);
          if (excludeFromStudentAI) fd.append("studentUse", "false");
          const legacyRes = await fetch("/api/materials/upload", {
            method: "POST",
            body: fd,
          });
          if (!legacyRes.ok) {
            const raw = await legacyRes.text();
            const msg =
              legacyRes.status === 413
                ? "File too large for the server."
                : raw.slice(0, 160) ||
                  `Upload failed (${legacyRes.status})`;
            setError(uf.id, msg);
            toast.error(msg);
            continue;
          }
          const legacyData = (await legacyRes.json()) as {
            materials?: { id: string; title: string }[];
          };
          const m = legacyData.materials?.[0];
          setDone(uf.id, m?.id);
          successCount += 1;
          continue;
        }

        // 3) Finalize: server creates the Material row and starts processing.
        const finalizeRes = await fetch(
          "/api/materials/upload/finalize",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              path: handshake.path,
              signature: handshake.signature,
              expiresAt: handshake.expiresAt,
              originalFileName: uf.file.name,
              mimeType: uf.file.type,
              fileSize: uf.file.size,
              folderId: folderId ?? null,
              courseId: courseId ?? null,
              studentUse: !excludeFromStudentAI,
            }),
          }
        );

        if (!finalizeRes.ok) {
          const err = await finalizeRes
            .json()
            .then((j) => j.error as string | undefined)
            .catch(() => undefined);
          setError(uf.id, err ?? "Could not finalize upload");
          toast.error(err ?? "Could not finalize upload");
          continue;
        }

        const finalizeData = (await finalizeRes.json()) as {
          material?: { id: string; title: string };
        };
        setDone(uf.id, finalizeData.material?.id);
        successCount += 1;
      } catch (err) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Could not reach the server.";
        setError(uf.id, message);
        toast.error(message);
      }
    }

    if (successCount > 0) {
      toast.success(
        `${successCount} file${successCount !== 1 ? "s" : ""} uploaded and processing`
      );
      onUploadComplete?.();
    }

    setIsUploading(false);
  }, [files, folderId, courseId, excludeFromStudentAI, onUploadComplete]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      if (e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files);
      }
    },
    [addFiles]
  );

  const clearCompleted = useCallback(() => {
    setFiles((prev) => prev.filter((f) => f.status !== "done" && f.status !== "error"));
  }, []);

  const pendingCount = files.filter((f) => f.status === "pending").length;
  const hasCompleted = files.some((f) => f.status === "done" || f.status === "error");

  if (compact && files.length === 0) {
    return (
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-3 text-sm text-muted-foreground hover:border-primary/50 hover:text-foreground transition-colors w-full"
      >
        <Upload className="h-4 w-4" />
        <span>Upload materials</span>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS}
          multiple
          onChange={(e) => e.target.files && addFiles(e.target.files)}
          className="hidden"
        />
      </button>
    );
  }

  return (
    <div className="space-y-4">
      <div
        role="button"
        tabIndex={0}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
        className={cn(
          "relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed py-12 px-6 text-center transition-all cursor-pointer",
          isDragging
            ? "border-primary bg-primary/5 scale-[1.01]"
            : "border-border hover:border-primary/40 hover:bg-muted/30"
        )}
      >
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
          <Upload className="h-6 w-6 text-primary" />
        </div>
        <p className="text-sm font-medium">
          {isDragging ? "Drop files here" : "Drag & drop your course materials"}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          PDF, DOCX, TXT, or Markdown &middot; Up to 50MB each
        </p>
        <Button variant="outline" size="sm" className="mt-4" type="button">
          Browse files
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS}
          multiple
          onChange={(e) => e.target.files && addFiles(e.target.files)}
          className="hidden"
        />
      </div>

      {files.length > 0 && (
        <div className="space-y-2">
          <label className="flex items-start gap-2 rounded-lg border bg-muted/30 px-3 py-2.5 text-xs cursor-pointer select-none hover:bg-muted/50 transition-colors">
            <input
              type="checkbox"
              checked={excludeFromStudentAI}
              onChange={(e) => setExcludeFromStudentAI(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
            />
            <span className="leading-relaxed">
              <span className="font-medium text-foreground">
                Don&rsquo;t use for student-side AI
              </span>
              <span className="block text-muted-foreground">
                Keep out of the student tutor, study plans, and micro-lessons.
                You can still use it in your own generators.
              </span>
            </span>
          </label>
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">
              {files.length} file{files.length !== 1 ? "s" : ""}
            </p>
            {hasCompleted && (
              <button
                type="button"
                onClick={clearCompleted}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Clear completed
              </button>
            )}
          </div>

          <div className="divide-y divide-border rounded-lg border">
            {files.map((f) => (
              <div key={f.id} className="flex items-center gap-3 px-4 py-3">
                <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{f.file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatSize(f.file.size)}
                    {f.status === "uploading" && (
                      <span className="ml-2">{f.progress}%</span>
                    )}
                    {f.error && (
                      <span className="text-destructive ml-2">{f.error}</span>
                    )}
                  </p>
                  {f.status === "uploading" && (
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-[width]"
                        style={{ width: `${f.progress}%` }}
                      />
                    </div>
                  )}
                </div>
                {f.status === "pending" && (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); removeFile(f.id); }}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
                {f.status === "uploading" && (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                )}
                {f.status === "done" && (
                  <CheckCircle2 className="h-4 w-4 text-success" />
                )}
                {f.status === "error" && (
                  <AlertCircle className="h-4 w-4 text-destructive" />
                )}
              </div>
            ))}
          </div>

          {pendingCount > 0 && (
            <Button
              onClick={uploadFiles}
              disabled={isUploading}
              className="w-full"
            >
              {isUploading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                `Upload ${pendingCount} file${pendingCount !== 1 ? "s" : ""}`
              )}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Upload a File via XHR so we get real upload progress events. The modern
 * `fetch` API still doesn't expose progress on the request body in most
 * browsers, so XHR remains the right tool for this job.
 */
function uploadWithProgress(
  url: string,
  method: "PUT" | "POST",
  headers: Record<string, string>,
  file: File,
  onProgress: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(
          new Error(
            `Upload failed (${xhr.status}): ${xhr.responseText.slice(0, 200) || xhr.statusText}`
          )
        );
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.onabort = () => reject(new Error("Upload aborted"));
    xhr.send(file);
  });
}
