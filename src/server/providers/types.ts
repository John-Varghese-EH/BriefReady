import { BriefExtraction } from "@/domain/schemas";

export type ProviderId = "gemini" | "groq" | "openrouter";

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
      if (
        err instanceof ProviderError &&
        err.kind === "rpm" &&
        attempt < maxRetries
      ) {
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
