import { getStrictBriefJsonSchema } from "@/domain/schemas";
import type { ScopeProfile } from "@/domain/preferences";
import { buildStage1AnchorSummary } from "@/domain/scanner";
import {
  buildSystemInstruction,
  generateUntrustedDelimiter,
  wrapUntrustedClientMessage,
} from "../prompt";
import {
  ProviderError,
  type ProviderResult,
  type RateLimitKind,
  classifyRateLimitKind,
  parseExtractionJson,
  sanitizeHeaderApiKey,
  withRpmBackoff,
} from "./types";

export const ADAPTION_BASE_URL = "https://api.prod.adaptionlabs.ai/api/v1";
export const DEFAULT_ADAPTION_MODEL = "qwen4-35b-a3b";
export const DEFAULT_ADAPTION_VISION_MODEL = "qwen4-35b-a3b";

const ADAPTION_TIMEOUT_MS = 18_000;
const ADAPTION_MAX_TOKENS = 2500;
const STACK_SLUG_PATTERN = /^stack:[a-zA-Z0-9._-]{1,64}$/;
const VALID_MODEL_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/;

export interface AdaptionModelMetadata {
  id: string;
  label: string;
  contextWindow: string;
  supportsVision: boolean;
  supportsStrictJson: boolean;
  recommended: boolean;
}

export const ADAPTION_HOSTED_MODELS: readonly AdaptionModelMetadata[] = [
  {
    id: "qwen4-35b-a3b",
    label: "Qwen4 35B A3B",
    contextWindow: "1M Context",
    supportsVision: true,
    supportsStrictJson: true,
    recommended: true,
  },
  {
    id: "gemma-4-26b-a4b-it",
    label: "Gemma 4 26B A4B IT",
    contextWindow: "256K Context",
    supportsVision: true,
    supportsStrictJson: true,
    recommended: false,
  },
  {
    id: "gemma-4-31b-it",
    label: "Gemma 4 31B IT",
    contextWindow: "256K Context",
    supportsVision: true,
    supportsStrictJson: true,
    recommended: false,
  },
  {
    id: "glm-5.3-flash",
    label: "GLM 5.3 Flash",
    contextWindow: "1M Context",
    supportsVision: true,
    supportsStrictJson: true,
    recommended: false,
  },
  {
    id: "nemotron-SEA-LION-v4.8-120b-a12b",
    label: "Nemotron SEA-LION v4.8 120B",
    contextWindow: "262K Context",
    supportsVision: false,
    supportsStrictJson: true,
    recommended: false,
  },
  {
    id: "deepseek-v4.1-flash-1017",
    label: "DeepSeek V4.1 Flash",
    contextWindow: "1M Context",
    supportsVision: true,
    supportsStrictJson: true,
    recommended: false,
  },
  {
    id: "qwen3.5-397b",
    label: "Qwen3.5 397B",
    contextWindow: "131K Context",
    supportsVision: true,
    supportsStrictJson: true,
    recommended: false,
  },
  {
    id: "qwen-SEA-LION-v5-397b-a17b-plus",
    label: "Qwen SEA-LION v5 397B Plus",
    contextWindow: "262K Context",
    supportsVision: true,
    supportsStrictJson: true,
    recommended: false,
  },
] as const;

const ADAPTION_METADATA_BY_ID = new Map<string, AdaptionModelMetadata>(
  ADAPTION_HOSTED_MODELS.map((entry) => [entry.id, entry])
);

export function getAdaptionModelMetadata(
  modelId: string
): AdaptionModelMetadata | undefined {
  return ADAPTION_METADATA_BY_ID.get(modelId.trim());
}

export function isValidAdaptionStackSlug(value: string): boolean {
  return STACK_SLUG_PATTERN.test(value.trim());
}

export function resolveAdaptionModel(requested?: string | null): string {
  const trimmed = requested?.trim() ?? "";
  if (!trimmed) return DEFAULT_ADAPTION_MODEL;
  if (trimmed.startsWith("stack:")) {
    if (!isValidAdaptionStackSlug(trimmed)) {
      throw new ProviderError(
        "Invalid Adaption Inference Stack slug. Expected stack:<slug> using letters, numbers, dots, underscores, or hyphens.",
        400,
        "bad_request"
      );
    }
    return trimmed;
  }
  if (!VALID_MODEL_ID_PATTERN.test(trimmed)) {
    throw new ProviderError(
      "Invalid Adaption model identifier.",
      400,
      "bad_request"
    );
  }
  return trimmed;
}

function redactAdaptionSecret(message: string, apiKey: string): string {
  let out = message.replace(/pt_live_[a-zA-Z0-9._-]+/gi, "[redacted]");
  if (apiKey) {
    out = out.split(apiKey).join("[redacted]");
  }
  return out;
}

function createCombinedSignal(callerSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(ADAPTION_TIMEOUT_MS);
  if (!callerSignal) return timeoutSignal;
  return AbortSignal.any([timeoutSignal, callerSignal]);
}

