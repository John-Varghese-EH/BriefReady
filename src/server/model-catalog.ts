import {
  supportsStrictJsonSchema,
  supportsThinkingLevel,
  type ByokMode,
  type ModelOption,
} from "@/domain/preferences";
import {
  ADAPTION_BASE_URL,
  getAdaptionModelMetadata,
} from "@/server/providers/adaption";
import { ProviderError, sanitizeHeaderApiKey } from "@/server/providers/types";

export type DiscoverableProvider = Exclude<ByokMode, "demo">;
export type DiscoveredModel = ModelOption;

const MAX_MODELS = 200;
const DISCOVERY_TIMEOUT_MS = 8000;

function toModel(
  provider: DiscoverableProvider,
  id: string,
  label?: string
): DiscoveredModel {
  const cleanId = id.trim();
  return {
    id: cleanId,
    label: label?.trim() || cleanId,
    strictJsonSchema: supportsStrictJsonSchema(provider, cleanId),
    thinking: supportsThinkingLevel(provider, cleanId),
  };
}

function dedupeAndSort(models: DiscoveredModel[]): DiscoveredModel[] {
  const seen = new Set<string>();
  const unique: DiscoveredModel[] = [];
  for (const model of models) {
    if (!model.id || seen.has(model.id)) continue;
    seen.add(model.id);
    unique.push(model);
  }
  return unique
    .sort((a, b) => a.label.localeCompare(b.label))
    .slice(0, MAX_MODELS);
}

export function parseGeminiModels(payload: unknown): DiscoveredModel[] {
  const rec = payload as {
    models?: Array<{
      name?: string;
      displayName?: string;
      supportedGenerationMethods?: string[];
    }>;
  };
  if (!Array.isArray(rec?.models)) return [];
  const collected = rec.models
    .filter((model) => {
      const name = model.name?.replace(/^models\//, "") ?? "";
      return (
        name.startsWith("gemini-") &&
        !/(?:1\.5|2\.0|2\.5|tts|image|embedding|transcribe|lyria|genie)/.test(
          name
        ) &&
        Array.isArray(model.supportedGenerationMethods) &&
        model.supportedGenerationMethods.includes("generateContent")
      );
    })
    .map((model) =>
      toModel(
        "gemini",
        (model.name ?? "").replace(/^models\//, ""),
        model.displayName
      )
    );
  return dedupeAndSort(collected);
}

export function parseOpenAICompatibleModels(
  payload: unknown,
  provider: "openai" | "groq"
): DiscoveredModel[] {
  const rec = payload as { data?: Array<{ id?: string }> };
  if (!Array.isArray(rec?.data)) return [];
  const matchId = (id: string): boolean => {
    if (provider === "openai") {
      return (
        /^(?:gpt-|o[1-9]|chatgpt)/.test(id) &&
        !/(?:audio|realtime|transcribe|tts|image|embedding|dall-e|moderation)/.test(
          id
        )
      );
    }
    return !/(?:whisper|tts|guard|embedding)/.test(id);
  };
  return dedupeAndSort(
    rec.data
      .map((model) => model.id ?? "")
      .filter((id) => id.length > 0 && matchId(id))
      .map((id) => toModel(provider, id))
  );
}

export function parseOpenRouterModels(payload: unknown): DiscoveredModel[] {
  const rec = payload as {
    data?: Array<{
      id?: string;
      name?: string;
      supported_parameters?: string[];
    }>;
  };
  if (!Array.isArray(rec?.data)) return [];
  return dedupeAndSort(
    rec.data
      .filter((model) => {
        const params = model.supported_parameters;
        if (!Array.isArray(params)) return false;
        return params.includes("response_format") || params.includes("structured_outputs");
      })
      .map((model) => toModel("openrouter", model.id ?? "", model.name))
  );
}

async function readJson(res: Response, providerLabel: string): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    throw new ProviderError(
      `${providerLabel} returned a non-JSON model list.`,
      502,
      "network"
    );
  }
}

function assertOk(res: Response, providerLabel: string): void {
  if (res.ok) return;
  if (res.status === 401 || res.status === 403) {
    throw new ProviderError(`${providerLabel} API key was rejected.`, 401, "auth");
  }
  if (res.status === 429) {
    throw new ProviderError(
      `${providerLabel} rate limit reached while listing models.`,
      429,
      "rpm"
    );
  }
  throw new ProviderError(
    `${providerLabel} model list failed (HTTP ${res.status}).`,
    res.status,
    "network"
  );
}

