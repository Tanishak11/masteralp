import { mkdir, readFile, writeFile, unlink } from "fs/promises";
import { dirname, join } from "path";
import { logger } from "@/lib/logger";

export interface SignedUploadTicket {
  /** HTTP method the client should use to upload the file. */
  method: "PUT" | "POST";
  /** Absolute URL the client should upload to. */
  url: string;
  /** Optional headers the client must send (e.g. Content-Type). */
  headers?: Record<string, string>;
  /** Opaque token Supabase returns; included here so the route can re-sign if needed. */
  token?: string;
}

export interface StorageProvider {
  save(path: string, data: Buffer, contentType?: string): Promise<string>;
  read(path: string): Promise<Buffer>;
  delete(path: string): Promise<void>;
  getSignedUrl(path: string, expiresInSeconds?: number): Promise<string>;
  /**
   * Return a ticket the browser can use to upload directly to the storage
   * backend, bypassing the Next.js / Vercel serverless request body limit.
   * Return `null` if the provider cannot do direct upload (e.g. LocalStorage
   * in dev) — callers should fall back to proxying through the server route.
   */
  createSignedUploadUrl(
    path: string,
    contentType?: string
  ): Promise<SignedUploadTicket | null>;
  /**
   * Return true if an object already exists at `path`. Used by the finalize
   * route to verify the client actually uploaded before we mark the material
   * ready for processing.
   */
  exists(path: string): Promise<boolean>;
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

  /**
   * Local dev has no CDN to upload to directly — caller falls back to the
   * legacy multipart POST to `/api/materials/upload`, which works fine in
   * dev because Vercel's body limit doesn't apply locally.
   */
  async createSignedUploadUrl(): Promise<SignedUploadTicket | null> {
    return null;
  }

  async exists(path: string): Promise<boolean> {
    try {
      await readFile(join(UPLOADS_DIR, path));
      return true;
    } catch {
      return false;
    }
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
          // The real GCS Bucket type is a superset of our minimal stub; cast
          // through unknown so we don't pull @google-cloud/storage into the
          // type graph at compile time.
          return storage.bucket(this.bucketName) as unknown as GCSBucket;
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

  // Direct upload not yet implemented for GCS — fall back to server proxy.
  async createSignedUploadUrl(): Promise<SignedUploadTicket | null> {
    return null;
  }

  async exists(path: string): Promise<boolean> {
    try {
      const bucket = await this.getBucket();
      const [ok] = await bucket.file(path).exists();
      return ok;
    } catch {
      return false;
    }
  }
}

// Minimal type for the GCS bucket to avoid requiring @google-cloud/storage at compile time
type GCSBucket = {
  file(name: string): {
    save(data: Buffer, options?: Record<string, unknown>): Promise<void>;
    download(): Promise<[Buffer]>;
    delete(options?: Record<string, unknown>): Promise<unknown>;
    getSignedUrl(options: Record<string, unknown>): Promise<[string]>;
    exists(): Promise<[boolean]>;
  };
};

// ── Supabase Storage (no SDK; native fetch) ────────────────────────────────
//
// Used as the default cloud provider on Vercel because the project already
// depends on Supabase for the Postgres database — no new vendor surface to
// manage. Talks to the Supabase Storage REST API directly so we don't need
// to add `@supabase/supabase-js` as a dependency.
//
// REQUIRED env vars:
//   SUPABASE_URL                  e.g. https://jzzopumbwzwnzivosqko.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY     secret service role key (bypasses RLS)
//   SUPABASE_STORAGE_BUCKET       bucket name (default: "materials")
//
// The bucket must already exist in the Supabase dashboard. Private buckets
// are supported via signed URLs; public buckets are supported via the
// `/object/public/...` URL.
class SupabaseStorageProvider implements StorageProvider {
  private readonly baseUrl: string;
  private readonly serviceKey: string;
  private readonly bucket: string;

  constructor(url: string, serviceKey: string, bucket: string) {
    // strip trailing slash for safety
    this.baseUrl = url.replace(/\/+$/, "");
    this.serviceKey = serviceKey;
    this.bucket = bucket;
  }

  private objectUrl(path: string): string {
    // Supabase Storage REST: POST/PUT/DELETE /storage/v1/object/{bucket}/{path}
    return `${this.baseUrl}/storage/v1/object/${encodeURIComponent(
      this.bucket
    )}/${encodePath(path)}`;
  }

  private authHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return {
      Authorization: `Bearer ${this.serviceKey}`,
      apikey: this.serviceKey,
      ...extra,
    };
  }

