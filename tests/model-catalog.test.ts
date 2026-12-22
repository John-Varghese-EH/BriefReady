import { describe, expect, it } from "vitest";
import {
  supportsStrictJsonSchema,
  supportsThinkingLevel,
} from "@/domain/preferences";
import { discoverModels, parseGeminiModels, parseOpenAICompatibleModels, parseOpenRouterModels } from "@/server/model-catalog";
import { resolveOpenAIModel } from "@/server/providers/openai";
import { parseProviderId, parseThinkingLevel } from "@/server/providers/types";

describe("Key-scoped model discovery", () => {
  it("keeps only Gemini models that support generateContent", () => {
    const models = parseGeminiModels({
      models: [
        {
          name: "models/gemini-4-hydrogen",
          displayName: "Gemini 4 Hydrogen",
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/text-embedding-004",
          displayName: "Embedding",
          supportedGenerationMethods: ["embedContent"],
        },
        {
          name: "models/imagen-3",
          displayName: "Imagen",
          supportedGenerationMethods: ["predict"],
        },
      ],
    });

    expect(models.map((model) => model.id)).toEqual(["gemini-4-hydrogen"]);
    expect(models[0].label).toBe("Gemini 4 Hydrogen");
    expect(models[0].strictJsonSchema).toBe(true);
  });

  it("filters non-chat OpenAI models and keeps reasoning models", () => {
    const models = parseOpenAICompatibleModels(
      {
        data: [
          { id: "gpt-4.1" },
          { id: "gpt-5.1" },
          { id: "text-embedding-3-small" },
          { id: "gpt-4o-mini-audio-preview" },
          { id: "dall-e-3" },
        ],
      },
      "openai"
    );

    expect(models.map((model) => model.id)).toEqual(["gpt-4.1", "gpt-5.1"]);
    expect(models.find((model) => model.id === "gpt-5.1")?.thinking).toBe(true);
    expect(models.find((model) => model.id === "gpt-4.1")?.thinking).toBe(false);
  });

  it("filters Groq transcription models and flags strict schema support", () => {
    const models = parseOpenAICompatibleModels(
      {
        data: [
          { id: "openai/gpt-oss-120b" },
          { id: "qwen/qwen3.8-27b" },
          { id: "whisper-large-v3" },
        ],
      },
      "groq"
    );

    expect(models.map((model) => model.id).sort()).toEqual([
      "openai/gpt-oss-120b",
      "qwen/qwen3.8-27b",
    ]);
    expect(
      models.find((model) => model.id === "openai/gpt-oss-120b")?.strictJsonSchema
    ).toBe(true);
    expect(
      models.find((model) => model.id === "qwen/qwen3.8-27b")?.strictJsonSchema
    ).toBe(false);
  });

  it("keeps only OpenRouter models that accept structured output", () => {
    const models = parseOpenRouterModels({
      data: [
        {
          id: "anthropic/claude-sonnet-4",
          name: "Claude Sonnet 4",
          supported_parameters: ["response_format", "tools"],
        },
        {
          id: "legacy/plain",
          name: "Legacy",
          supported_parameters: ["temperature"],
        },
      ],
    });

    expect(models.map((model) => model.id)).toEqual(["anthropic/claude-sonnet-4"]);
  });

  it("rejects discovery without a usable key", async () => {
    await expect(discoverModels("gemini", "  ")).rejects.toThrow(
      "Enter your provider API key first."
    );
  });
});

describe("Provider and thinking level parsing", () => {
  it("accepts OpenAI and keeps Gemini as the fallback provider", () => {
    expect(parseProviderId("OPENAI")).toBe("openai");
    expect(parseProviderId("unknown-provider")).toBe("gemini");
  });

  it("accepts only known thinking levels", () => {
    expect(parseThinkingLevel("HIGH")).toBe("high");
    expect(parseThinkingLevel("medium")).toBe("medium");
    expect(parseThinkingLevel("ultra")).toBeNull();
    expect(parseThinkingLevel(null)).toBeNull();
  });

  it("shows thinking effort only for models that support it", () => {
    expect(supportsThinkingLevel("gemini", "gemini-3.5-flash-lite")).toBe(true);
    expect(supportsThinkingLevel("gemini", "gemini-4-hydrogen")).toBe(true);
    expect(supportsThinkingLevel("openai", "gpt-5.1")).toBe(true);
    expect(supportsThinkingLevel("openai", "gpt-4.1")).toBe(false);
    expect(supportsThinkingLevel("groq", "openai/gpt-oss-120b")).toBe(true);
    expect(supportsThinkingLevel("groq", "qwen/qwen3.8-27b")).toBe(true);
    expect(supportsThinkingLevel("demo", "gemini-4-hydrogen")).toBe(false);
  });

  it("marks strict JSON schema support per provider and model", () => {
    expect(supportsStrictJsonSchema("gemini", "gemini-4-hydrogen")).toBe(true);
    expect(supportsStrictJsonSchema("openai", "gpt-4.1")).toBe(true);
    expect(supportsStrictJsonSchema("openai", "unknown-model")).toBe(false);
    expect(supportsStrictJsonSchema("groq", "qwen/qwen3.8-27b")).toBe(false);
  });

  it("falls back to the default OpenAI model for empty input", () => {
    expect(resolveOpenAIModel("   ")).toBe("gpt-4.1");
    expect(resolveOpenAIModel("gpt-5.1")).toBe("gpt-5.1");
  });
});
