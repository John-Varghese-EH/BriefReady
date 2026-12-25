import { NextRequest, NextResponse } from "next/server";
import { testAdaptionConnection } from "@/server/providers/adaption";
import { testGeminiConnection } from "@/server/providers/gemini";
import { testGroqConnection } from "@/server/providers/groq";
import { testOpenAIConnection } from "@/server/providers/openai";
import { testOpenRouterConnection } from "@/server/providers/openrouter";
import {
  hasInvalidApiKeyChars,
  parseProviderId,
  sanitizeHeaderApiKey,
} from "@/server/providers/types";
import { NO_STORE_HEADERS } from "@/server/http-headers";
import { checkEndpointRateLimit } from "@/server/rate-limit";

export async function POST(request: NextRequest) {
  const rate = await checkEndpointRateLimit(request.headers, "test-key", 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, message: "Too many key checks. Please wait a minute." },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  const rawApiKey = request.headers.get("x-byok-key");
  if (hasInvalidApiKeyChars(rawApiKey)) {
    return NextResponse.json(
      { ok: false, message: "API key contains invalid characters. Paste a clean ASCII key." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
  const apiKey = sanitizeHeaderApiKey(rawApiKey);
  const provider = parseProviderId(request.headers.get("x-byok-provider"));
  const model = request.headers.get("x-byok-model")?.trim().slice(0, 128) || null;

  if (!apiKey) {
    return NextResponse.json(
      { ok: false, message: "Please enter an API key first." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    if (provider === "adaption") {
      const result = await testAdaptionConnection(apiKey, model);
      return NextResponse.json(result, {
        status: result.ok ? 200 : 400,
        headers: NO_STORE_HEADERS,
      });
    }
    if (provider === "groq") {
      const result = await testGroqConnection(apiKey, model);
      return NextResponse.json(result, {
        status: result.ok ? 200 : 400,
        headers: NO_STORE_HEADERS,
      });
    }
    if (provider === "openrouter") {
      const result = await testOpenRouterConnection(apiKey);
      return NextResponse.json(result, {
        status: result.ok ? 200 : 400,
        headers: NO_STORE_HEADERS,
      });
    }
    if (provider === "openai") {
      const result = await testOpenAIConnection(apiKey);
      return NextResponse.json(result, {
        status: result.ok ? 200 : 400,
        headers: NO_STORE_HEADERS,
      });
    }
    const result = await testGeminiConnection(apiKey, model);
    return NextResponse.json(result, {
      status: result.ok ? 200 : 400,
      headers: NO_STORE_HEADERS,
    });
  } catch {
    return NextResponse.json(
      { ok: false, message: "Connection check failed." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
