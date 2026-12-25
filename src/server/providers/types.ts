import { BriefExtraction, BriefExtractionSchema } from "@/domain/schemas";
import { THINKING_LEVELS, type ThinkingLevel } from "@/domain/preferences";

export type ProviderId = "gemini" | "adaption" | "groq" | "openrouter" | "openai";

export function parseProviderId(raw: string | null | undefined): ProviderId {
  const normalized = raw?.trim().toLowerCase();
  if (
    normalized === "adaption" ||
    normalized === "groq" ||
    normalized === "openrouter" ||
    normalized === "openai"
  ) {
    return normalized;
  }
  return "gemini";
}

export function parseThinkingLevel(
  raw: string | null | undefined
): ThinkingLevel | null {
  const normalized = raw?.trim().toLowerCase();
  return THINKING_LEVELS.find((level) => level === normalized) ?? null;
}

export function sanitizeHeaderApiKey(rawKey: string | null | undefined): string {
  const cleaned = (rawKey ?? "")
    .trim()
    .replace(/^["'\u201C\u201D\u2018\u2019]+|["'\u201C\u201D\u2018\u2019]+$/g, "")
    .trim()
    .slice(0, 512);
  // HTTP Authorization headers must contain printable ASCII only (no control chars or non-ISO-8859-1)
  if (!cleaned || /[^\x21-\x7E]/.test(cleaned)) {
    return "";
  }
  return cleaned;
}

export function hasInvalidApiKeyChars(rawKey: string | null | undefined): boolean {
  const cleaned = (rawKey ?? "")
    .trim()
    .replace(/^["'\u201C\u201D\u2018\u2019]+|["'\u201C\u201D\u2018\u2019]+$/g, "")
    .trim();
  return cleaned.length > 0 && /[^\x21-\x7E]/.test(cleaned);
}

export function parseExtractionJson(
  rawText: string,
  providerName: string
): BriefExtraction {
  const stripped = rawText
    .trim()
    // Strip reasoning tags emitted by models like qwen3.8 or OpenRouter reasoning models
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (candidate: string): BriefExtraction | null => {
    try {
      const parsed = JSON.parse(candidate);
      return BriefExtractionSchema.parse(parsed);
    } catch {
      return null;
    }
  };

  const direct = tryParse(stripped);
  if (direct) return direct;

  // Fallback: extract outermost JSON object when model wraps JSON in prose
  const firstBrace = stripped.indexOf("{");
  const lastBrace = stripped.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const extracted = tryParse(stripped.slice(firstBrace, lastBrace + 1));
    if (extracted) return extracted;
  }

  throw new ProviderError(
    `${providerName} returned an invalid structured response.`,
    502,
    "bad_request"
  );
}

export type RateLimitKind = "rpm" | "tpm" | "rpd" | "auth" | "bad_request" | "network";

export class ProviderError extends Error {
  readonly status: number;
  readonly kind: RateLimitKind;
  readonly retryAfterMs?: number;

  constructor(
    message: string,
    status: number,
    kind: RateLimitKind,
    retryAfterMs?: number
  ) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
    this.kind = kind;
    this.retryAfterMs = retryAfterMs;
  }
}

export interface ProviderResult {
  extraction: BriefExtraction;
  providerLabel: string;
}

export function classifyRateLimitKind(
  status: number,
  bodyText: string
): RateLimitKind {
  if (status === 401 || status === 403) return "auth";
  if (status === 400 || status === 422) return "bad_request";
  if (status === 429) {
    const lower = bodyText.toLowerCase();
    if (lower.includes("rpd") || lower.includes("per day") || lower.includes("daily")) {
      return "rpd";
    }
    if (lower.includes("tpm") || lower.includes("tokens per minute")) {
      return "tpm";
    }
    return "rpm";
  }
  return "network";
}

export async function withRpmBackoff<T>(
  fn: () => Promise<T>,
  maxRetries = 2
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const isRetryable =
        err instanceof ProviderError &&
        (err.kind === "rpm" || err.status === 503 || err.status === 502);
      if (isRetryable && attempt < maxRetries) {
        attempt += 1;
        const base = err.retryAfterMs ?? 500 * 2 ** (attempt - 1);
        const jitter = Math.floor(Math.random() * 250);
        const delay = Math.min(2500, base + jitter);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      throw err;
    }
  }
}
