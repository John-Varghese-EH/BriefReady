import { getBriefExtractionJsonSchema } from "@/domain/schemas";
import { supportsThinkingLevel, type ScopeProfile, type ThinkingLevel } from "@/domain/preferences";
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

export const DEFAULT_OPENAI_MODEL = "gpt-4.1";

export function resolveOpenAIModel(requested?: string | null): string {
  const trimmed = requested?.trim();
  return trimmed && trimmed.length > 0 && trimmed.length <= 128
    ? trimmed
    : DEFAULT_OPENAI_MODEL;
}

export async function runOpenAIExtraction(
  clientMessage: string,
  apiKey: string,
  requestedModel?: string | null,
  scopeProfile?: ScopeProfile,
  thinkingLevel?: ThinkingLevel | null
): Promise<ProviderResult> {
  const cleanKey = sanitizeHeaderApiKey(apiKey);
  if (!cleanKey) {
    throw new ProviderError("Invalid OpenAI API key.", 401, "auth");
  }

  const model = resolveOpenAIModel(requestedModel);
  const delimiter = generateUntrustedDelimiter();
  const anchorSummary = buildStage1AnchorSummary(clientMessage);
  const systemInstruction = buildSystemInstruction(scopeProfile, delimiter, anchorSummary);
  const schema = getBriefExtractionJsonSchema();
  const reasoningEffort =
    thinkingLevel && supportsThinkingLevel("openai", model) ? thinkingLevel : null;

  return withRpmBackoff(async () => {
    let res: Response;
    try {
      res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cleanKey}`,
        },
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          model,
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "brief_extraction",
              strict: true,
              schema,
            },
          },
          ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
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
        isTimeout ? "OpenAI request timed out." : "Unable to reach OpenAI API.",
        isTimeout ? 504 : 502,
        "network"
      );
    }

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      const kind = classifyRateLimitKind(res.status, bodyText);
      const retryAfter = Number(res.headers.get("retry-after") || "0");
      throw new ProviderError(
        kind === "auth"
          ? "OpenAI API key was rejected."
          : kind === "rpd"
          ? "OpenAI daily quota exhausted."
          : kind === "rpm"
          ? "OpenAI rate limit reached (RPM)."
          : `OpenAI request failed (HTTP ${res.status}).`,
        res.status,
        kind,
        retryAfter > 0 ? retryAfter * 1000 : undefined
      );
    }

    let data: {
      choices?: Array<{ message?: { content?: string } }>;
    };
    try {
      data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
    } catch {
      throw new ProviderError(
        "OpenAI returned a non-JSON response.",
        502,
        "network"
      );
    }

    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new ProviderError(
        "OpenAI returned an empty response.",
        502,
        "network"
      );
    }

    const extraction = parseExtractionJson(content, "OpenAI");

    return {
      extraction,
      providerLabel: `OpenAI · ${model}`,
    };
  });
}

export async function testOpenAIConnection(
  apiKey: string
): Promise<{ ok: boolean; message: string }> {
  const cleanKey = sanitizeHeaderApiKey(apiKey);
  if (!cleanKey) {
    return { ok: false, message: "Invalid OpenAI API key format." };
  }
  try {
    const res = await fetch("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${cleanKey}` },
      signal: AbortSignal.timeout(10000),
    });

    if (res.ok) {
      return { ok: true, message: "OpenAI key verified." };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: "Invalid OpenAI API key." };
    }
    return { ok: false, message: `OpenAI returned HTTP ${res.status}.` };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      ok: false,
      message: isTimeout
        ? "OpenAI connection check timed out."
        : "Unable to reach OpenAI API.",
    };
  }
}
