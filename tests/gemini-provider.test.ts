import { describe, expect, it } from "vitest";
import {
  ALLOWED_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  classifyGeminiError,
  resolveGeminiModel,
  sanitizeApiKey,
} from "@/server/providers/gemini";

describe("Gemini Interactions API Provider & BYOK Key Diagnostics", () => {
  it("defaults to gemini-helium and resolves all allowed Gemini 4 and 3 models", () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-helium");
    expect(resolveGeminiModel(undefined)).toBe("gemini-helium");
    expect(resolveGeminiModel("unknown-model")).toBe("gemini-helium");

    for (const model of ALLOWED_GEMINI_MODELS) {
      expect(resolveGeminiModel(model)).toBe(model);
    }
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
      "gemini-helium"
    );
    expect(badKey400.kind).toBe("auth");
    expect(badKey400.userMessage).toContain("Invalid or unauthorized Gemini API key");

    const model404 = classifyGeminiError(
      Object.assign(new Error("models/gemini-3.5-flash-lite is not found"), {
        status: 404,
      }),
      "gemini-3.5-flash-lite"
    );
    expect(model404.status).toBe(404);
    expect(model404.userMessage).toContain("gemini-helium");

    const quota429 = classifyGeminiError(
      Object.assign(new Error("RESOURCE_EXHAUSTED: daily quota exceeded"), {
        status: 429,
      }),
      "gemini-helium"
    );
    expect(quota429.status).toBe(429);
    expect(quota429.kind).toBe("rpd");
    expect(quota429.userMessage).toContain("Key is valid");
  });
});
