import {
  BriefExtractionSchema,
  type BriefExtraction,
  getStrictBriefJsonSchema,
} from "@/domain/schemas";
import type { ScopeProfile, ThinkingLevel } from "@/domain/preferences";
import { buildStage1AnchorSummary } from "@/domain/scanner";
import {
  acquireHalfOpenProbe,
  isCircuitOpen,
  recordFailure,
  recordSuccess,
  tripCircuit,
} from "./circuit-breaker";
import {
  ClientOrPolicyError,
  RateLimitRpdError,
  RateLimitRpmError,
  SchemaValidationError,
  ServerOrTimeoutError,
  classifyUpstreamFailure,
  sanitizeErrorMessage,
} from "./llm-errors";
import {
  buildSystemInstruction,
  generateUntrustedDelimiter,
  wrapUntrustedClientMessage,
} from "./prompt";
import {
  ADAPTION_BASE_URL,
  DEFAULT_ADAPTION_MODEL,
  runAdaptionExtraction,
} from "./providers/adaption";
import { getGeminiDisplayName, runGeminiExtraction } from "./providers/gemini";
import { runGroqExtraction } from "./providers/groq";
import { runOpenAIExtraction } from "./providers/openai";
import { runOpenRouterExtraction } from "./providers/openrouter";
import {
  ProviderError,
  type ProviderId,
  sanitizeHeaderApiKey,
} from "./providers/types";

const TOTAL_BUDGET_MS = 20_000;
const REPAIR_MIN_REMAINING_MS = 2_500;
const HOP_TIMEOUTS_MS = {
  gemini: 6_500,
  adaption: 6_000,
  groq: 4_000,
  openrouter: 3_500,
} as const;

let geminiRoundRobinCursor = 0;

export function resetRouterCursorForTests(): void {
  geminiRoundRobinCursor = 0;
}

export function getGeminiKeyPool(): string[] {
  const multi = process.env.GEMINI_API_KEYS?.trim();
  if (multi) {
    const keys = multi
      .split(",")
      .map((k) => sanitizeHeaderApiKey(k))
      .filter(Boolean);
    if (keys.length > 0) return keys;
  }
  const single = sanitizeHeaderApiKey(process.env.GEMINI_API_KEY);
  return single ? [single] : [];
}

function getOrderedGeminiSlots(): Array<{ slotKey: string; apiKey: string }> {
  const pool = getGeminiKeyPool();
  if (pool.length === 0) return [];
  const start = geminiRoundRobinCursor % pool.length;
  geminiRoundRobinCursor = (geminiRoundRobinCursor + 1) % pool.length;
  const ordered: Array<{ slotKey: string; apiKey: string }> = [];
  for (let i = 0; i < pool.length; i += 1) {
    const idx = (start + i) % pool.length;
    ordered.push({ slotKey: `gemini:slot${idx}`, apiKey: pool[idx] });
  }
  return ordered;
}

function combinedSignal(
  callerSignal: AbortSignal | undefined,
  hopTimeoutMs: number
): AbortSignal {
  const timeout = AbortSignal.timeout(Math.max(500, Math.floor(hopTimeoutMs)));
  if (!callerSignal) return timeout;
  return AbortSignal.any([timeout, callerSignal]);
}

function stripJsonFences(rawText: string): string {
  return rawText
    .trim()
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function formatZodIssues(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>
): string[] {
  return issues.slice(0, 8).map((issue, idx) => {
    const path = issue.path.length > 0 ? issue.path.map(String).join(".") : "root";
    return `${idx + 1}. Field "${path}": ${issue.message}`;
  });
}

function validateExtractedText(rawText: string): BriefExtraction {
  const cleaned = stripJsonFences(rawText);
  if (!cleaned) {
    throw new SchemaValidationError("Model returned empty output.", [
      "1. Output was empty. Return a valid JSON object.",
    ]);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        throw new SchemaValidationError(
          "Model returned malformed JSON.",
          ["1. Output was not valid JSON. Return one complete JSON object only."],
          cleaned.slice(0, 1500)
        );
      }
    } else {
      throw new SchemaValidationError(
        "Model returned non-JSON text.",
        ["1. Output contained no JSON object. Return valid JSON matching the schema."],
        cleaned.slice(0, 1500)
      );
    }
  }

  const result = BriefExtractionSchema.safeParse(parsed);
  if (!result.success) {
    throw new SchemaValidationError(
      "Model output failed schema validation.",
      formatZodIssues(result.error.issues),
      JSON.stringify(parsed).slice(0, 1500)
    );
  }

  return result.data;
}

