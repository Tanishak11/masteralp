import { mkdir, readFile, writeFile, unlink } from "fs/promises";
import { dirname, join } from "path";
import { logger } from "@/lib/logger";

export interface StorageProvider {
  save(path: string, data: Buffer, contentType?: string): Promise<string>;
  read(path: string): Promise<Buffer>;
  delete(path: string): Promise<void>;
  getSignedUrl(path: string, expiresInSeconds?: number): Promise<string>;
}

const UPLOADS_DIR = join(process.cwd(), "uploads");

class LocalStorageProvider implements StorageProvider {
  async save(path: string, data: Buffer): Promise<string> {
    const fullPath = join(UPLOADS_DIR, path);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, data);
    return `/uploads/${path}`;
  }

  async read(path: string): Promise<Buffer> {
    return readFile(join(UPLOADS_DIR, path));
  }

  async delete(path: string): Promise<void> {
    await unlink(join(UPLOADS_DIR, path)).catch(() => {});
  }

  async getSignedUrl(path: string): Promise<string> {
    return `/uploads/${path}`;
  }
}

class GCSStorageProvider implements StorageProvider {
  private bucketName: string;
  private bucketPromise: Promise<GCSBucket> | null = null;

  constructor(bucketName: string, private projectId?: string) {
    this.bucketName = bucketName;
  }

  private async getBucket(): Promise<GCSBucket> {
    if (!this.bucketPromise) {
      this.bucketPromise = (async () => {
        try {
          const { Storage } = await import("@google-cloud/storage");
          const storage = new Storage({
            ...(this.projectId && { projectId: this.projectId }),
          });
          return storage.bucket(this.bucketName);
        } catch {
          throw new Error(
            "@google-cloud/storage is not installed. Run: npm install @google-cloud/storage"
          );
        }
      })();
    }
    return this.bucketPromise;
  }

  async save(path: string, data: Buffer, contentType?: string): Promise<string> {
    const bucket = await this.getBucket();
    const file = bucket.file(path);
    await file.save(data, {
      ...(contentType && { contentType }),
      resumable: false,
    });
    return `https://storage.googleapis.com/${this.bucketName}/${path}`;
  }

  async read(path: string): Promise<Buffer> {
    const bucket = await this.getBucket();
    const [contents] = await bucket.file(path).download();
    return contents;
  }

  async delete(path: string): Promise<void> {
    const bucket = await this.getBucket();
    await bucket.file(path).delete({ ignoreNotFound: true });
  }

  async getSignedUrl(path: string, expiresInSeconds = 3600): Promise<string> {
    const bucket = await this.getBucket();
    const [url] = await bucket.file(path).getSignedUrl({
      action: "read",
      expires: Date.now() + expiresInSeconds * 1000,
    });
    return url;
  }
}

// Minimal type for the GCS bucket to avoid requiring @google-cloud/storage at compile time
type GCSBucket = {
  file(name: string): {
    save(data: Buffer, options?: Record<string, unknown>): Promise<void>;
    download(): Promise<[Buffer]>;
    delete(options?: Record<string, unknown>): Promise<unknown>;
    getSignedUrl(options: Record<string, unknown>): Promise<[string]>;
  };
};

let cachedProvider: StorageProvider | null = null;

export function getStorage(): StorageProvider {
  if (cachedProvider) return cachedProvider;

  const provider = process.env.STORAGE_PROVIDER ?? "local";

  if (provider === "gcs") {
    const bucket = process.env.GCS_BUCKET;
    if (!bucket) {
      logger.warn("GCS_BUCKET not set, falling back to local storage");
      cachedProvider = new LocalStorageProvider();
    } else {
      cachedProvider = new GCSStorageProvider(bucket, process.env.GCS_PROJECT_ID);
    }
  } else {
    cachedProvider = new LocalStorageProvider();
  }

  return cachedProvider;
}