function mapAdaptionHttpError(
  status: number,
  bodyText: string,
  apiKey: string,
  model: string
): ProviderError {
  const safeBody = redactAdaptionSecret(bodyText, apiKey);
  const lower = safeBody.toLowerCase();
  const kind: RateLimitKind = classifyRateLimitKind(status, safeBody);

  if (status === 401 || status === 403 || kind === "auth") {
    return new ProviderError(
      "Adaption AI API key was rejected or lacks permission.",
      status === 403 ? 403 : 401,
      "auth"
    );
  }
  if (status === 404 || lower.includes("model_not_found")) {
    return new ProviderError(
      model.startsWith("stack:")
        ? `Adaption Inference Stack "${model}" was not found or is not accessible to this key.`
        : `Adaption model "${model}" was not found or is not enabled for this key.`,
      404,
      "bad_request"
    );
  }
  if (status === 429) {
    return new ProviderError(
      kind === "rpd"
        ? "Adaption AI daily quota exhausted."
        : kind === "tpm"
          ? "Adaption AI token rate limit reached."
          : "Adaption AI rate limit reached.",
      429,
      kind
    );
  }
  if (status >= 500) {
    return new ProviderError(
      `Adaption AI upstream error (HTTP ${status}).`,
      status,
      "network"
    );
  }
  return new ProviderError(
    `Adaption AI request failed (HTTP ${status}).`,
    status,
    kind
  );
}

function extractResponsesApiText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const rec = payload as {
    output_text?: unknown;
    output?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: unknown }>;
    }>;
  };
  if (typeof rec.output_text === "string" && rec.output_text.trim()) {
    return rec.output_text.trim();
  }
  if (Array.isArray(rec.output)) {
    const parts: string[] = [];
    for (const item of rec.output) {
      if (Array.isArray(item?.content)) {
        for (const block of item.content) {
          if (
            (block?.type === "output_text" || block?.type === "text") &&
            typeof block.text === "string"
          ) {
            parts.push(block.text);
          }
        }
      }
    }
    return parts.join("").trim();
  }
  return "";
}

function formatAdaptionProviderLabel(model: string): string {
  const meta = getAdaptionModelMetadata(model);
  if (meta) return `Adaption · ${meta.id}`;
  return `Adaption · ${model}`;
}

export interface AdaptionExtractOptions {
  clientMessage: string;
  apiKey: string;
  model?: string | null;
  scopeProfile?: ScopeProfile;
  signal?: AbortSignal;
}

