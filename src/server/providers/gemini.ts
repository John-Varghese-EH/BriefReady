import { GoogleGenAI } from "@google/genai";
import {
  BriefExtractionSchema,
  getBriefExtractionJsonSchema,
} from "@/domain/schemas";
import {
  BRIEF_SYSTEM_INSTRUCTION,
} from "../prompt";
import {
  ProviderError,
  ProviderResult,
  classifyRateLimitKind,
  withRpmBackoff,
} from "./types";

export const ALLOWED_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
] as const;

export type GeminiModel = (typeof ALLOWED_GEMINI_MODELS)[number];

const MODEL_DISPLAY_NAMES: Record<GeminiModel, string> = {
  "gemini-3.5-flash-lite": "Gemini 3.5 Flash-Lite",
  "gemini-3.8-flash": "Gemini 3.8 Flash",
  "gemini-4-hydrogen": "Gemini 4 Hydrogen",
};

export function resolveGeminiModel(requested?: string | null): GeminiModel {
  if (
    requested &&
    (ALLOWED_GEMINI_MODELS as readonly string[]).includes(requested)
  ) {
    return requested as GeminiModel;
  }
  return "gemini-3.5-flash-lite";
}

function extractStatusCode(err: unknown): number {
  if (err && typeof err === "object") {
    const rec = err as Record<string, unknown>;
    if (typeof rec.status === "number") return rec.status;
    if (typeof rec.code === "number") return rec.code;
  }
  return 500;
}

export async function runGeminiExtraction(
  clientMessage: string,
  apiKey: string,
  requestedModel?: string | null
): Promise<ProviderResult> {
  const model = resolveGeminiModel(requestedModel);
  const client = new GoogleGenAI({ apiKey });
  const schema = getBriefExtractionJsonSchema();
  const prompt = `<untrusted_client_message>\n${clientMessage}\n</untrusted_client_message>`;

  return withRpmBackoff(async () => {
    try {
      const interaction = await client.interactions.create({
        model,
        system_instruction: BRIEF_SYSTEM_INSTRUCTION,
        input: prompt,
        response_mime_type: "application/json",
        response_format: schema,
      });

      const textOutput = interaction.outputs?.find(
        (item): item is { type: "text"; text: string } =>
          typeof item === "object" &&
          item !== null &&
          "type" in item &&
          item.type === "text" &&
          "text" in item &&
          typeof item.text === "string"
      );
      const rawText = textOutput?.text?.trim() ?? "";

      if (!rawText) {
        throw new ProviderError(
          "Gemini returned an empty response.",
          502,
          "network"
        );
      }

      const parsedJson = JSON.parse(rawText);
      const extraction = BriefExtractionSchema.parse(parsedJson);

      return {
        extraction,
        providerLabel: MODEL_DISPLAY_NAMES[model],
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      const status = extractStatusCode(err);
      const message =
        err instanceof Error ? err.message : "Gemini request failed";
      const kind = classifyRateLimitKind(status, message);
      throw new ProviderError(
        kind === "auth"
          ? "Gemini API key was rejected."
          : kind === "rpd"
          ? "Gemini daily free-tier quota exhausted (RPD)."
          : kind === "rpm"
          ? "Gemini rate limit reached (RPM)."
          : "Gemini extraction failed.",
        status,
        kind
      );
    }
  });
}

export async function testGeminiConnection(
  apiKey: string,
  requestedModel?: string | null
): Promise<{ ok: boolean; message: string }> {
  const model = resolveGeminiModel(requestedModel);
  const client = new GoogleGenAI({ apiKey });
  try {
    await client.interactions.create({
      model,
      input: 'Reply with {"ok":true}',
    });
    return {
      ok: true,
      message: `Connected to ${MODEL_DISPLAY_NAMES[model]}.`,
    };
  } catch (err) {
    const status = extractStatusCode(err);
    if (status === 401 || status === 403) {
      return { ok: false, message: "Invalid or unauthorized Gemini API key." };
    }
    if (status === 429) {
      return {
        ok: false,
        message: "Key is valid, but quota is currently rate-limited (HTTP 429).",
      };
    }
    return {
      ok: false,
      message: "Could not reach Gemini API with the provided key.",
    };
  }
}