  async save(
    path: string,
    data: Buffer,
    contentType?: string
  ): Promise<string> {
    // upsert=true so reprocessing a material with the same storagePath works
    const res = await fetch(this.objectUrl(path), {
      method: "POST",
      headers: this.authHeaders({
        "Content-Type": contentType ?? "application/octet-stream",
        "x-upsert": "true",
      }),
      body: new Uint8Array(data),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Supabase Storage save failed (${res.status}): ${text.slice(0, 400)}`
      );
    }

    // We return an internal logical path; downstream code uses `read()` to
    // fetch the bytes via this same provider, so the public URL isn't
    // strictly necessary here.
    return `supabase://${this.bucket}/${path}`;
  }

  async read(path: string): Promise<Buffer> {
    const res = await fetch(this.objectUrl(path), {
      method: "GET",
      headers: this.authHeaders(),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Supabase Storage read failed (${res.status}): ${text.slice(0, 400)}`
      );
    }

    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  async delete(path: string): Promise<void> {
    const res = await fetch(this.objectUrl(path), {
      method: "DELETE",
      headers: this.authHeaders(),
    });

    // 404 is fine (already gone); anything else we log but don't throw.
    if (!res.ok && res.status !== 404) {
      const text = await res.text().catch(() => "");
      logger.warn("Supabase Storage delete returned non-ok", {
        status: res.status,
        message: text.slice(0, 200),
      });
    }
  }

  async getSignedUrl(path: string, expiresInSeconds = 3600): Promise<string> {
    // POST /storage/v1/object/sign/{bucket}/{path} with { expiresIn }
    const url = `${this.baseUrl}/storage/v1/object/sign/${encodeURIComponent(
      this.bucket
    )}/${encodePath(path)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: this.authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ expiresIn: expiresInSeconds }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Supabase Storage getSignedUrl failed (${res.status}): ${text.slice(0, 400)}`
      );
    }

    const json = (await res.json()) as { signedURL?: string; signedUrl?: string };
    const relative = json.signedURL ?? json.signedUrl;
    if (!relative) {
      throw new Error("Supabase Storage getSignedUrl returned no signedURL");
    }
    // The API returns a path like "/object/sign/bucket/path?token=...". Join
    // it with baseUrl/storage/v1 to form the absolute URL.
    return `${this.baseUrl}/storage/v1${relative.startsWith("/") ? "" : "/"}${relative}`;
  }

  /**
   * Ask Supabase Storage for a one-time signed upload URL so the browser can
   * PUT the file bytes directly to Supabase, bypassing Vercel's 4.5 MB
   * serverless request body limit.
   *
   * Supabase REST call:
   *   POST /storage/v1/object/upload/sign/{bucket}/{path}
   *
   * Response: { url: "/object/upload/sign/{bucket}/{path}?token=..." }
   *
   * The client then uploads with:
   *   PUT {baseUrl}/storage/v1{relativeUrl}
   *   Headers: x-upsert: true, Content-Type: <mime>
   */
  async createSignedUploadUrl(
    path: string,
    contentType?: string
  ): Promise<SignedUploadTicket | null> {
    const endpoint = `${this.baseUrl}/storage/v1/object/upload/sign/${encodeURIComponent(
      this.bucket
    )}/${encodePath(path)}`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: this.authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Supabase Storage createSignedUploadUrl failed (${res.status}): ${text.slice(0, 400)}`
      );
    }

    const json = (await res.json()) as {
      url?: string;
      signedURL?: string;
      token?: string;
    };
    const relative = json.url ?? json.signedURL;
    if (!relative) {
      throw new Error(
        "Supabase Storage createSignedUploadUrl returned no url field"
      );
    }

    // Absolute URL the browser will PUT to. Supabase returns a path that
    // already includes `?token=…`, so we just prefix with baseUrl + /storage/v1.
    const absoluteUrl = `${this.baseUrl}/storage/v1${
      relative.startsWith("/") ? "" : "/"
    }${relative}`;

    return {
      method: "PUT",
      url: absoluteUrl,
      headers: {
        "x-upsert": "true",
        ...(contentType ? { "Content-Type": contentType } : {}),
      },
      token: json.token,
    };
  }

  async exists(path: string): Promise<boolean> {
    // HEAD on the standard object endpoint returns 200 if the object exists
    // and 404 if it doesn't — no body transferred. Supabase Storage's REST
    // layer is a thin proxy over Postgres metadata so this is cheap.
    const res = await fetch(this.objectUrl(path), {
      method: "HEAD",
      headers: this.authHeaders(),
    });
    return res.ok;
  }
}

/**
 * Encode each path segment for a URL while preserving the "/" separator.
 * Supabase Storage treats the path after the bucket as a folder tree, so
 * we percent-encode each segment individually rather than the whole thing.
 */
function encodePath(path: string): string {
  return path
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

let cachedProvider: StorageProvider | null = null;

/**
 * Read an env var, trimming surrounding whitespace/newlines. Vercel's
 * `vercel env add` via stdin can leave a trailing "\n" when the caller
 * pipes with `echo`, which silently breaks `===` comparisons. Always go
 * through this helper when reading env values that will be compared to
 * a literal.
 */
function envTrim(name: string): string | undefined {
  const raw = process.env[name];
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function getStorage(): StorageProvider {
  if (cachedProvider) return cachedProvider;

  const provider = (envTrim("STORAGE_PROVIDER") ?? "local").toLowerCase();

  if (provider === "gcs") {
    const bucket = envTrim("GCS_BUCKET");
    if (!bucket) {
      logger.warn("GCS_BUCKET not set, falling back to local storage");
      cachedProvider = new LocalStorageProvider();
    } else {
      cachedProvider = new GCSStorageProvider(bucket, envTrim("GCS_PROJECT_ID"));
    }
  } else if (provider === "supabase") {
    const url = envTrim("SUPABASE_URL");
    const key = envTrim("SUPABASE_SERVICE_ROLE_KEY");
    const bucket = envTrim("SUPABASE_STORAGE_BUCKET") ?? "materials";
    if (!url || !key) {
      logger.warn(
        "STORAGE_PROVIDER=supabase but SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY not set — falling back to local storage. Uploads will fail on Vercel.",
        { hasUrl: !!url, hasKey: !!key }
      );
      cachedProvider = new LocalStorageProvider();
    } else {
      cachedProvider = new SupabaseStorageProvider(url, key, bucket);
    }
  } else {
    cachedProvider = new LocalStorageProvider();
  }

  return cachedProvider;
}
