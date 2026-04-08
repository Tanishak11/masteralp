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

    const formData = new FormData();
    for (const f of pendingFiles) {
      formData.append("files", f.file);
    }
    if (folderId) formData.append("folderId", folderId);
    if (courseId) formData.append("courseId", courseId);

    setFiles((prev) =>
      prev.map((f) =>
        f.status === "pending" ? { ...f, status: "uploading" as const, progress: 50 } : f
      )
    );

    try {
      const res = await fetch("/api/materials/upload", {
        method: "POST",
        body: formData,
      });

      const raw = await res.text();
      let data: { error?: string; materials?: { id: string; title: string }[] } = {};
      try {
        data = raw ? (JSON.parse(raw) as typeof data) : {};
      } catch {
        const snippet = raw.slice(0, 120).trim();
        const msg =
          res.status === 413
            ? "File too large for the server (try a smaller file or raise the upload limit)."
            : snippet
              ? `Server error (${res.status}): ${snippet}`
              : `Upload failed (${res.status} ${res.statusText || "error"})`;
        setFiles((prev) =>
          prev.map((f) =>
            f.status === "uploading" ? { ...f, status: "error" as const, error: msg } : f
          )
        );
        toast.error(msg);
        return;
      }

      if (!res.ok) {
        setFiles((prev) =>
          prev.map((f) =>
            f.status === "uploading"
              ? { ...f, status: "error" as const, error: data.error ?? "Upload failed" }
              : f
          )
        );
        toast.error(data.error ?? "Upload failed");
      } else {
        const uploaded = data.materials ?? [];
        setFiles((prev) =>
          prev.map((f) => {
            if (f.status !== "uploading") return f;
            const match = uploaded.find(
              (m: { title: string }) =>
                f.file.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ") === m.title
            );
            return match
              ? { ...f, status: "done" as const, progress: 100, materialId: match.id }
              : { ...f, status: "done" as const, progress: 100 };
          })
        );

        const count = uploaded.length;
        toast.success(`${count} file${count !== 1 ? "s" : ""} uploaded and processing`);
        onUploadComplete?.();
      }
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Could not reach the server. Check your connection and that the app is running.";
      setFiles((prev) =>
        prev.map((f) =>
          f.status === "uploading"
            ? { ...f, status: "error" as const, error: message }
            : f
        )
      );
      toast.error(message);
    } finally {
      setIsUploading(false);
    }
  }, [files, folderId, courseId, onUploadComplete]);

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
                    {f.error && (
                      <span className="text-destructive ml-2">{f.error}</span>
                    )}
                  </p>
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
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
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
