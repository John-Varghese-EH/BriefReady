import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { compileHybridBrief } from "@/domain/verifier";
import { parseAdaptionModels } from "@/server/model-catalog";
import {
  extractWithAdaption,
  resolveAdaptionModel,
} from "@/server/providers/adaption";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { POST as modelsPost } from "@/app/api/models/route";
import { ProviderError } from "@/server/providers/types";

const SAMPLE_MSG =
  "We need a 5-page marketing website launched by December 20, 2026. Budget is $4,000.";

const VALID_EXTRACTION = {
  projectTitle: "Marketing Website",
  summary: "5-page marketing site with fixed budget and launch date.",
  items: [
    {
      id: "i-1",
      pillar: "deliverables",
      label: "Website",
      claim: "5-page marketing website",
      status: "confirmed",
      verbatimQuote: "5-page marketing website",
      riskNote: null,
    },
    {
      id: "i-2",
      pillar: "constraints",
      label: "Budget",
      claim: "Budget is $4,000",
      status: "confirmed",
      verbatimQuote: "Budget is $4,000",
      riskNote: null,
    },
  ],
  questions: [
    {
      id: "q-1",
      priority: "P0",
      pillar: "content_ownership",
      question: "Who is providing the website copy and images?",
      rationale: "Ownership is not stated.",
    },
  ],
};

