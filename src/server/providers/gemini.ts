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
export const TRIAL_GEMINI_FALLBACK_MODELS: readonly GeminiModel[] = [
  "gemini-4-hydrogen",
  "gemini-helium",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;

export function getGeminiDisplayName(model: GeminiModel): string {
  return MODEL_DISPLAY_NAMES[model];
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

function summarizeShortReason(status: number, kind: RateLimitKind): string {
  if (kind === "rpd") return "daily quota reached";
  if (kind === "rpm" || kind === "tpm" || status === 429) {
    return "high usage limit";
  }
  if (status === 503 || status === 502) return "temporarily overloaded";
  if (status === 504) return "timed out";
  if (status === 404) return "not available on this key";
  if (kind === "auth") return "invalid or unauthorized API key";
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
    return "All free trial Gemini models are temporarily overloaded right now. Retry in a moment or add your own API key in Settings.";
  }

  const detail = failedAttempts
    .map((a) => `${a.label} (${a.reason})`)
    .join(", ");
  return `All free trial Gemini models are unavailable right now: ${detail}. Retry shortly or add your own API key in Settings.`;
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
  model: GeminiModel
): {
  status: number;
  kind: RateLimitKind;
  userMessage: string;
} {
  const status = extractGeminiStatusCode(err);
  const rawMessage = err instanceof Error ? err.message : String(err ?? "");
  const lower = rawMessage.toLowerCase();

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
    return {
      status: 429,
      kind,
      userMessage:
        kind === "rpd"
          ? "Key is valid, but daily Gemini quota is exhausted (RPD)."
          : "Key is valid, but Gemini rate limit was reached (HTTP 429).",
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
      userMessage: `Gemini request timed out with ${MODEL_DISPLAY_NAMES[model]}. Please retry or switch models.`,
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
      userMessage: `${MODEL_DISPLAY_NAMES[model]} is temporarily overloaded (HTTP 503). Retry in a moment or switch to Gemini 3.5 Flash-Lite.`,
    };
  }

  return {
    status,
    kind: "network",
    userMessage: `Could not complete Gemini request with ${MODEL_DISPLAY_NAMES[model]} (HTTP ${status}). Verify your key and model selection.`,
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
  model: GeminiModel,
  scopeProfile?: ScopeProfile,
  thinkingLevel?: ThinkingLevel | null,
  timeoutMs = 25_000
): Promise<ProviderResult> {
  const thinkingLevelForModel =
    thinkingLevel && supportsThinkingLevel("gemini", model) ? thinkingLevel : null;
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
        `${MODEL_DISPLAY_NAMES[model]} returned an empty response.`,
        502,
        "network"
      );
    }

    const extraction = parseExtractionJson(rawText, "Gemini");

    return {
      extraction,
      providerLabel: MODEL_DISPLAY_NAMES[model],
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
  const model = resolveGeminiModel(requestedModel);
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
      25_000
    )
  );
}

export interface GeminiFallbackOptions {
  models?: readonly GeminiModel[];
  scopeProfile?: ScopeProfile;
  thinkingLevel?: ThinkingLevel | null;
  timeoutMs?: number;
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
  const timeoutMs = options.timeoutMs ?? 12_000;
  const attemptedModels: GeminiModel[] = [];
  const failedAttempts: GeminiModelAttempt[] = [];
  let lastStatus = 503;
  let lastKind: RateLimitKind = "network";

  for (const model of candidateList) {
    attemptedModels.push(model);
    try {
      const result = options.extractImpl
        ? await options.extractImpl(model)
        : await executeGeminiExtraction(
            clientMessage,
            cleanKey,
            model,
            options.scopeProfile,
            options.thinkingLevel,
            timeoutMs
          );

      return {
        ...result,
        model,
        attemptedModels,
        failedAttempts,
        failoverNote: buildFailoverNote(model, failedAttempts),
      };
    } catch (err) {
      const status =
        err instanceof ProviderError
          ? err.status
          : classifyGeminiError(err, model).status;
      const kind: RateLimitKind =
        err instanceof ProviderError
          ? err.kind
          : classifyGeminiError(err, model).kind;

      // Never cycle through every model when the API key itself is invalid.
      if (kind === "auth") {
        throw new ProviderError(
          "The trial Gemini API key is invalid or unauthorized. Add your own key in Settings or try again later.",
          status === 500 ? 401 : status,
          "auth"
        );
      }

      lastStatus = status;
      lastKind = kind;
      failedAttempts.push({
        model,
        label: MODEL_DISPLAY_NAMES[model],
        status,
        kind,
        reason: summarizeShortReason(status, kind),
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
  const model = resolveGeminiModel(requestedModel);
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
        ? `Connected to ${MODEL_DISPLAY_NAMES[model]} (${model}) via Interactions API.`
        : `Connected to ${MODEL_DISPLAY_NAMES[model]} (${model}).`,
    };
  } catch (err) {
    const classified = classifyGeminiError(err, model);
    return {
      ok: false,
      message: classified.userMessage,
    };
  }
}