function requestInit(apiKey: string): RequestInit {
  return {
    headers: { Authorization: `Bearer ${apiKey}` },
    cache: "no-store",
    signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS),
  };
}

async function discoverGeminiModels(apiKey: string): Promise<DiscoveredModel[]> {
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200",
    {
      headers: { "x-goog-api-key": apiKey },
      cache: "no-store",
      signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS),
    }
  );
  assertOk(res, "Gemini");
  return parseGeminiModels(await readJson(res, "Gemini"));
}

async function discoverGroqModels(apiKey: string): Promise<DiscoveredModel[]> {
  const res = await fetch("https://api.groq.com/openai/v1/models", requestInit(apiKey));
  assertOk(res, "Groq");
  return parseOpenAICompatibleModels(await readJson(res, "Groq"), "groq");
}

async function discoverOpenAIModels(apiKey: string): Promise<DiscoveredModel[]> {
  const res = await fetch("https://api.openai.com/v1/models", requestInit(apiKey));
  assertOk(res, "OpenAI");
  return parseOpenAICompatibleModels(await readJson(res, "OpenAI"), "openai");
}

async function discoverOpenRouterModels(apiKey: string): Promise<DiscoveredModel[]> {
  const res = await fetch("https://openrouter.ai/api/v1/models", requestInit(apiKey));
  assertOk(res, "OpenRouter");
  return parseOpenRouterModels(await readJson(res, "OpenRouter"));
}

export function parseAdaptionModels(payload: unknown): DiscoveredModel[] {
  const rec = payload as {
    data?: Array<{ id?: string; name?: string }>;
    models?: Array<{ id?: string; name?: string }>;
  };
  const list = Array.isArray(rec?.data)
    ? rec.data
    : Array.isArray(rec?.models)
      ? rec.models
      : Array.isArray(payload)
        ? (payload as Array<{ id?: string; name?: string }>)
        : [];

  const models: DiscoveredModel[] = [];
  for (const item of list) {
    const id = typeof item?.id === "string" ? item.id.trim() : "";
    if (!id) continue;
    const meta = getAdaptionModelMetadata(id);
    models.push({
      id,
      label:
        meta?.label ??
        (typeof item?.name === "string" && item.name.trim()
          ? item.name.trim()
          : id),
      strictJsonSchema: meta ? meta.supportsStrictJson : !id.startsWith("stack:"),
      thinking: false,
      contextWindow: meta?.contextWindow,
      supportsVision: meta?.supportsVision,
      recommended: meta?.recommended ?? false,
    });
  }

  return dedupeAndSort(models).sort((a, b) => {
    if (Boolean(a.recommended) !== Boolean(b.recommended)) {
      return a.recommended ? -1 : 1;
    }
    return a.label.localeCompare(b.label);
  });
}

async function discoverAdaptionModels(apiKey: string): Promise<DiscoveredModel[]> {
  const res = await fetch(`${ADAPTION_BASE_URL}/models`, requestInit(apiKey));
  assertOk(res, "Adaption AI");
  return parseAdaptionModels(await readJson(res, "Adaption AI"));
}

export async function discoverModels(
  provider: DiscoverableProvider,
  rawApiKey: string
): Promise<DiscoveredModel[]> {
  const apiKey = sanitizeHeaderApiKey(rawApiKey);
  if (!apiKey) {
    throw new ProviderError("Enter your provider API key first.", 400, "bad_request");
  }
  try {
    if (provider === "gemini") return await discoverGeminiModels(apiKey);
    if (provider === "adaption") return await discoverAdaptionModels(apiKey);
    if (provider === "groq") return await discoverGroqModels(apiKey);
    if (provider === "openai") return await discoverOpenAIModels(apiKey);
    return await discoverOpenRouterModels(apiKey);
  } catch (err) {
    if (err instanceof ProviderError) throw err;
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    throw new ProviderError(
      isTimeout
        ? "Model discovery timed out."
        : "Unable to reach the provider model list.",
      isTimeout ? 504 : 502,
      "network"
    );
  }
}
