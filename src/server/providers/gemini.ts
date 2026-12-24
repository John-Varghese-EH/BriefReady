import { GoogleGenAI } from "@google/genai";
import { getBriefExtractionJsonSchema } from "@/domain/schemas";
import {
  supportsThinkingLevel,
  type ScopeProfile,
  type ThinkingLevel,
} from "@/domain/preferences";
import { buildStage1AnchorSummary } from "@/domain/scanner";
import {
  buildSystemInstruction,
  generateUntrustedDelimiter,
  wrapUntrustedClientMessage,
} from "../prompt";
import {
  ProviderError,
  ProviderResult,
  type RateLimitKind,
  classifyRateLimitKind,
  parseExtractionJson,
  sanitizeHeaderApiKey,
  withRpmBackoff,
} from "./types";

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen" as const;

export const ALLOWED_GEMINI_MODELS = [
  "gemini-4-hydrogen",
  "gemini-helium",
  "gemini-4-neon",
  "gemini-4-carbon",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;

export type GeminiModel = (typeof ALLOWED_GEMINI_MODELS)[number];

const MODEL_DISPLAY_NAMES: Record<GeminiModel, string> = {
  "gemini-4-hydrogen": "Gemini 4 Hydrogen",
  "gemini-helium": "Gemini Helium",
  "gemini-4-neon": "Gemini 4 Neon",
  "gemini-4-carbon": "Gemini 4 Carbon",
  "gemini-3.8-flash": "Gemini 3.8 Flash",
  "gemini-3.5-flash-lite": "Gemini 3.5 Flash-Lite",
  "gemini-3.1-flash-lite": "Gemini 3.1 Flash-Lite",
};

// Free-tier models only (excludes paid-only gemini-4-carbon and gemini-4-neon).
// Fastest Flash-Lite models follow the primary model for immediate failover under load.
export const TRIAL_GEMINI_FALLBACK_MODELS: readonly GeminiModel[] = [
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-helium",
  "gemini-3.8-flash",
] as const;

export function getGeminiDisplayName(model: string): string {
  return (MODEL_DISPLAY_NAMES as Record<string, string>)[model] ?? model;
}

const VALID_GEMINI_MODEL_ID = /^[a-z0-9][a-z0-9._-]{1,127}$/i;

export function resolveByokGeminiModel(requested?: string | null): string {
  const cleaned = requested?.trim().replace(/^models\//i, "") ?? "";
  if (cleaned && VALID_GEMINI_MODEL_ID.test(cleaned)) {
    return cleaned;
  }
  return DEFAULT_GEMINI_MODEL;
}

export interface GeminiModelAttempt {
  model: GeminiModel;
  label: string;
  status: number;
  kind: RateLimitKind;
  reason: string;
}

export interface GeminiFallbackResult extends ProviderResult {
  model: GeminiModel;
  attemptedModels: GeminiModel[];
  failedAttempts: GeminiModelAttempt[];
  failoverNote: string | null;
}

function sanitizeUpstreamDetail(raw: string): string {
  const cleaned = raw
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[redacted]")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 90 ? `${cleaned.slice(0, 87)}...` : cleaned;
}

function summarizeShortReason(
  status: number,
  kind: RateLimitKind,
  rawDetail?: string
): string {
  const lower = (rawDetail ?? "").toLowerCase();
  if (kind === "rpd" || lower.includes("per day") || lower.includes("daily quota")) {
    return "daily free-tier quota reached";
  }
  if (kind === "tpm" || lower.includes("tokens per minute")) {
    return "token-per-minute limit reached";
  }
  if (kind === "rpm" || status === 429 || lower.includes("resource_exhausted") || lower.includes("quota")) {
    return "per-minute rate limit reached";
  }
  if (
    status === 503 ||
    status === 502 ||
    lower.includes("overloaded") ||
    lower.includes("high demand") ||
    lower.includes("unavailable")
  ) {
    return "high traffic / temporarily overloaded";
  }
  if (status === 504 || lower.includes("timed out") || lower.includes("timeout")) {
    return "timed out waiting for response";
  }
  if (status === 404 || lower.includes("not found") || lower.includes("not supported")) {
    return "not available on this free-tier key";
  }
  if (kind === "auth") {
    return "invalid or unauthorized API key";
  }
  if (kind === "bad_request" || lower.includes("invalid structured")) {
    return "returned an incomplete response";
  }
  if (rawDetail) {
    const safe = sanitizeUpstreamDetail(rawDetail);
    if (safe) return `HTTP ${status}: ${safe}`;
  }
  return `unavailable (HTTP ${status})`;
}

function buildFailoverNote(
  selectedModel: GeminiModel,
  failedAttempts: GeminiModelAttempt[]
): string | null {
  if (failedAttempts.length === 0) return null;
  const selectedLabel = MODEL_DISPLAY_NAMES[selectedModel];
  if (failedAttempts.length === 1) {
    const first = failedAttempts[0];
    return `Switched automatically from ${first.label} (${first.reason}) to ${selectedLabel}.`;
  }
  const summary = failedAttempts
    .map((a) => `${a.label}: ${a.reason}`)
    .join("; ");
  return `Switched automatically to ${selectedLabel} after earlier models were busy (${summary}).`;
}

function buildAllFailedMessage(failedAttempts: GeminiModelAttempt[]): string {
  if (failedAttempts.length === 0) {
    return "No free trial Gemini models were available right now.";
  }

  const allRateLimited = failedAttempts.every(
    (a) => a.status === 429 || a.kind === "rpd" || a.kind === "rpm" || a.kind === "tpm"
  );
  if (allRateLimited) {
    const anyDaily = failedAttempts.some((a) => a.kind === "rpd");
    return anyDaily
      ? "All free trial Gemini models hit usage or daily quota limits. Wait a moment or add your own API key in Settings."
      : "All free trial Gemini models hit high-usage rate limits right now. Retry shortly or add your own API key in Settings.";
  }

  const allOverloaded = failedAttempts.every(
    (a) => a.status === 503 || a.status === 502 || a.status === 504
  );
  if (allOverloaded) {
    return "Free trial Gemini models are experiencing high traffic or timing out right now. Retry in a moment or add your own API key in Settings -> AI & Keys for faster, dedicated access.";
  }

  const detail = failedAttempts
    .map((a) => `${a.label} (${a.reason})`)
    .join(", ");
  return `Free trial Gemini models could not complete this request right now (${detail}). This is usually temporary high traffic or a free-tier limit. Add your own free API key in Settings -> AI & Keys for dedicated access.`;
}

export function resolveGeminiModel(requested?: string | null): GeminiModel {
  const trimmed = requested?.trim();
  if (
    trimmed &&
    (ALLOWED_GEMINI_MODELS as readonly string[]).includes(trimmed)
  ) {
    return trimmed as GeminiModel;
  }
  return DEFAULT_GEMINI_MODEL;
}

export function sanitizeApiKey(rawKey: string): string {
  return sanitizeHeaderApiKey(rawKey);
}

export function extractGeminiStatusCode(err: unknown): number {
  if (err && typeof err === "object") {
    const rec = err as Record<string, unknown>;
    if (typeof rec.status === "number") return rec.status;
    if (typeof rec.code === "number") return rec.code;
    if (rec.error && typeof rec.error === "object") {
      const nested = rec.error as Record<string, unknown>;
      if (typeof nested.code === "number") return nested.code;
      if (typeof nested.status === "number") return nested.status;
    }
  }
  if (err instanceof Error) {
    const match = /\b(400|401|403|404|429|500|502|503)\b/.exec(err.message);
    if (match) return Number(match[1]);
  }
  return 500;
}

export function classifyGeminiError(
  err: unknown,
  model: string
): {
  status: number;
  kind: RateLimitKind;
  userMessage: string;
} {
  const status = extractGeminiStatusCode(err);
  const rawMessage = err instanceof Error ? err.message : String(err ?? "");
  const lower = rawMessage.toLowerCase();
  const displayName = getGeminiDisplayName(model);

  // Google Gemini API commonly returns HTTP 400 with API_KEY_INVALID for bad keys
  const isInvalidKey =
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    lower.includes("permission_denied") ||
    lower.includes("permission denied") ||
    lower.includes("unauthenticated");

  if (isInvalidKey) {
    return {
      status: status === 500 ? 401 : status,
      kind: "auth",
      userMessage:
        "Invalid or unauthorized Gemini API key. Verify your key at aistudio.google.com/apikey.",
    };
  }

  if (
    status === 404 ||
    lower.includes("not found") ||
    lower.includes("not_found") ||
    lower.includes("is not supported")
  ) {
    return {
      status: 404,
      kind: "network",
      userMessage: `Model "${model}" is not enabled for this API key. Switch to ${DEFAULT_GEMINI_MODEL} and retry.`,
    };
  }

  if (status === 429 || lower.includes("resource_exhausted") || lower.includes("quota")) {
    const kind = classifyRateLimitKind(429, rawMessage);
    const detail = sanitizeUpstreamDetail(rawMessage);
    return {
      status: 429,
      kind,
      userMessage:
        kind === "rpd"
          ? `Key is valid, but daily Gemini quota is exhausted (RPD) for ${displayName}.`
          : kind === "tpm"
            ? `Key is valid, but token-per-minute limit was reached (TPM) for ${displayName}.`
            : `Key is valid, but Gemini rate limit was reached (HTTP 429) for ${displayName}.${detail ? ` (${detail})` : ""}`,
    };
  }

  if (
    (err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError")) ||
    lower.includes("timed out") ||
    lower.includes("timeout")
  ) {
    return {
      status: 504,
      kind: "network",
      userMessage: `Gemini request timed out with ${displayName}. Retry or switch to a faster model or lower thinking level in Settings.`,
    };
  }

  if (
    status === 503 ||
    status === 502 ||
    lower.includes("unavailable") ||
    lower.includes("overloaded") ||
    lower.includes("high demand")
  ) {
    return {
      status: 503,
      kind: "network",
      userMessage: `${displayName} is temporarily overloaded (HTTP 503). Retry in a moment or switch to Gemini 3.5 Flash-Lite.`,
    };
  }

  const safeDetail = sanitizeUpstreamDetail(rawMessage);
  return {
    status,
    kind: "network",
    userMessage: `Could not complete Gemini request with ${displayName} (HTTP ${status})${safeDetail ? `: ${safeDetail}` : ""}. Verify your key, model, and thinking level settings.`,
  };
}

export function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== "object") return "";
  const rec = interaction as {
    output_text?: unknown;
    outputs?: Array<{ type?: string; text?: unknown }>;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: unknown }>;
    }>;
  };

  if (typeof rec.output_text === "string" && rec.output_text.trim()) {
    return rec.output_text.trim();
  }

  if (Array.isArray(rec.outputs)) {
    const joined = rec.outputs
      .filter((item) => item?.type === "text" && typeof item.text === "string")
      .map((item) => item.text as string)
      .join("")
      .trim();
    if (joined) return joined;
  }

  if (Array.isArray(rec.steps)) {
    const parts: string[] = [];
    for (const step of rec.steps) {
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === "text" && typeof block.text === "string") {
            parts.push(block.text);
          }
        }
      }
    }
    const joined = parts.join("").trim();
    if (joined) return joined;
  }

  return "";
}

