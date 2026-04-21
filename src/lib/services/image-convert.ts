import { logger } from "@/lib/logger";

// ── Image pre-processing for AI vision ──────────────────────────────────
//
// Vision models (Claude, GPT-4o, Gemini) don't accept HEIC — iPhone's
// default photo format. If a student uploads HEIC, we must convert to JPEG
// before sending. We try the `heic-convert` npm package (pure JS, no native
// binary); if it's not installed the conversion throws and the caller
// gracefully gives up on AI grading for that response. The professor still
// sees the raw photo in the grading UI.

const HEIC_MIMES = new Set(["image/heic", "image/heif"]);

export function isHeic(mimeType: string): boolean {
  return HEIC_MIMES.has(mimeType.toLowerCase());
}

/**
 * Convert HEIC bytes to JPEG. Returns `{ mimeType: "image/jpeg", buffer }`
 * on success. Throws if `heic-convert` is not installed — the vision
 * grader catches this and leaves the response ungraded.
 */
export async function heicToJpeg(
  heicBytes: Buffer
): Promise<{ mimeType: string; buffer: Buffer }> {
  try {
    // Dynamic import so the app doesn't crash at boot when heic-convert
    // is absent (it's an optional dep for iPhone photo support). The
    // package ships without TS types, so we cast the module shape here.
    const mod = (await import(
      /* webpackIgnore: true */ "heic-convert"
    )) as unknown as {
      default?: (opts: { buffer: Buffer; format: "JPEG"; quality?: number }) => Promise<Buffer | ArrayBuffer>;
    };
    const convert = mod.default;
    if (typeof convert !== "function") {
      throw new Error("heic-convert is installed but exports nothing usable");
    }
    const out = await convert({ buffer: heicBytes, format: "JPEG", quality: 0.85 });
    const buffer = Buffer.isBuffer(out) ? out : Buffer.from(out);
    return { mimeType: "image/jpeg", buffer };
  } catch (err) {
    logger.warn("HEIC conversion failed — skip AI grading for this photo", {
      error: err instanceof Error ? err.message : String(err),
    });
    throw new Error(
      "HEIC conversion unavailable. Install `heic-convert` (npm i heic-convert) or ask the student to re-upload as JPEG."
    );
  }
}

/** Normalize any supported upload into a vision-ready `{mimeType, base64Data}`.
 *  No-op for image/jpeg|png|webp. HEIC → JPEG via `heicToJpeg`. */
export async function prepareImageForAI(
  mimeType: string,
  bytes: Buffer
): Promise<{ mimeType: string; base64Data: string }> {
  let outMime = mimeType.toLowerCase();
  let outBytes = bytes;

  if (isHeic(outMime)) {
    const converted = await heicToJpeg(bytes);
    outMime = converted.mimeType;
    outBytes = converted.buffer;
  }

  // Vision models only support a narrow set of mimes; normalize jpg→jpeg.
  if (outMime === "image/jpg") outMime = "image/jpeg";

  return {
    mimeType: outMime,
    base64Data: outBytes.toString("base64"),
  };
}
