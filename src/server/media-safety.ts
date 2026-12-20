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
  "video/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/ogg",
  "application/ogg",
  "audio/opus",
  "audio/webm",
  "audio/flac",
  "audio/x-flac",
  "video/webm",
]);

export const ALLOWED_AUDIO_EXTENSIONS = new Set([
  "mp3",
  "wav",
  "m4a",
  "ogg",
  "opus",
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
  const normalizedMime = mimeType.split(";")[0].trim().toLowerCase();

  switch (normalizedMime) {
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

export type AudioFormat = "mp3" | "wav" | "ogg" | "flac" | "webm" | "mp4";

const EXT_TO_AUDIO_FORMAT: Record<string, AudioFormat> = {
  mp3: "mp3",
  wav: "wav",
  ogg: "ogg",
  opus: "ogg",
  flac: "flac",
  webm: "webm",
  m4a: "mp4",
  mp4: "mp4",
};

const MIME_TO_AUDIO_FORMAT: Record<string, AudioFormat> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/ogg": "ogg",
  "application/ogg": "ogg",
  "audio/opus": "ogg",
  "audio/flac": "flac",
  "audio/x-flac": "flac",
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/mp4": "mp4",
  "video/mp4": "mp4",
  "audio/x-m4a": "mp4",
  "audio/m4a": "mp4",
};

const FORMAT_DEFAULT_EXT: Record<AudioFormat, string> = {
  mp3: "mp3",
  wav: "wav",
  ogg: "ogg",
  flac: "flac",
  webm: "webm",
  mp4: "m4a",
};

export function resolveSafeAudioFilename(
  originalName: string,
  detectedFormat: AudioFormat
): string {
  const cleaned = originalName.trim().replace(/^.*[/\\]/, "");
  const ext = cleaned.includes(".")
    ? cleaned.split(".").pop()?.trim().toLowerCase() ?? ""
    : "";
  if (ext && EXT_TO_AUDIO_FORMAT[ext] === detectedFormat) {
    return cleaned;
  }
  return `voice-note.${FORMAT_DEFAULT_EXT[detectedFormat]}`;
}

export function detectAudioFormatFromBytes(bytes: Uint8Array): AudioFormat | null {
  if (bytes.length < 4) return null;

  const isId3Mp3 =
    bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
  const isMpegFrameSync =
    bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  if (isId3Mp3 || isMpegFrameSync) return "mp3";

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  ) {
    return "wav";
  }

  if (
    bytes[0] === 0x4f &&
    bytes[1] === 0x67 &&
    bytes[2] === 0x67 &&
    bytes[3] === 0x53
  ) {
    return "ogg";
  }

  if (
    bytes[0] === 0x66 &&
    bytes[1] === 0x4c &&
    bytes[2] === 0x61 &&
    bytes[3] === 0x43
  ) {
    return "flac";
  }

  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "webm";
  }

  if (
    bytes.length >= 8 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return "mp4";
  }

  return null;
}

/**
 * Requires filename extension (when present), MIME type (when present and non-generic),
 * and detected file magic bytes to all identify the exact same audio format.
 */
export function isValidAudioMagicBytes(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string
): boolean {
  const detected = detectAudioFormatFromBytes(bytes);
  if (!detected) return false;

  const normalizedMime = mimeType.split(";")[0].trim().toLowerCase();
  const ext = fileName.includes(".")
    ? fileName.split(".").pop()?.trim().toLowerCase() ?? ""
    : "";

  const extFormat = ext ? EXT_TO_AUDIO_FORMAT[ext] ?? null : null;
  if (ext && !extFormat) {
    return false;
  }

  const isGenericMime =
    !normalizedMime || normalizedMime === "application/octet-stream";
  const mimeFormat = isGenericMime
    ? null
    : MIME_TO_AUDIO_FORMAT[normalizedMime] ?? null;

  if (!isGenericMime && !mimeFormat) {
    return false;
  }

  if (extFormat && extFormat !== detected) {
    return false;
  }
  if (mimeFormat && mimeFormat !== detected) {
    return false;
  }

  // Require at least one explicit valid format indicator (MIME or extension) matching bytes
  return Boolean(extFormat || mimeFormat);
}

export function isAllowedAudioUpload(
  fileName: string,
  mimeType: string
): boolean {
  const normalizedMime = mimeType.split(";")[0].trim().toLowerCase();
  const ext = fileName.includes(".")
    ? fileName.split(".").pop()?.trim().toLowerCase() ?? ""
    : "";

  const extFormat = ext ? EXT_TO_AUDIO_FORMAT[ext] ?? null : null;
  if (ext && !extFormat) {
    return false;
  }

  const isGenericMime =
    !normalizedMime || normalizedMime === "application/octet-stream";
  if (isGenericMime) {
    return Boolean(extFormat);
  }

  const mimeFormat = MIME_TO_AUDIO_FORMAT[normalizedMime] ?? null;
  if (!mimeFormat) {
    return false;
  }

  // When both extension and specific MIME are present, they must agree
  if (extFormat && extFormat !== mimeFormat) {
    return false;
  }
  return true;
}