interface RawModelResponse {
  text: string;
  finishReason?: string;
  refusal?: string | null;
}

function assertCompleteAndUnrefused(
  provider: string,
  response: RawModelResponse
): string {
  if (response.refusal) {
    throw new ClientOrPolicyError(
      `${provider} refused this request under safety policy.`,
      400,
      "bad_request"
    );
  }
  const finish = (response.finishReason ?? "").toLowerCase();
  if (finish === "length" || finish === "max_tokens") {
    throw new SchemaValidationError(
      `${provider} output was truncated (${response.finishReason}).`,
      ["1. Response hit the token limit and was truncated."]
    );
  }
  if (finish === "content_filter" || finish === "safety") {
    throw new ClientOrPolicyError(
      `${provider} blocked the response due to content policy.`,
      400,
      "bad_request"
    );
  }
  return response.text;
}

function buildRepairUserPrompt(
  invalidOutput: string,
  issues: string[]
): string {
  return `The previous JSON output failed validation. Fix all issues below and return ONLY the corrected valid JSON object with no markdown fences:

Issues:
${issues.join("\n")}

Invalid JSON:
${invalidOutput.slice(0, 1500)}`;
}

async function runWithBoundedRepair(options: {
  providerLabel: string;
  hopDeadlineMs: number;
  call: (repairPrompt?: string) => Promise<RawModelResponse>;
}): Promise<{ extraction: BriefExtraction; repairedSchema: boolean }> {
  const first = await options.call();
  const firstText = assertCompleteAndUnrefused(options.providerLabel, first);
  try {
    return {
      extraction: validateExtractedText(firstText),
      repairedSchema: false,
    };
  } catch (err) {
    if (!(err instanceof SchemaValidationError)) throw err;
    const isTruncation = err.message.includes("truncated");
    const remainingMs = options.hopDeadlineMs - Date.now();
    if (isTruncation || remainingMs < REPAIR_MIN_REMAINING_MS || !err.rawOutput) {
      throw err;
    }

    const repairPrompt = buildRepairUserPrompt(err.rawOutput, err.issues);
    const second = await options.call(repairPrompt);
    const secondText = assertCompleteAndUnrefused(options.providerLabel, second);
    return {
      extraction: validateExtractedText(secondText),
      repairedSchema: true,
    };
  }
}

async function callOpenAICompatible(options: {
  provider: string;
  endpoint: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  userMessage: string;
  strictSchema: boolean;
  signal: AbortSignal;
  extraHeaders?: Record<string, string>;
}): Promise<RawModelResponse> {
  const schema = getStrictBriefJsonSchema();
  const responseFormat = options.strictSchema
    ? {
        type: "json_schema",
        json_schema: {
          name: "briefready_extraction",
          strict: true,
          schema,
        },
      }
    : { type: "json_object" };

  let res: Response;
  try {
    res = await fetch(options.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${options.apiKey}`,
        ...(options.extraHeaders ?? {}),
      },
      cache: "no-store",
      signal: options.signal,
      body: JSON.stringify({
        model: options.model,
        temperature: 0,
        max_tokens: 2500,
        response_format: responseFormat,
        messages: [
          { role: "system", content: options.systemInstruction },
          { role: "user", content: options.userMessage },
        ],
      }),
    });
  } catch (err) {
    throw classifyUpstreamFailure({ provider: options.provider, err });
  }

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    throw classifyUpstreamFailure({
      provider: options.provider,
      status: res.status,
      bodyText,
      headers: res.headers,
    });
  }

  let data: {
    error?: { code?: number; message?: string };
    choices?: Array<{
      finish_reason?: string;
      message?: { content?: string; refusal?: string | null };
    }>;
  };
  try {
    data = (await res.json()) as typeof data;
  } catch (err) {
    throw new ServerOrTimeoutError(
      `${options.provider} returned invalid JSON envelope: ${sanitizeErrorMessage(err)}`,
      502
    );
  }

  if (data.error) {
    throw classifyUpstreamFailure({
      provider: options.provider,
      status: typeof data.error.code === "number" ? data.error.code : 502,
      bodyText: data.error.message ?? "",
    });
  }

  const choice = data.choices?.[0];
  return {
    text: typeof choice?.message?.content === "string" ? choice.message.content : "",
    finishReason: choice?.finish_reason,
    refusal: choice?.message?.refusal ?? null,
  };
}

async function callGeminiInteraction(options: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  userMessage: string;
  thinkingLevel: "minimal" | "low";
  signal: AbortSignal;
}): Promise<RawModelResponse> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(options.model)}:generateContent`;
  const schema = getStrictBriefJsonSchema();

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": options.apiKey,
      },
      cache: "no-store",
      signal: options.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: options.systemInstruction }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: options.userMessage }],
          },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 2500,
          responseMimeType: "application/json",
          responseSchema: schema,
          thinkingConfig: {
            thinkingLevel: options.thinkingLevel,
          },
        },
      }),
    });
  } catch (err) {
    throw classifyUpstreamFailure({ provider: "Gemini", err });
  }

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    throw classifyUpstreamFailure({
      provider: "Gemini",
      status: res.status,
      bodyText,
      headers: res.headers,
    });
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      finishReason?: string;
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .map((p) => (typeof p?.text === "string" ? p.text : ""))
    .join("")
    .trim();

  return {
    text,
    finishReason: candidate?.finishReason,
  };
}

