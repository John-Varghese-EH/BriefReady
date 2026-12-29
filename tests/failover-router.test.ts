import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import { POST as analyzePost } from "@/app/api/analyze/route";
import {
  type CircuitBreakerRedisLike,
  isCircuitOpen,
  resetCircuitBreakerStateForTests,
  setCircuitBreakerRedisForTests,
} from "@/server/circuit-breaker";
import { sanitizeErrorMessage } from "@/server/llm-errors";
import {
  resetRouterCursorForTests,
  routeFreeTierExtraction,
} from "@/server/llm-router";
import {
  type SampleCacheRedisLike,
  resetSampleCacheStateForTests,
  setSampleCacheRedisForTests,
} from "@/server/sample-cache";

const CUSTOM_MSG =
  "We need a 5-page marketing website launched by December 20, 2026. Budget is $4,000.";

const VALID_EXTRACTION = {
  projectTitle: "Marketing Website",
  summary: "5-page site with confirmed budget and target date.",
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
  ],
  questions: [
    {
      id: "q-1",
      priority: "P0",
      pillar: "content_ownership",
      question: "Who is providing copy and images?",
      rationale: "Asset ownership is missing.",
    },
  ],
};

function createFakeRedis() {
  const store = new Map<string, string>();
  const setCalls: Array<{
    key: string;
    value: string | number;
    options?: { ex?: number; exat?: number; nx?: true };
  }> = [];
  const getCalls: string[] = [];

  const client: CircuitBreakerRedisLike & SampleCacheRedisLike = {
    async get<T = unknown>(key: string): Promise<T | null> {
      getCalls.push(key);
      const val = store.get(key);
      return val === undefined ? null : (val as unknown as T);
    },
    async set(key, value, options) {
      setCalls.push({ key, value, options });
      if (options && "nx" in options && options.nx && store.has(key)) {
        return null;
      }
      store.set(key, String(value));
      return "OK";
    },
    async incr(key: string) {
      const next = (Number(store.get(key) ?? "0") || 0) + 1;
      store.set(key, String(next));
      return next;
    },
    async expire() {
      return 1;
    },
    async del(...keys: string[]) {
      for (const k of keys) store.delete(k);
      return keys.length;
    },
  };

  return { store, setCalls, getCalls, client };
}

