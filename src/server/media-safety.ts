export const ALLOWED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export const ALLOWED_AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/ogg",
  "audio/webm",
  "audio/flac",
  "video/webm",
]);

export const ALLOWED_AUDIO_EXTENSIONS = new Set([
  "mp3",
  "wav",
  "m4a",
  "ogg",
  "webm",
  "flac",
  "mp4",
]);

/**
 * Verifies image file magic bytes against declared MIME type so spoofed
 * payloads (such as HTML/SVG or executables renamed to .png) are rejected.
 */
export function isValidImageMagicBytes(
  bytes: Uint8Array,
  mimeType: string
): boolean {
  if (bytes.length < 12) return false;

  switch (mimeType) {
    case "image/png":
      return (
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );
    case "image/jpeg":
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/gif":
      return (
        bytes[0] === 0x47 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x38 &&
        (bytes[4] === 0x37 || bytes[4] === 0x39) &&
        bytes[5] === 0x61
      );
    case "image/webp":
      return (
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    default:
      return false;
  }
}

export function isAllowedAudioUpload(
  fileName: string,
  mimeType: string
): boolean {
  const normalizedMime = mimeType.split(";")[0].trim().toLowerCase();
  const ext = fileName.split(".").pop()?.trim().toLowerCase() ?? "";

  if (normalizedMime && ALLOWED_AUDIO_MIMES.has(normalizedMime)) {
    return true;
  }
  if (!normalizedMime || normalizedMime === "application/octet-stream") {
    return ALLOWED_AUDIO_EXTENSIONS.has(ext);
  }
  return false;
}