export interface RouterSuccessResult {
  ok: true;
  extraction: BriefExtraction;
  providerUsed: string;
  modelUsed: string;
  providerLabel: string;
  failoverHops: number;
  repairedSchema: boolean;
  failoverNote: string | null;
  latencyMs: number;
}

export interface RouterOfflineResult {
  ok: false;
  reason: string;
  failoverHops: number;
  latencyMs: number;
}

export type RouterResult = RouterSuccessResult | RouterOfflineResult;

async function handleSlotFailure(slotKey: string, err: unknown): Promise<string> {
  if (err instanceof RateLimitRpdError) {
    await tripCircuit(slotKey, 86_400, err.resetEpochSec);
    return sanitizeErrorMessage(err);
  }
  if (err instanceof RateLimitRpmError) {
    await tripCircuit(slotKey, err.retryAfterSec);
    return sanitizeErrorMessage(err);
  }
  if (err instanceof ServerOrTimeoutError) {
    await recordFailure(slotKey, 3);
    return sanitizeErrorMessage(err);
  }
  if (err instanceof SchemaValidationError) {
    await recordFailure(slotKey, 3);
    return sanitizeErrorMessage(err);
  }
  return sanitizeErrorMessage(err);
}

async function canAttemptSlot(slotKey: string): Promise<boolean> {
  const open = await isCircuitOpen(slotKey);
  if (!open) return true;
  return acquireHalfOpenProbe(slotKey);
}

