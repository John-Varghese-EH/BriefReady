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

export const ALLOWED_GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
] as const;

export type GroqModel = (typeof ALLOWED_GROQ_MODELS)[number];

export function resolveGroqModel(requested?: string | null): GroqModel {
  if (
    requested &&
    (ALLOWED_GROQ_MODELS as readonly string[]).includes(requested)
  ) {
    return requested as GroqModel;
  }
  return "openai/gpt-oss-120b";
}

export async function runGroqExtraction(
  clientMessage: string,
  apiKey: string,
  requestedModel?: string | null,
  scopeProfile?: ScopeProfile,
  thinkingLevel?: ThinkingLevel | null
): Promise<ProviderResult> {
  const cleanKey = sanitizeHeaderApiKey(apiKey);
  if (!cleanKey) {
    throw new ProviderError("Invalid Groq API key.", 401, "auth");
  }

  const model = resolveGroqModel(requestedModel);
  const delimiter = generateUntrustedDelimiter();
  const anchorSummary = buildStage1AnchorSummary(clientMessage);
  const systemInstruction = buildSystemInstruction(scopeProfile, delimiter, anchorSummary);
  const supportsStrict = model.startsWith("openai/gpt-oss");
  const schema = getBriefExtractionJsonSchema();

  const responseFormat = supportsStrict
    ? {
        type: "json_schema",
        json_schema: {
          name: "brief_extraction",
          strict: true,
          schema,
        },
      }
    : { type: "json_object" };

  return withRpmBackoff(async () => {
    let res: Response;
    try {
      res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cleanKey}`,
        },
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          model,
          temperature: 0.1,
          response_format: responseFormat,
          ...(thinkingLevel && supportsThinkingLevel("groq", model)
            ? { reasoning_effort: thinkingLevel }
            : {}),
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
          ? "Groq request timed out."
          : "Unable to reach Groq API.",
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
          ? "Groq API key was rejected."
          : kind === "rpd"
          ? "Groq daily quota exhausted (RPD)."
          : kind === "rpm"
          ? "Groq rate limit reached (RPM)."
          : `Groq request failed (HTTP ${res.status}).`,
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
        "Groq returned a non-JSON response.",
        502,
        "network"
      );
    }

    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new ProviderError("Groq returned an empty response.", 502, "network");
    }

    const extraction = parseExtractionJson(content, "Groq");

    return {
      extraction,
      providerLabel: `Groq · ${model}`,
    };
  });
}

export async function testGroqConnection(
  apiKey: string,
  requestedModel?: string | null
): Promise<{ ok: boolean; message: string }> {
  const cleanKey = sanitizeHeaderApiKey(apiKey);
  if (!cleanKey) {
    return { ok: false, message: "Invalid Groq API key format." };
  }
  const model = resolveGroqModel(requestedModel);
  try {
    const res = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${cleanKey}` },
      signal: AbortSignal.timeout(10000),
    });

    if (res.ok) {
      return { ok: true, message: `Groq key verified (${model}).` };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: "Invalid Groq API key." };
    }
    return { ok: false, message: `Groq returned HTTP ${res.status}.` };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      ok: false,
      message: isTimeout
        ? "Groq connection check timed out."
        : "Unable to reach Groq API.",
    };
  }
}
