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

const DEFAULT_OPENROUTER_MODEL = "google/gemini-2.0-flash-exp:free";

export function resolveOpenRouterModel(requested?: string | null): string {
  const trimmed = requested?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_OPENROUTER_MODEL;
}

export async function runOpenRouterExtraction(
  clientMessage: string,
  apiKey: string,
  requestedModel?: string | null,
  scopeProfile?: ScopeProfile
): Promise<ProviderResult> {
  const model = resolveOpenRouterModel(requestedModel);
  const systemInstruction = buildSystemInstruction(scopeProfile);
  const schema = getBriefExtractionJsonSchema();

  return withRpmBackoff(async () => {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "X-Title": "BriefReady",
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        model,
        temperature: 0.1,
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
            content: wrapUntrustedClientMessage(clientMessage),
          },
        ],
      }),
    });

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

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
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
  const res = await fetch("https://openrouter.ai/api/v1/auth/key", {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10000),
  });

  if (res.ok) {
    return { ok: true, message: "OpenRouter key verified." };
  }
  if (res.status === 401 || res.status === 403) {
    return { ok: false, message: "Invalid OpenRouter API key." };
  }
  return { ok: false, message: `OpenRouter returned HTTP ${res.status}.` };
}