export async function routeFreeTierExtraction(options: {
  clientMessage: string;
  scopeProfile?: ScopeProfile;
  callerSignal?: AbortSignal;
}): Promise<RouterResult> {
  const startedAt = Date.now();
  const totalDeadlineMs = startedAt + TOTAL_BUDGET_MS;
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

  let failoverHops = 0;
  const failures: string[] = [];

  const getHopTimeout = (capMs: number): number => {
    const remaining = totalDeadlineMs - Date.now();
    return Math.min(capMs, remaining);
  };

  // Hop 1: Multi-project Gemini key pool (round-robin slots)
  const geminiSlots = getOrderedGeminiSlots();
  for (const slot of geminiSlots) {
    const hopBudget = getHopTimeout(HOP_TIMEOUTS_MS.gemini);
    if (hopBudget < 1000) break;
    if (!(await canAttemptSlot(slot.slotKey))) {
      failures.push(`${slot.slotKey} skipped (circuit open)`);
      continue;
    }

    const hopDeadlineMs = Date.now() + hopBudget;
    const geminiModels: Array<{ id: string; thinking: "minimal" | "low" }> = [
      { id: "gemini-3.5-flash-lite", thinking: "low" },
      { id: "gemini-3.1-flash-lite", thinking: "low" },
      { id: "gemini-3.8-flash", thinking: "low" },
      { id: "gemini-helium", thinking: "minimal" },
    ];

    for (const modelSpec of geminiModels) {
      const attemptBudget = hopDeadlineMs - Date.now();
      if (attemptBudget < 1000) break;
      try {
        const { extraction, repairedSchema } = await runWithBoundedRepair({
          providerLabel: "Gemini",
          hopDeadlineMs,
          call: (repairPrompt) =>
            callGeminiInteraction({
              apiKey: slot.apiKey,
              model: modelSpec.id,
              systemInstruction,
              userMessage: repairPrompt ?? wrappedMessage,
              thinkingLevel: modelSpec.thinking,
              signal: combinedSignal(options.callerSignal, attemptBudget),
            }),
        });
        await recordSuccess(slot.slotKey);
        return {
          ok: true,
          extraction,
          providerUsed: "gemini",
          modelUsed: modelSpec.id,
          providerLabel: getGeminiDisplayName(modelSpec.id),
          failoverHops,
          repairedSchema,
          failoverNote:
            failoverHops > 0
              ? `Switched automatically after ${failoverHops} upstream retry hop(s).`
              : null,
          latencyMs: Date.now() - startedAt,
        };
      } catch (err) {
        failoverHops += 1;
        const msg = await handleSlotFailure(slot.slotKey, err);
        failures.push(msg);
        if (err instanceof RateLimitRpmError || err instanceof RateLimitRpdError) {
          break;
        }
      }
    }
  }

  // Hop 2: Adaption AI (qwen4-35b-a3b -> gemma-4-26b-a4b-it), stateless
  const adaptionKey = sanitizeHeaderApiKey(process.env.ADAPTION_API_KEY);
  if (adaptionKey) {
    const hopBudget = getHopTimeout(HOP_TIMEOUTS_MS.adaption);
    const slotKey = "adaption:default";
    if (hopBudget >= 1000 && (await canAttemptSlot(slotKey))) {
      const hopDeadlineMs = Date.now() + hopBudget;
      const adaptionModels = [DEFAULT_ADAPTION_MODEL, "gemma-4-26b-a4b-it"];
      for (const modelId of adaptionModels) {
        const attemptBudget = hopDeadlineMs - Date.now();
        if (attemptBudget < 1000) break;
        try {
          const { extraction, repairedSchema } = await runWithBoundedRepair({
            providerLabel: "Adaption AI",
            hopDeadlineMs,
            call: (repairPrompt) =>
              callOpenAICompatible({
                provider: "Adaption AI",
                endpoint: `${ADAPTION_BASE_URL}/chat/completions`,
                apiKey: adaptionKey,
                model: modelId,
                systemInstruction,
                userMessage: repairPrompt ?? wrappedMessage,
                strictSchema: true,
                signal: combinedSignal(options.callerSignal, attemptBudget),
              }),
          });
          await recordSuccess(slotKey);
          return {
            ok: true,
            extraction,
            providerUsed: "adaption",
            modelUsed: modelId,
            providerLabel: `Adaption · ${modelId}`,
            failoverHops,
            repairedSchema,
            failoverNote:
              failoverHops > 0
                ? `Switched automatically to Adaption AI (${modelId}).`
                : null,
            latencyMs: Date.now() - startedAt,
          };
        } catch (err) {
          failoverHops += 1;
          failures.push(await handleSlotFailure(slotKey, err));
          if (err instanceof RateLimitRpmError || err instanceof RateLimitRpdError) {
            break;
          }
        }
      }
    } else if (hopBudget >= 1000) {
      failures.push("adaption:default skipped (circuit open)");
    }
  }

  // Hop 3: Groq LPU strict JSON (openai/gpt-oss-20b)
  const groqKey = sanitizeHeaderApiKey(process.env.GROQ_API_KEY);
  if (groqKey) {
    const hopBudget = getHopTimeout(HOP_TIMEOUTS_MS.groq);
    const slotKey = "groq:default";
    if (hopBudget >= 1000 && (await canAttemptSlot(slotKey))) {
      const hopDeadlineMs = Date.now() + hopBudget;
      const groqModel = "openai/gpt-oss-20b";
      try {
        const { extraction, repairedSchema } = await runWithBoundedRepair({
          providerLabel: "Groq",
          hopDeadlineMs,
          call: (repairPrompt) =>
            callOpenAICompatible({
              provider: "Groq",
              endpoint: "https://api.groq.com/openai/v1/chat/completions",
              apiKey: groqKey,
              model: groqModel,
              systemInstruction,
              userMessage: repairPrompt ?? wrappedMessage,
              strictSchema: groqModel.startsWith("openai/gpt-oss"),
              signal: combinedSignal(
                options.callerSignal,
                hopDeadlineMs - Date.now()
              ),
            }),
        });
        await recordSuccess(slotKey);
        return {
          ok: true,
          extraction,
          providerUsed: "groq",
          modelUsed: groqModel,
          providerLabel: `Groq · ${groqModel}`,
          failoverHops,
          repairedSchema,
          failoverNote:
            failoverHops > 0
              ? `Switched automatically to Groq (${groqModel}).`
              : null,
          latencyMs: Date.now() - startedAt,
        };
      } catch (err) {
        failoverHops += 1;
        failures.push(await handleSlotFailure(slotKey, err));
      }
    } else if (hopBudget >= 1000) {
      failures.push("groq:default skipped (circuit open)");
    }
  }

  // Hop 4: OpenRouter fallback
  const openRouterKey = sanitizeHeaderApiKey(process.env.OPENROUTER_API_KEY);
  if (openRouterKey) {
    const hopBudget = getHopTimeout(HOP_TIMEOUTS_MS.openrouter);
    const slotKey = "openrouter:default";
    if (hopBudget >= 1000 && (await canAttemptSlot(slotKey))) {
      const hopDeadlineMs = Date.now() + hopBudget;
      const modelId =
        process.env.OPENROUTER_FALLBACK_MODEL?.trim() ||
        "google/gemini-2.0-flash-exp:free";
      try {
        const { extraction, repairedSchema } = await runWithBoundedRepair({
          providerLabel: "OpenRouter",
          hopDeadlineMs,
          call: (repairPrompt) =>
            callOpenAICompatible({
              provider: "OpenRouter",
              endpoint: "https://openrouter.ai/api/v1/chat/completions",
              apiKey: openRouterKey,
              model: modelId,
              systemInstruction,
              userMessage: repairPrompt ?? wrappedMessage,
              strictSchema: true,
              signal: combinedSignal(
                options.callerSignal,
                hopDeadlineMs - Date.now()
              ),
              extraHeaders: { "X-Title": "BriefReady" },
            }),
        });
        await recordSuccess(slotKey);
        return {
          ok: true,
          extraction,
          providerUsed: "openrouter",
          modelUsed: modelId,
          providerLabel: `OpenRouter · ${modelId}`,
          failoverHops,
          repairedSchema,
          failoverNote:
            failoverHops > 0
              ? `Switched automatically to OpenRouter (${modelId}).`
              : null,
          latencyMs: Date.now() - startedAt,
        };
      } catch (err) {
        failoverHops += 1;
        failures.push(await handleSlotFailure(slotKey, err));
      }
    } else if (hopBudget >= 1000) {
      failures.push("openrouter:default skipped (circuit open)");
    }
  }

  const reason =
    failures.length > 0
      ? `All configured AI providers were unavailable (${failures.slice(0, 3).join("; ")}). Switched to Offline Deterministic Scanner.`
      : "No server AI keys configured. Running Offline Deterministic Scanner. Add your own key in Settings -> AI & Keys.";

  return {
    ok: false,
    reason,
    failoverHops,
    latencyMs: Date.now() - startedAt,
  };
}

