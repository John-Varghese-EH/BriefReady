import { describe, expect, it } from "vitest";
import {
  ALLOWED_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  classifyGeminiError,
  extractInteractionText,
  resolveGeminiModel,
  sanitizeApiKey,
} from "@/server/providers/gemini";

const EXPECTED_GEMINI_MODELS = [
  "gemini-4-hydrogen",
  "gemini-4-neon",
  "gemini-4-carbon",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;

describe("Gemini Interactions API Provider & BYOK Key Diagnostics", () => {
  it("defaults to gemini-4-hydrogen and resolves every expected Gemini 4 and 3 model", () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModel(undefined)).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModel("unknown-model")).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModel("gemini-helium")).toBe("gemini-4-hydrogen");

    // Independently verify ALLOWED_GEMINI_MODELS contains the full expected set
    expect([...ALLOWED_GEMINI_MODELS]).toEqual([...EXPECTED_GEMINI_MODELS]);

    for (const model of EXPECTED_GEMINI_MODELS) {
      expect(resolveGeminiModel(model)).toBe(model);
    }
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
});
