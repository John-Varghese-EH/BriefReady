import { describe, expect, it } from "vitest";
import {
  ALLOWED_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  TRIAL_GEMINI_FALLBACK_MODELS,
  classifyGeminiError,
  extractInteractionText,
  resolveByokGeminiModel,
  resolveGeminiModel,
  runGeminiExtractionWithFallback,
  sanitizeApiKey,
} from "@/server/providers/gemini";
import { ProviderError } from "@/server/providers/types";
import type { BriefExtraction } from "@/domain/schemas";

const MOCK_EXTRACTION: BriefExtraction = {
  projectTitle: "Test Project",
  summary: "Summary",
  items: [],
  questions: [],
};

const EXPECTED_GEMINI_MODELS = [
  "gemini-4-hydrogen",
  "gemini-helium",
  "gemini-4-neon",
  "gemini-4-carbon",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;

describe("Gemini Interactions API Provider & BYOK Key Diagnostics", () => {
  it("defaults to gemini-4-hydrogen and resolves every expected Gemini 4 and 3 model", () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModel(undefined)).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModel("unknown-model")).toBe("gemini-4-hydrogen");

    // Independently verify ALLOWED_GEMINI_MODELS contains the full BYOK set
    expect([...ALLOWED_GEMINI_MODELS]).toEqual([...EXPECTED_GEMINI_MODELS]);

    for (const model of EXPECTED_GEMINI_MODELS) {
      expect(resolveGeminiModel(model)).toBe(model);
    }

    // Paid-only models must never be in the free-tier trial fallback pool
    expect(TRIAL_GEMINI_FALLBACK_MODELS).not.toContain("gemini-4-carbon");
    expect(TRIAL_GEMINI_FALLBACK_MODELS).not.toContain("gemini-4-neon");
  });

  it("allows any valid custom or discovered model ID in BYOK mode", () => {
    expect(resolveByokGeminiModel("gemini-3.6-flash")).toBe("gemini-3.6-flash");
    expect(resolveByokGeminiModel("models/gemini-4-custom-preview")).toBe(
      "gemini-4-custom-preview"
    );
    expect(resolveByokGeminiModel("  ")).toBe("gemini-4-hydrogen");
    expect(resolveByokGeminiModel("../bad/id")).toBe("gemini-4-hydrogen");
  });

  it("extracts text from output_text, outputs, and model_output steps", () => {
    expect(
      extractInteractionText({ output_text: "  Hello from output_text  " })
    ).toBe("Hello from output_text");

    expect(
      extractInteractionText({
        outputs: [
          { type: "text", text: "Line 1\n" },
          { type: "text", text: "Line 2" },
        ],
      })
    ).toBe("Line 1\nLine 2");

    expect(
      extractInteractionText({
        steps: [
          {
            type: "model_output",
            content: [{ type: "text", text: "Extracted OCR text from step" }],
          },
        ],
      })
    ).toBe("Extracted OCR text from step");

    expect(extractInteractionText({})).toBe("");
  });

  it("sanitizes pasted API keys with stray whitespace or surrounding quotes", () => {
    expect(sanitizeApiKey('  "AIzaSyExampleKey123"  ')).toBe(
      "AIzaSyExampleKey123"
    );
    expect(sanitizeApiKey("'AIzaSySingleQuoted'")).toBe("AIzaSySingleQuoted");
  });

  it("classifies Google HTTP 400 API_KEY_INVALID, 404 model errors, and 429 quota limits accurately", () => {
    const badKey400 = classifyGeminiError(
      Object.assign(new Error("API_KEY_INVALID: API key not valid"), {
        status: 400,
      }),
      "gemini-4-hydrogen"
    );
    expect(badKey400.status).toBe(400);
    expect(badKey400.kind).toBe("auth");
    expect(badKey400.userMessage).toContain("Invalid or unauthorized Gemini API key");

    const model404 = classifyGeminiError(
      Object.assign(new Error("models/gemini-3.5-flash-lite is not found"), {
        status: 404,
      }),
      "gemini-3.5-flash-lite"
    );
    expect(model404.status).toBe(404);
    expect(model404.userMessage).toContain("gemini-4-hydrogen");

    const quota429 = classifyGeminiError(
      Object.assign(new Error("RESOURCE_EXHAUSTED: daily quota exceeded"), {
        status: 429,
      }),
      "gemini-4-hydrogen"
    );
    expect(quota429.status).toBe(429);
    expect(quota429.kind).toBe("rpd");
    expect(quota429.userMessage).toContain("Key is valid");

    const overloaded503 = classifyGeminiError(
      Object.assign(new Error("UNAVAILABLE: model is overloaded"), {
        status: 503,
      }),
      "gemini-4-hydrogen"
    );
    expect(overloaded503.status).toBe(503);
    expect(overloaded503.userMessage).toContain("temporarily overloaded");
    expect(overloaded503.userMessage).not.toContain("Verify your key");
  });

  it("returns directly with no failover note when the primary Flash trial model succeeds", async () => {
    const called: string[] = [];
    const result = await runGeminiExtractionWithFallback("hi", "AIzaTestKey", {
      extractImpl: async (model) => {
        called.push(model);
        return {
          extraction: MOCK_EXTRACTION,
          providerLabel: "Gemini 3.5 Flash-Lite",
        };
      },
    });

    expect(called).toEqual(["gemini-3.5-flash-lite"]);
    expect(result.model).toBe("gemini-3.5-flash-lite");
    expect(result.failoverNote).toBeNull();
    expect(result.failedAttempts).toHaveLength(0);
  });

  it("automatically switches across available Flash models before fallback models on 429, 503, and 404", async () => {
    const called: string[] = [];
    const result = await runGeminiExtractionWithFallback("hi", "AIzaTestKey", {
      extractImpl: async (model) => {
        called.push(model);
        if (model === "gemini-3.5-flash-lite") {
          throw new ProviderError("rate limited", 429, "rpm");
        }
        if (model === "gemini-3.1-flash-lite") {
          throw new ProviderError("overloaded", 503, "network");
        }
        if (model === "gemini-3.8-flash") {
          throw new ProviderError("not available", 404, "network");
        }
        if (model === "gemini-4-hydrogen") {
          return {
            extraction: MOCK_EXTRACTION,
            providerLabel: "Gemini 4 Hydrogen",
          };
        }
        throw new Error(`unexpected model ${model}`);
      },
    });

    expect(called).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-3.8-flash",
      "gemini-4-hydrogen",
    ]);
    expect(result.model).toBe("gemini-4-hydrogen");
    expect(result.failedAttempts).toHaveLength(3);
    expect(result.failoverNote).toContain("Gemini 4 Hydrogen");
    expect(result.failoverNote).toContain("Gemini 3.5 Flash-Lite");
    expect(result.failoverNote).toContain("Gemini 3.1 Flash-Lite");
  });

  it("stops immediately on auth errors without cycling through other models", async () => {
    const called: string[] = [];
    await expect(
      runGeminiExtractionWithFallback("hi", "AIzaBadKey", {
        extractImpl: async (model) => {
          called.push(model);
          throw new ProviderError("API_KEY_INVALID", 401, "auth");
        },
      })
    ).rejects.toThrow("invalid or unauthorized");

    expect(called).toEqual(["gemini-3.5-flash-lite"]);
  });

  it("throws a clear aggregated message when all trial models fail", async () => {
    const called: string[] = [];
    await expect(
      runGeminiExtractionWithFallback("hi", "AIzaTestKey", {
        extractImpl: async (model) => {
          called.push(model);
          throw new ProviderError("quota exhausted", 429, "rpd");
        },
      })
    ).rejects.toThrow("All free trial Gemini models hit usage or daily quota limits");

    expect(called).toEqual([...TRIAL_GEMINI_FALLBACK_MODELS]);
  });
});