export async function routeByokExtraction(options: {
  provider: ProviderId;
  apiKey: string;
  model?: string | null;
  clientMessage: string;
  scopeProfile?: ScopeProfile;
  thinkingLevel?: ThinkingLevel | null;
  callerSignal?: AbortSignal;
}): Promise<RouterSuccessResult> {
  const startedAt = Date.now();
  const cleanKey = sanitizeHeaderApiKey(options.apiKey);
  if (!cleanKey) {
    throw new ClientOrPolicyError("API key is missing or invalid.", 401, "auth");
  }

  try {
    let result;
    if (options.provider === "adaption") {
      result = await runAdaptionExtraction(
        options.clientMessage,
        cleanKey,
        options.model,
        options.scopeProfile,
        options.callerSignal
      );
    } else if (options.provider === "groq") {
      result = await runGroqExtraction(
        options.clientMessage,
        cleanKey,
        options.model,
        options.scopeProfile,
        options.thinkingLevel
      );
    } else if (options.provider === "openrouter") {
      result = await runOpenRouterExtraction(
        options.clientMessage,
        cleanKey,
        options.model,
        options.scopeProfile,
        options.thinkingLevel
      );
    } else if (options.provider === "openai") {
      result = await runOpenAIExtraction(
        options.clientMessage,
        cleanKey,
        options.model,
        options.scopeProfile,
        options.thinkingLevel
      );
    } else {
      result = await runGeminiExtraction(
        options.clientMessage,
        cleanKey,
        options.model,
        options.scopeProfile,
        options.thinkingLevel
      );
    }

    return {
      ok: true,
      extraction: result.extraction,
      providerUsed: options.provider,
      modelUsed: options.model?.trim() || result.providerLabel,
      providerLabel: `${result.providerLabel} (BYOK)`,
      failoverHops: 0,
      repairedSchema: false,
      failoverNote: null,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    if (err instanceof ProviderError) {
      throw new ProviderError(
        sanitizeErrorMessage(err),
        err.status,
        err.kind,
        err.retryAfterMs
      );
    }
    throw new ProviderError(sanitizeErrorMessage(err), 502, "network");
  }
}
