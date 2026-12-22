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
  classifyRateLimitKind,
  parseExtractionJson,
  sanitizeHeaderApiKey,
  withRpmBackoff,
} from "./types";

const DEFAULT_OPENROUTER_MODEL = "google/gemini-2.0-flash-exp:free";

export function resolveOpenRouterModel(requested?: string | null): string {
  const trimmed = requested?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_OPENROUTER_MODEL;
}

export async function runOpenRouterExtraction(
  clientMessage: string,
  apiKey: string,
  requestedModel?: string | null,
  scopeProfile?: ScopeProfile,
  thinkingLevel?: ThinkingLevel | null
): Promise<ProviderResult> {
  const cleanKey = sanitizeHeaderApiKey(apiKey);
  if (!cleanKey) {
    throw new ProviderError("Invalid OpenRouter API key.", 401, "auth");
  }

  const model = resolveOpenRouterModel(requestedModel);
  const delimiter = generateUntrustedDelimiter();
  const anchorSummary = buildStage1AnchorSummary(clientMessage);
  const systemInstruction = buildSystemInstruction(scopeProfile, delimiter, anchorSummary);
  const schema = getBriefExtractionJsonSchema();

  return withRpmBackoff(async () => {
    let res: Response;
    try {
      res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cleanKey}`,
          "X-Title": "BriefReady",
        },
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          model,
          temperature: 0.1,
          ...(thinkingLevel && supportsThinkingLevel("openrouter", model)
            ? { reasoning: { effort: thinkingLevel } }
            : {}),
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "brief_extraction",
              strict: true,
              schema,
            },
          },
          messages: [
            { role: "system", content: systemInstruction },
            {
              role: "user",
              content: wrapUntrustedClientMessage(clientMessage, delimiter),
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
          ? "OpenRouter request timed out."
          : "Unable to reach OpenRouter API.",
        isTimeout ? 504 : 502,
        "network"
      );
    }

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      const kind = classifyRateLimitKind(res.status, bodyText);
      throw new ProviderError(
        kind === "auth"
          ? "OpenRouter API key was rejected."
          : kind === "rpd"
          ? "OpenRouter daily quota exhausted."
          : `OpenRouter request failed (HTTP ${res.status}).`,
        res.status,
        kind
      );
    }

    let data: {
      error?: { message?: string; code?: number };
      choices?: Array<{ message?: { content?: string } }>;
    };
    try {
      data = (await res.json()) as {
        error?: { message?: string; code?: number };
        choices?: Array<{ message?: { content?: string } }>;
      };
    } catch {
      throw new ProviderError(
        "OpenRouter returned a non-JSON response.",
        502,
        "network"
      );
    }

    // OpenRouter can return HTTP 200 with a JSON { error: { code, message } } body
    if (data.error) {
      const errCode = typeof data.error.code === "number" ? data.error.code : 502;
      const errMsg = data.error.message || "OpenRouter upstream error.";
      const kind = classifyRateLimitKind(errCode, errMsg);
      throw new ProviderError(
        kind === "auth"
          ? "OpenRouter API key was rejected."
          : kind === "rpm" || kind === "rpd"
          ? "OpenRouter rate limit or quota exceeded."
          : `OpenRouter error: ${errMsg.slice(0, 140)}`,
        errCode,
        kind
      );
    }

    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new ProviderError(
        "OpenRouter returned an empty response.",
        502,
        "network"
      );
    }

    const extraction = parseExtractionJson(content, "OpenRouter");

    return {
      extraction,
      providerLabel: `OpenRouter · ${model}`,
    };
  });
}

export async function testOpenRouterConnection(
  apiKey: string
): Promise<{ ok: boolean; message: string }> {
  const cleanKey = sanitizeHeaderApiKey(apiKey);
  if (!cleanKey) {
    return { ok: false, message: "Invalid OpenRouter API key format." };
  }
  try {
    const res = await fetch("https://openrouter.ai/api/v1/auth/key", {
      headers: { Authorization: `Bearer ${cleanKey}` },
      signal: AbortSignal.timeout(10000),
    });

    if (res.ok) {
      return { ok: true, message: "OpenRouter key verified." };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: "Invalid OpenRouter API key." };
    }
    return { ok: false, message: `OpenRouter returned HTTP ${res.status}.` };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      ok: false,
      message: isTimeout
        ? "OpenRouter connection check timed out."
        : "Unable to reach OpenRouter API.",
    };
  }
}