async function executeGeminiExtraction(
  clientMessage: string,
  cleanKey: string,
  model: string,
  scopeProfile?: ScopeProfile,
  thinkingLevel?: ThinkingLevel | null,
  timeoutMs = 25_000,
  allowCustomThinking = false
): Promise<ProviderResult> {
  const isKnownModel = (ALLOWED_GEMINI_MODELS as readonly string[]).includes(model);
  const thinkingLevelForModel =
    thinkingLevel &&
    (supportsThinkingLevel("gemini", model) || (allowCustomThinking && !isKnownModel))
      ? thinkingLevel
      : null;
  const displayName = getGeminiDisplayName(model);
  const client = new GoogleGenAI({
    apiKey: cleanKey,
    httpOptions: { timeout: timeoutMs },
  });
  const delimiter = generateUntrustedDelimiter();
  const anchorSummary = buildStage1AnchorSummary(clientMessage);
  const schema = getBriefExtractionJsonSchema();
  const prompt = wrapUntrustedClientMessage(clientMessage, delimiter);
  const systemInstruction = buildSystemInstruction(
    scopeProfile,
    delimiter,
    anchorSummary
  );

  try {
    const interaction = await client.interactions.create({
      model,
      store: false,
      system_instruction: systemInstruction,
      input: prompt,
      ...(thinkingLevelForModel
        ? { generation_config: { thinking_level: thinkingLevelForModel } }
        : {}),
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema,
      },
    });

    const rawText = extractInteractionText(interaction);
    if (!rawText) {
      throw new ProviderError(
        `${displayName} returned an empty response.`,
        502,
        "network"
      );
    }

    const extraction = parseExtractionJson(rawText, "Gemini");

    return {
      extraction,
      providerLabel: displayName,
    };
  } catch (err) {
    if (err instanceof ProviderError) throw err;
    const classified = classifyGeminiError(err, model);
    throw new ProviderError(
      classified.userMessage,
      classified.status,
      classified.kind
    );
  }
}