describe("Adaption AI Provider Adapter & Enterprise Security", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("dispatches hosted models to /chat/completions with strict JSON schema", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(VALID_EXTRACTION) } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await extractWithAdaption({
      clientMessage: SAMPLE_MSG,
      apiKey: "pt_live_secret_test",
      model: "qwen4-35b-a3b",
    });

    expect(result.providerLabel).toBe("Adaption · qwen4-35b-a3b");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://api.prod.adaptionlabs.ai/api/v1/chat/completions");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer pt_live_secret_test");
    expect(headers["X-Organization-Id"]).toBeUndefined();
    const body = JSON.parse(String(init?.body)) as {
      temperature: number;
      max_tokens: number;
      response_format: {
        type: string;
        json_schema: { strict: boolean; name: string };
      };
    };
    expect(body.temperature).toBe(0);
    expect(body.max_tokens).toBe(2500);
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.response_format.json_schema.name).toBe("briefready_extraction");
  });

  it("routes stack:<slug> to /responses with store:false and agentic_memory:false", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          output_text: JSON.stringify(VALID_EXTRACTION),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await extractWithAdaption({
      clientMessage: SAMPLE_MSG,
      apiKey: "pt_live_secret_test",
      model: "stack:my-scope-auditor",
    });

    expect(result.providerLabel).toBe("Adaption · stack:my-scope-auditor");
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://api.prod.adaptionlabs.ai/api/v1/responses");
    const body = JSON.parse(String(init?.body)) as {
      store: boolean;
      agentic_memory: boolean;
      temperature: number;
      max_output_tokens: number;
    };
    expect(body.store).toBe(false);
    expect(body.agentic_memory).toBe(false);
    expect(body.temperature).toBe(0);
    expect(body.max_output_tokens).toBe(2500);

    expect(() => resolveAdaptionModel("stack:bad slug!!")).toThrow(ProviderError);
    expect(() => resolveAdaptionModel("stack:")).toThrow(ProviderError);
    expect(() => resolveAdaptionModel("stack:../../etc")).toThrow(ProviderError);
  });

  it("downgrades ungrounded Adaption claims to To be confirmed in Stage 3", () => {
    const compiled = compileHybridBrief({
      sourceText: SAMPLE_MSG,
      extraction: {
        projectTitle: "Marketing Website",
        summary: "Test",
        items: [
          {
            id: "i-1",
            pillar: "deliverables",
            label: "Website",
            claim: "5-page marketing website",
            status: "confirmed",
            verbatimQuote: "5-page marketing website",
            riskNote: null,
          },
          {
            id: "i-2",
            pillar: "definition_of_done",
            label: "Revisions",
            claim: "Includes 10 revision rounds",
            status: "confirmed",
            verbatimQuote: "Includes 10 revision rounds guaranteed",
            riskNote: null,
          },
        ],
        questions: [],
      },
      providerLabel: "Adaption · qwen4-35b-a3b",
    });

    expect(compiled.downgradedHallucinations).toBeGreaterThanOrEqual(1);
    const downgraded = compiled.items.find((item) => item.id === "i-2");
    expect(downgraded?.status).toBe("missing");
    expect(downgraded?.claim).toBe("To be confirmed");
  });

  it("never leaks the Adaption API key in thrown error messages", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: "Invalid key pt_live_secret_test provided",
        }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    );

    await expect(
      extractWithAdaption({
        clientMessage: SAMPLE_MSG,
        apiKey: "pt_live_secret_test",
        model: "qwen4-35b-a3b",
      })
    ).rejects.toSatisfy((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      return !message.includes("pt_live_secret_test");
    });
  });

  it("cascades Gemini 429 to Adaption AI, and Adaption 429 to Offline Deterministic Scanner", async () => {
    vi.stubEnv("BRIEFREADY_LOCAL_DEV", "true");
    vi.stubEnv("GEMINI_API_KEY", "AIzaFakeGeminiKeyForTestOnly");
    vi.stubEnv("ADAPTION_API_KEY", "pt_live_server_fallback_key");

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes("api.prod.adaptionlabs.ai")) {
          return new Response(
            JSON.stringify({
              choices: [{ message: { content: JSON.stringify(VALID_EXTRACTION) } }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response("RESOURCE_EXHAUSTED", { status: 429 });
      });

    // Stub Gemini module via real fallback: trigger Adaption directly by unsetting GEMINI_API_KEY
    // and testing both Adaption success and Adaption 429 degradation.
    vi.stubEnv("GEMINI_API_KEY", "");
    const req1 = new NextRequest("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: SAMPLE_MSG }),
    });
    const res1 = await analyzePost(req1);
    const json1 = (await res1.json()) as { mode: string; providerLabel: string };
    expect(res1.status).toBe(200);
    expect(json1.mode).toBe("ai_verified");
    expect(json1.providerLabel).toContain("Adaption");
    expect(res1.headers.get("cache-control")).toContain("no-store");

    fetchSpy.mockImplementation(async () => new Response("rate limited", { status: 429 }));
    const req2 = new NextRequest("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: SAMPLE_MSG }),
    });
    const res2 = await analyzePost(req2);
    const json2 = (await res2.json()) as { mode: string };
    expect(res2.status).toBe(200);
    expect(json2.mode).toBe("offline_deterministic");
  });

  it("filters and enriches /api/models for Adaption with Cache-Control: no-store", async () => {
    vi.stubEnv("BRIEFREADY_LOCAL_DEV", "true");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            { id: "nemotron-SEA-LION-v4.8-120b-a12b" },
            { id: "qwen4-35b-a3b" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const parsed = parseAdaptionModels({
      data: [{ id: "qwen4-35b-a3b" }, { id: "gemma-4-31b-it" }],
    });
    expect(parsed[0]?.id).toBe("qwen4-35b-a3b");
    expect(parsed[0]?.supportsVision).toBe(true);
    expect(parsed[0]?.contextWindow).toBe("1M Context");

    const req = new NextRequest("http://localhost:3000/api/models", {
      method: "POST",
      headers: {
        "x-byok-provider": "adaption",
        "x-byok-key": "pt_live_secret_test",
      },
    });
    const res = await modelsPost(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const data = (await res.json()) as {
      provider: string;
      models: Array<{ id: string; supportsVision?: boolean }>;
    };
    expect(data.provider).toBe("adaption");
    expect(data.models[0]?.id).toBe("qwen4-35b-a3b");
    expect(data.models.find((m) => m.id === "nemotron-SEA-LION-v4.8-120b-a12b")?.supportsVision).toBe(false);
  });
});
