import { getBriefExtractionJsonSchema } from "@/domain/schemas";
import type { ScopeProfile } from "@/domain/preferences";
import { buildSystemInstruction, wrapUntrustedClientMessage } from "../prompt";
import {
  ProviderError,
  ProviderResult,
  classifyRateLimitKind,
  parseExtractionJson,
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
  scopeProfile?: ScopeProfile
): Promise<ProviderResult> {
  const model = resolveGroqModel(requestedModel);
  const systemInstruction = buildSystemInstruction(scopeProfile);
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
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: responseFormat,
        messages: [
          { role: "system", content: systemInstruction },
          {
            role: "user",
            content: wrapUntrustedClientMessage(clientMessage),
          },
        ],
      }),
    });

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

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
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
  const model = resolveGroqModel(requestedModel);
  const res = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10000),
  });

  if (res.ok) {
    return { ok: true, message: `Groq key verified (${model}).` };
  }
  if (res.status === 401 || res.status === 403) {
    return { ok: false, message: "Invalid Groq API key." };
  }
  return { ok: false, message: `Groq returned HTTP ${res.status}.` };
}