export async function runGeminiExtraction(
  clientMessage: string,
  apiKey: string,
  requestedModel?: string | null,
  scopeProfile?: ScopeProfile,
  thinkingLevel?: ThinkingLevel | null
): Promise<ProviderResult> {
  const model = resolveByokGeminiModel(requestedModel);
  const cleanKey = sanitizeApiKey(apiKey);
  if (!cleanKey) {
    throw new ProviderError(
      "Invalid or unauthorized Gemini API key. Verify your key at aistudio.google.com/apikey.",
      401,
      "auth"
    );
  }

  return withRpmBackoff(() =>
    executeGeminiExtraction(
      clientMessage,
      cleanKey,
      model,
      scopeProfile,
      thinkingLevel,
      25_000,
      true
    )
  );
}

export interface GeminiFallbackOptions {
  models?: readonly GeminiModel[];
  scopeProfile?: ScopeProfile;
  thinkingLevel?: ThinkingLevel | null;
  timeoutMs?: number;
  totalBudgetMs?: number;
  extractImpl?: (model: GeminiModel) => Promise<ProviderResult>;
}

export async function runGeminiExtractionWithFallback(
  clientMessage: string,
  apiKey: string,
  options: GeminiFallbackOptions = {}
): Promise<GeminiFallbackResult> {
  const cleanKey = sanitizeApiKey(apiKey);
  if (!cleanKey) {
    throw new ProviderError(
      "Server trial Gemini API key is missing or invalid.",
      401,
      "auth"
    );
  }

  const candidateList = Array.from(
    new Set(
      options.models && options.models.length > 0
        ? options.models
        : TRIAL_GEMINI_FALLBACK_MODELS
    )
  );
  const perModelTimeoutMs = options.timeoutMs ?? 10_000;
  const primaryTimeoutMs = Math.max(perModelTimeoutMs, 15_000);
  const totalBudgetMs = options.totalBudgetMs ?? 36_000;
  const deadlineMs = Date.now() + totalBudgetMs;
  const attemptedModels: GeminiModel[] = [];
  const failedAttempts: GeminiModelAttempt[] = [];
  let lastStatus = 503;
  let lastKind: RateLimitKind = "network";

  for (let i = 0; i < candidateList.length; i++) {
    const model = candidateList[i];
    const remainingMs = deadlineMs - Date.now();
    if (attemptedModels.length > 0 && remainingMs < 3_000) {
      break;
    }
    const targetTimeoutMs = i === 0 ? primaryTimeoutMs : perModelTimeoutMs;
    const callTimeoutMs = Math.max(
      3_000,
      Math.min(targetTimeoutMs, remainingMs)
    );
    attemptedModels.push(model);
    try {
      const result = options.extractImpl
        ? await options.extractImpl(model)
        : await executeGeminiExtraction(
            clientMessage,
            cleanKey,
            model,
            options.scopeProfile,
            options.thinkingLevel ?? "medium",
            callTimeoutMs
          );

      return {
        ...result,
        model,
        attemptedModels,
        failedAttempts,
        failoverNote: buildFailoverNote(model, failedAttempts),
      };
    } catch (err) {
      const classified =
        err instanceof ProviderError
          ? {
              status: err.status,
              kind: err.kind,
              rawDetail: err.message,
            }
          : (() => {
              const info = classifyGeminiError(err, model);
              const rawMsg = err instanceof Error ? err.message : String(err ?? "");
              return {
                status: info.status,
                kind: info.kind,
                rawDetail: rawMsg || info.userMessage,
              };
            })();

      // Never cycle through every model when the API key itself is invalid.
      if (classified.kind === "auth") {
        throw new ProviderError(
          "The trial Gemini API key is invalid or unauthorized. Add your own key in Settings -> AI & Keys or try again later.",
          classified.status === 500 ? 401 : classified.status,
          "auth"
        );
      }

      lastStatus = classified.status;
      lastKind = classified.kind;
      failedAttempts.push({
        model,
        label: MODEL_DISPLAY_NAMES[model],
        status: classified.status,
        kind: classified.kind,
        reason: summarizeShortReason(
          classified.status,
          classified.kind,
          classified.rawDetail
        ),
      });
    }
  }

  throw new ProviderError(
    buildAllFailedMessage(failedAttempts),
    lastStatus,
    lastKind
  );
}

export async function testGeminiConnection(
  apiKey: string,
  requestedModel?: string | null
): Promise<{ ok: boolean; message: string }> {
  const model = resolveByokGeminiModel(requestedModel);
  const displayName = getGeminiDisplayName(model);
  const cleanKey = sanitizeApiKey(apiKey);
  if (!cleanKey) {
    return { ok: false, message: "Please enter a valid Gemini API key first." };
  }

  const client = new GoogleGenAI({
    apiKey: cleanKey,
    httpOptions: { timeout: 10_000 },
  });
  try {
    const interaction = await client.interactions.create({
      model,
      store: false,
      input: 'Reply with {"ok":true}',
    });
    const reply = extractInteractionText(interaction);
    return {
      ok: true,
      message: reply
        ? `Connected to ${displayName} (${model}) via Interactions API.`
        : `Connected to ${displayName} (${model}).`,
    };
  } catch (err) {
    const classified = classifyGeminiError(err, model);
    return {
      ok: false,
      message: classified.userMessage,
    };
  }
}