export async function extractWithAdaption(
  options: AdaptionExtractOptions
): Promise<ProviderResult> {
  const cleanKey = sanitizeHeaderApiKey(options.apiKey);
  if (!cleanKey) {
    throw new ProviderError("Invalid Adaption AI API key.", 401, "auth");
  }

  const model = resolveAdaptionModel(options.model);
  const isStack = model.startsWith("stack:");
  const delimiter = generateUntrustedDelimiter();
  const anchorSummary = buildStage1AnchorSummary(options.clientMessage);
  const systemInstruction = buildSystemInstruction(
    options.scopeProfile,
    delimiter,
    anchorSummary
  );
  const wrappedMessage = wrapUntrustedClientMessage(
    options.clientMessage,
    delimiter
  );
  const schema = getStrictBriefJsonSchema();

  return withRpmBackoff(async () => {
    const endpoint = isStack
      ? `${ADAPTION_BASE_URL}/responses`
      : `${ADAPTION_BASE_URL}/chat/completions`;

    const body = isStack
      ? {
          model,
          store: false,
          agentic_memory: false,
          temperature: 0,
          max_output_tokens: ADAPTION_MAX_TOKENS,
          instructions: `${systemInstruction}\n\nSTRICT JSON SCHEMA REQUIREMENT:\nReturn only a single valid JSON object matching this schema with no markdown fences:\n${JSON.stringify(schema)}`,
          input: wrappedMessage,
        }
      : {
          model,
          temperature: 0,
          max_tokens: ADAPTION_MAX_TOKENS,
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "briefready_extraction",
              strict: true,
              schema,
            },
          },
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: wrappedMessage },
          ],
        };

    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cleanKey}`,
        },
        cache: "no-store",
        signal: createCombinedSignal(options.signal),
        body: JSON.stringify(body),
      });
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      throw new ProviderError(
        isTimeout
          ? "Adaption AI request timed out."
          : "Unable to reach Adaption AI API.",
        isTimeout ? 504 : 502,
        "network"
      );
    }

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      throw mapAdaptionHttpError(res.status, bodyText, cleanKey, model);
    }

    let payload: unknown;
    try {
      payload = await res.json();
    } catch {
      throw new ProviderError(
        "Adaption AI returned a non-JSON response.",
        502,
        "network"
      );
    }

    const rawText = isStack
      ? extractResponsesApiText(payload)
      : (() => {
          const data = payload as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          return typeof data.choices?.[0]?.message?.content === "string"
            ? data.choices[0].message.content
            : "";
        })();

    if (!rawText) {
      throw new ProviderError(
        "Adaption AI returned an empty response.",
        502,
        "network"
      );
    }

    const extraction = parseExtractionJson(rawText, "Adaption AI");
    return {
      extraction,
      providerLabel: formatAdaptionProviderLabel(model),
    };
  });
}

export async function runAdaptionExtraction(
  clientMessage: string,
  apiKey: string,
  requestedModel?: string | null,
  scopeProfile?: ScopeProfile,
  signal?: AbortSignal
): Promise<ProviderResult> {
  return extractWithAdaption({
    clientMessage,
    apiKey,
    model: requestedModel,
    scopeProfile,
    signal,
  });
}

export async function extractImageTextWithAdaption(options: {
  base64: string;
  mimeType: string;
  apiKey: string;
  model?: string | null;
  signal?: AbortSignal;
}): Promise<{ text: string; engine: string }> {
  const cleanKey = sanitizeHeaderApiKey(options.apiKey);
  if (!cleanKey) {
    throw new ProviderError("Invalid Adaption AI API key.", 401, "auth");
  }
  const requested = options.model?.trim();
  const requestedMeta = requested ? getAdaptionModelMetadata(requested) : undefined;
  const model =
    requested && (!requestedMeta || requestedMeta.supportsVision) && !requested.startsWith("stack:")
      ? resolveAdaptionModel(requested)
      : DEFAULT_ADAPTION_VISION_MODEL;

  let res: Response;
  try {
    res = await fetch(`${ADAPTION_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cleanKey}`,
      },
      cache: "no-store",
      signal: createCombinedSignal(options.signal),
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 2048,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Transcribe all visible client requirements, chat messages, design notes, hex colors, fonts, budgets, and deadlines from this image verbatim as clean plain text. Do not invent or guess anything not visible.",
              },
              {
                type: "image_url",
                image_url: {
                  url: `data:${options.mimeType};base64,${options.base64}`,
                },
              },
            ],
          },
        ],
      }),
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    throw new ProviderError(
      isTimeout
        ? "Adaption AI vision request timed out."
        : "Unable to reach Adaption AI vision API.",
      isTimeout ? 504 : 502,
      "network"
    );
  }

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    throw mapAdaptionHttpError(res.status, bodyText, cleanKey, model);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text =
    typeof data.choices?.[0]?.message?.content === "string"
      ? data.choices[0].message.content.trim()
      : "";
  return { text, engine: model };
}

export async function probeAdaptionStack(
  apiKey: string,
  stackSlug: string
): Promise<{ ok: boolean; message: string; status: number }> {
  const cleanKey = sanitizeHeaderApiKey(apiKey);
  if (!cleanKey) {
    return { ok: false, message: "Invalid Adaption AI API key format.", status: 400 };
  }
  const trimmed = stackSlug.trim();
  if (!isValidAdaptionStackSlug(trimmed)) {
    return {
      ok: false,
      message: "Invalid stack slug. Use format stack:<slug>.",
      status: 400,
    };
  }
  try {
    const res = await fetch(`${ADAPTION_BASE_URL}/responses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cleanKey}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        model: trimmed,
        store: false,
        agentic_memory: false,
        temperature: 0,
        max_output_tokens: 16,
        input: "Reply with OK.",
      }),
    });
    if (res.ok) {
      return {
        ok: true,
        message: `Inference Stack "${trimmed}" verified (stateless mode enabled).`,
        status: 200,
      };
    }
    const bodyText = await res.text().catch(() => "");
    const err = mapAdaptionHttpError(res.status, bodyText, cleanKey, trimmed);
    return { ok: false, message: err.message, status: err.status };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      ok: false,
      message: isTimeout
        ? "Adaption Inference Stack probe timed out."
        : "Unable to reach Adaption AI API.",
      status: isTimeout ? 504 : 502,
    };
  }
}

export async function testAdaptionConnection(
  apiKey: string,
  requestedModel?: string | null
): Promise<{ ok: boolean; message: string }> {
  const cleanKey = sanitizeHeaderApiKey(apiKey);
  if (!cleanKey) {
    return { ok: false, message: "Invalid Adaption AI API key format." };
  }
  const trimmedModel = requestedModel?.trim() ?? "";
  if (trimmedModel.startsWith("stack:")) {
    const probe = await probeAdaptionStack(cleanKey, trimmedModel);
    return { ok: probe.ok, message: probe.message };
  }
  try {
    const res = await fetch(`${ADAPTION_BASE_URL}/models`, {
      headers: { Authorization: `Bearer ${cleanKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      return {
        ok: true,
        message: `Adaption AI key verified (${trimmedModel || DEFAULT_ADAPTION_MODEL}).`,
      };
    }
    const bodyText = await res.text().catch(() => "");
    const err = mapAdaptionHttpError(
      res.status,
      bodyText,
      cleanKey,
      trimmedModel || DEFAULT_ADAPTION_MODEL
    );
    return { ok: false, message: err.message };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      ok: false,
      message: isTimeout
        ? "Adaption AI connection check timed out."
        : "Unable to reach Adaption AI API.",
    };
  }
}
