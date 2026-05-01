"use client";

/**
 * UX Wave 6 — Media (camera + mic) permission helpers.
 *
 * Centralizes the call to `navigator.mediaDevices.getUserMedia` so
 * we (a) never call it from multiple places with diverging error
 * handling, and (b) thread the result back into User.preferences so
 * the consent state survives reload + cross-device sync.
 *
 * The actual capture surfaces (W3 vision + future Phase 10 voice)
 * import these helpers — never call getUserMedia directly. This is
 * the single audit point.
 */

export type MediaConsentState = "unset" | "granted" | "denied";

export interface MediaPermissionResult {
  state: MediaConsentState;
  /** When granted, the underlying MediaStream so callers can tee from it. */
  stream?: MediaStream;
  errorReason?: "denied" | "no-device" | "blocked" | "unsupported" | "unknown";
}

export async function requestMicrophone(): Promise<MediaPermissionResult> {
  return requestMedia({ audio: true, video: false });
}

export async function requestCamera(): Promise<MediaPermissionResult> {
  return requestMedia({ audio: false, video: { facingMode: "environment" } });
}

async function requestMedia(constraints: MediaStreamConstraints): Promise<MediaPermissionResult> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return { state: "denied", errorReason: "unsupported" };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    return { state: "granted", stream };
  } catch (err) {
    const name = (err as { name?: string } | null)?.name ?? "";
    const reason: MediaPermissionResult["errorReason"] =
      name === "NotAllowedError"
        ? "denied"
        : name === "NotFoundError"
          ? "no-device"
          : name === "SecurityError"
            ? "blocked"
            : "unknown";
    return { state: "denied", errorReason: reason };
  }
}

/** Releases all tracks on a MediaStream — call when capture is done. */
export function releaseStream(stream?: MediaStream): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      /* ignore */
    }
  }
}

/** Best-effort permission state read without prompting. Returns
 * "unset" on browsers that don't support permissions API for camera/mic. */
export async function queryMediaPermission(
  kind: "microphone" | "camera",
): Promise<MediaConsentState> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return "unset";
  }
  try {
    const result = await navigator.permissions.query({
      name: kind as PermissionName,
    });
    if (result.state === "granted") return "granted";
    if (result.state === "denied") return "denied";
    return "unset";
  } catch {
    return "unset";
  }
}
