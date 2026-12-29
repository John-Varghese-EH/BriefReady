import { ProviderError, type RateLimitKind } from "./providers/types";

export interface RateLimitMeta {
  retryAfterSec?: number;
  resetEpochSec?: number;
}

export class RateLimitRpmError extends ProviderError {
  readonly retryAfterSec: number;

  constructor(message: string, retryAfterSec = 30) {
    const safeSec =
      Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? Math.ceil(retryAfterSec)
        : 30;
    super(message, 429, "rpm", safeSec * 1000);
    this.name = "RateLimitRpmError";
    this.retryAfterSec = safeSec;
  }
}

export class RateLimitRpdError extends ProviderError {
  readonly resetEpochSec: number;

  constructor(message: string, resetEpochSec?: number) {
    const fallbackReset = nextUtcMidnightEpochSec();
    const safeReset =
      typeof resetEpochSec === "number" &&
      Number.isFinite(resetEpochSec) &&
      resetEpochSec > Math.floor(Date.now() / 1000)
        ? Math.floor(resetEpochSec)
        : fallbackReset;
    super(message, 429, "rpd");
    this.name = "RateLimitRpdError";
    this.resetEpochSec = safeReset;
  }
}

export class ServerOrTimeoutError extends ProviderError {
  constructor(message: string, status = 503) {
    super(message, status, "network");
    this.name = "ServerOrTimeoutError";
  }
}

export class SchemaValidationError extends ProviderError {
  readonly issues: string[];
  readonly rawOutput?: string;

  constructor(
    message: string,
    issues: string[] = [],
    rawOutput?: string
  ) {
    super(message, 502, "bad_request");
    this.name = "SchemaValidationError";
    this.issues = issues;
    this.rawOutput = rawOutput;
  }
}

export class ClientOrPolicyError extends ProviderError {
  constructor(message: string, status = 400, kind: RateLimitKind = "auth") {
    super(message, status, kind);
    this.name = "ClientOrPolicyError";
  }
}

export function nextUtcMidnightEpochSec(nowMs = Date.now()): number {
  const now = new Date(nowMs);
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    5
  );
  return Math.floor(nextMidnight / 1000);
}

export function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "Unknown error");
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED]")
    .replace(/pt_live_[0-9A-Za-z._-]+/gi, "[REDACTED]")
    .replace(/gsk_[0-9A-Za-z_-]{10,}/g, "[REDACTED]")
    .replace(/sk-[0-9A-Za-z._-]{10,}/g, "[REDACTED]")
    .replace(/\?[^\s"'<>]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 260);
}

export function parseRetryAfterSec(
  headers?: Headers | null,
  bodyText = ""
): number {
  const headerVal = headers?.get("retry-after")?.trim();
  if (headerVal) {
    const asNumber = Number(headerVal);
    if (Number.isFinite(asNumber) && asNumber > 0) {
      return Math.ceil(asNumber);
    }
    const asDateMs = Date.parse(headerVal);
    if (Number.isFinite(asDateMs)) {
      const diffSec = Math.ceil((asDateMs - Date.now()) / 1000);
      if (diffSec > 0) return diffSec;
    }
  }

  const groqReset = parseDurationSec(
    headers?.get("x-ratelimit-reset-requests") ||
      headers?.get("x-ratelimit-reset-tokens")
  );
  if (groqReset && groqReset > 0) {
    return groqReset;
  }

  const retryMatch = /retry(?:ing)?\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*s/i.exec(
    bodyText
  );
  if (retryMatch) {
    const parsed = Number(retryMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.ceil(parsed);
    }
  }

  return 30;
}

export function parseDurationSec(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Math.ceil(Number(trimmed));
  }
  let total = 0;
  let matched = false;
  const re = /(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(trimmed)) !== null) {
    matched = true;
    const val = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit === "ms") total += val / 1000;
    else if (unit === "s") total += val;
    else if (unit === "m") total += val * 60;
    else if (unit === "h") total += val * 3600;
    else if (unit === "d") total += val * 86400;
  }
  return matched && total > 0 ? Math.ceil(total) : null;
}

export function isDailyQuotaExhausted(
  bodyText: string,
  headers?: Headers | null
): boolean {
  const lower = bodyText.toLowerCase();
  if (
    lower.includes("perday") ||
    lower.includes("per day") ||
    lower.includes("per-day") ||
    lower.includes("daily quota") ||
    lower.includes("rpd")
  ) {
    return true;
  }
  const remainingReq = headers?.get("x-ratelimit-remaining-requests")?.trim();
  if (remainingReq === "0") {
    const resetRaw = headers?.get("x-ratelimit-reset-requests");
    const resetSec = parseDurationSec(resetRaw);
    if (!resetSec || resetSec >= 300) {
      return true;
    }
  }
  return false;
}

export function classifyUpstreamFailure(options: {
  provider: string;
  status?: number;
  bodyText?: string;
  headers?: Headers | null;
  err?: unknown;
}): ProviderError {
  const provider = options.provider;
  const status = options.status ?? 0;
  const bodyText = options.bodyText ?? "";
  const safeBody = sanitizeErrorMessage(bodyText || options.err || "");
  const lower = safeBody.toLowerCase();

  if (options.err instanceof Error) {
    if (
      options.err.name === "AbortError" ||
      options.err.name === "TimeoutError" ||
      lower.includes("timed out") ||
      lower.includes("timeout") ||
      lower.includes("econnreset") ||
      lower.includes("fetch failed")
    ) {
      return new ServerOrTimeoutError(
        `${provider} request timed out or lost connection.`,
        504
      );
    }
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated")
  ) {
    return new ClientOrPolicyError(
      `${provider} API key was rejected or lacks permission.`,
      status === 403 ? 403 : 401,
      "auth"
    );
  }

  if (status === 429 || lower.includes("resource_exhausted") || lower.includes("quota")) {
    if (isDailyQuotaExhausted(bodyText || safeBody, options.headers)) {
      return new RateLimitRpdError(
        `${provider} daily quota exhausted.`,
        nextUtcMidnightEpochSec()
      );
    }
    const retryAfterSec = parseRetryAfterSec(options.headers, bodyText || safeBody);
    return new RateLimitRpmError(
      `${provider} rate limit reached (retry in ${retryAfterSec}s).`,
      retryAfterSec
    );
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 529 ||
    lower.includes("overloaded") ||
    lower.includes("unavailable")
  ) {
    return new ServerOrTimeoutError(
      `${provider} is temporarily unavailable (HTTP ${status || 503}).`,
      status || 503
    );
  }

  if (status === 400 || status === 404 || status === 422) {
    return new ClientOrPolicyError(
      `${provider} rejected the request (HTTP ${status}).`,
      status,
      "bad_request"
    );
  }

  return new ServerOrTimeoutError(
    `${provider} request failed${status ? ` (HTTP ${status})` : ""}.`,
    status || 502
  );
}