describe("Enterprise AI Always Working Failover Router", () => {
  beforeEach(() => {
    resetCircuitBreakerStateForTests();
    resetSampleCacheStateForTests();
    resetRouterCursorForTests();
    vi.stubEnv("BRIEFREADY_LOCAL_DEV", "true");
    vi.stubEnv("GEMINI_API_KEYS", "AIzaKeySlot0Test");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("ADAPTION_API_KEY", "pt_live_adaption_test");
    vi.stubEnv("GROQ_API_KEY", "gsk_groq_test_key");
    vi.stubEnv("OPENROUTER_API_KEY", "sk-or-test-key");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetCircuitBreakerStateForTests();
    resetSampleCacheStateForTests();
  });

  it("trips short RPM slot breaker on Gemini 429 PerMinute and fails over to Adaption without retrying same slot", async () => {
    const fakeRedis = createFakeRedis();
    setCircuitBreakerRedisForTests(fakeRedis.client);

    const calledUrls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response("RESOURCE_EXHAUSTED: PerMinute quota exceeded", {
          status: 429,
          headers: { "retry-after": "25" },
        });
      }
      if (url.includes("api.prod.adaptionlabs.ai")) {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(VALID_EXTRACTION) } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await routeFreeTierExtraction({ clientMessage: CUSTOM_MSG });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.providerUsed).toBe("adaption");
    expect(result.modelUsed).toBe("qwen4-35b-a3b");
    expect(
      calledUrls.filter((u) => u.includes("generativelanguage.googleapis.com"))
    ).toHaveLength(1);
    const openCall = fakeRedis.setCalls.find((c) => c.key === "cb:open:gemini:slot0");
    expect(openCall?.options?.ex).toBe(25);
    expect(await isCircuitOpen("gemini:slot0")).toBe(true);
  });

  it("trips daily RPD breaker with exat on Gemini 429 PerDay and skips straight to Adaption", async () => {
    const fakeRedis = createFakeRedis();
    setCircuitBreakerRedisForTests(fakeRedis.client);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response("RESOURCE_EXHAUSTED: PerDay quota exceeded", {
          status: 429,
        });
      }
      if (url.includes("api.prod.adaptionlabs.ai")) {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(VALID_EXTRACTION) } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const first = await routeFreeTierExtraction({ clientMessage: CUSTOM_MSG });
    expect(first.ok).toBe(true);
    const openCall = fakeRedis.setCalls.find((c) => c.key === "cb:open:gemini:slot0");
    expect(typeof openCall?.options?.exat).toBe("number");

    fetchSpy.mockClear();
    // Pre-mark probe lock as held so second call skips Gemini completely
    fakeRedis.store.set("cb:probe:gemini:slot0", "1");
    const second = await routeFreeTierExtraction({ clientMessage: CUSTOM_MSG });
    expect(second.ok).toBe(true);
    expect(
      fetchSpy.mock.calls.some((c) =>
        String(c[0]).includes("generativelanguage.googleapis.com")
      )
    ).toBe(false);
  });

  it("cascades Gemini -> Adaption -> Groq openai/gpt-oss-20b cleanly within budget", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response("PerMinute limit", { status: 429 });
      }
      if (url.includes("api.prod.adaptionlabs.ai")) {
        return new Response("Overloaded", { status: 503 });
      }
      if (url.includes("api.groq.com")) {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(VALID_EXTRACTION) } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await routeFreeTierExtraction({ clientMessage: CUSTOM_MSG });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.providerUsed).toBe("groq");
    expect(result.modelUsed).toBe("openai/gpt-oss-20b");
    expect(result.failoverHops).toBeGreaterThanOrEqual(2);
  });

  it("degrades to Stage 1 offline_deterministic with HTTP 200 when all 4 providers fail", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      return new Response("Upstream overloaded", { status: 503 });
    });

    const req = new NextRequest("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: CUSTOM_MSG }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      mode: string;
      telemetry?: { providerUsed: string; failoverHops: number };
    };
    expect(json.mode).toBe("offline_deterministic");
    expect(json.telemetry?.providerUsed).toBe("offline_deterministic");
    expect((json.telemetry?.failoverHops ?? 0) >= 4).toBe(true);
  });

  it("runs 1 bounded Zod repair turn on malformed output and fails over if repair also fails", async () => {
    let geminiAttempt = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        geminiAttempt += 1;
        if (geminiAttempt === 1) {
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  finishReason: "STOP",
                  content: { parts: [{ text: '{"projectTitle":"Broken"}' }] },
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: { parts: [{ text: JSON.stringify(VALID_EXTRACTION) }] },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const repaired = await routeFreeTierExtraction({ clientMessage: CUSTOM_MSG });
    expect(repaired.ok).toBe(true);
    if (!repaired.ok) return;
    expect(repaired.providerUsed).toBe("gemini");
    expect(repaired.repairedSchema).toBe(true);

    // Persistent failure fails over to Adaption AI
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: { parts: [{ text: '{"projectTitle":"StillBroken"}' }] },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("api.prod.adaptionlabs.ai")) {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(VALID_EXTRACTION) } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const failedOver = await routeFreeTierExtraction({ clientMessage: CUSTOM_MSG });
    expect(failedOver.ok).toBe(true);
    if (!failedOver.ok) return;
    expect(failedOver.providerUsed).toBe("adaption");
  });

  it("fast-fails BYOK 401 without leaking key or tripping shared circuit breakers", async () => {
    const fakeRedis = createFakeRedis();
    setCircuitBreakerRedisForTests(fakeRedis.client);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Invalid key pt_live_byok_secret_xyz", { status: 401 })
    );

    const req = new NextRequest("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-byok-provider": "adaption",
        "x-byok-key": "pt_live_byok_secret_xyz",
      },
      body: JSON.stringify({ text: CUSTOM_MSG }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(401);
    const json = (await res.json()) as { error: string };
    expect(json.error).not.toContain("pt_live_byok_secret_xyz");
    expect(fakeRedis.setCalls).toHaveLength(0);
    expect(sanitizeErrorMessage("Bearer sk-secret123456789?key=AIzaAbCdEf123456")).not.toContain(
      "sk-secret123456789"
    );
  });

  it("caches public sample briefs in Redis and strictly bypasses cache for custom text", async () => {
    const fakeRedis = createFakeRedis();
    setSampleCacheRedisForTests(fakeRedis.client);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: { parts: [{ text: JSON.stringify(VALID_EXTRACTION) }] },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const sample = SAMPLE_BRIEFS[0];
    const req1 = new NextRequest("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: sample.text }),
    });
    const res1 = await analyzePost(req1);
    const json1 = (await res1.json()) as { telemetry?: { cacheHit: boolean } };
    expect(json1.telemetry?.cacheHit).toBe(false);
    expect(fakeRedis.setCalls.some((c) => c.key.startsWith("cache:sample:"))).toBe(
      true
    );

    const callsAfterFirst = fetchSpy.mock.calls.length;
    const req2 = new NextRequest("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: sample.text }),
    });
    const res2 = await analyzePost(req2);
    const json2 = (await res2.json()) as { telemetry?: { cacheHit: boolean } };
    expect(json2.telemetry?.cacheHit).toBe(true);
    expect(fetchSpy.mock.calls.length).toBe(callsAfterFirst);

    // Custom text must bypass Redis read and write completely
    fakeRedis.getCalls.length = 0;
    fakeRedis.setCalls.length = 0;
    const customReq = new NextRequest("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: CUSTOM_MSG }),
    });
    await analyzePost(customReq);
    expect(fakeRedis.getCalls.some((k) => k.startsWith("cache:sample:"))).toBe(false);
    expect(fakeRedis.setCalls.some((c) => c.key.startsWith("cache:sample:"))).toBe(
      false
    );
  });

  it("fails open cleanly when Redis hangs over 500ms", async () => {
    const hangingRedis: CircuitBreakerRedisLike = {
      get: () => new Promise(() => undefined),
      set: () => new Promise(() => undefined),
      incr: () => new Promise(() => undefined),
      expire: () => new Promise(() => undefined),
      del: () => new Promise(() => undefined),
    };
    setCircuitBreakerRedisForTests(hangingRedis);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: { parts: [{ text: JSON.stringify(VALID_EXTRACTION) }] },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const start = Date.now();
    const result = await routeFreeTierExtraction({ clientMessage: CUSTOM_MSG });
    const elapsed = Date.now() - start;
    expect(result.ok).toBe(true);
    expect(elapsed).toBeLessThan(2000);
  });
});
