import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildOfflineDeterministicBrief,
  compileHybridBrief,
} from "@/domain/verifier";
import { scanAmbiguities } from "@/domain/scanner";
import { NO_STORE_HEADERS } from "@/server/http-headers";
import { checkEndpointRateLimit, checkFreeTierRateLimit } from "@/server/rate-limit";
import {
  DEFAULT_GEMINI_MODEL,
  runGeminiExtraction,
} from "@/server/providers/gemini";
import { runGroqExtraction } from "@/server/providers/groq";
import { runOpenAIExtraction } from "@/server/providers/openai";
import { runOpenRouterExtraction } from "@/server/providers/openrouter";
import {
  ProviderError,
  hasInvalidApiKeyChars,
  parseProviderId,
  parseThinkingLevel,
  sanitizeHeaderApiKey,
} from "@/server/providers/types";

const MAX_ANALYZE_REQUEST_BYTES = 48 * 1024;

const AnalyzeRequestSchema = z.object({
  text: z.string().trim().min(1, "Client message cannot be empty.").max(8000, "Message exceeds 8,000-character limit."),
  scopeProfile: z.enum(["general", "web_saas", "mobile_app", "ecommerce", "brand_design"]).optional(),
  customRiskTerms: z.array(z.string().trim().max(80)).max(50).optional(),
});

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_ANALYZE_REQUEST_BYTES) {
    return NextResponse.json(
      { error: "Request payload exceeds size limit." },
      { status: 413, headers: NO_STORE_HEADERS }
    );
  }

  let body: unknown;
  try {
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_ANALYZE_REQUEST_BYTES) {
      return NextResponse.json(
        { error: "Request payload exceeds size limit." },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsedBody = AnalyzeRequestSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        error:
          parsedBody.error.issues[0]?.message ||
          "Message must be between 1 and 8,000 characters.",
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const clientMessage = parsedBody.data.text;
  const scopeProfile = parsedBody.data.scopeProfile;
  const customRiskTerms = parsedBody.data.customRiskTerms ?? [];
  const lexicalMatches = scanAmbiguities(clientMessage, customRiskTerms);

  // Ephemeral BYOK headers, never logged or persisted
  const rawByokHeader = request.headers.get("x-byok-key");
  if (hasInvalidApiKeyChars(rawByokHeader)) {
    return NextResponse.json(
      { error: "API key contains invalid characters. Paste a clean ASCII key." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
  const byokKey = sanitizeHeaderApiKey(rawByokHeader).slice(0, 512);
  const hasByokProviderHeader = Boolean(
    request.headers.get("x-byok-provider")?.trim()
  );
  const rawProvider = parseProviderId(request.headers.get("x-byok-provider"));
  const byokModel = request.headers.get("x-byok-model")?.trim().slice(0, 128) || null;
  const thinkingLevel = parseThinkingLevel(
    request.headers.get("x-byok-thinking-level")
  );

  const isByok = byokKey.length > 0 || hasByokProviderHeader;

  if (isByok) {
    // High-ceiling BYOK rate limit prevents abuse via arbitrary dummy x-byok-key headers
    const byokRate = await checkEndpointRateLimit(
      request.headers,
      "analyze-byok",
      40,
      60_000
    );
    if (!byokRate.allowed) {
      const offline = buildOfflineDeterministicBrief(
        clientMessage,
        "Request rate limit reached. Switched to Offline Deterministic Scanner.",
        customRiskTerms
      );
      return NextResponse.json(offline, { status: 200, headers: NO_STORE_HEADERS });
    }
  }

  if (!isByok) {
    const rate = await checkFreeTierRateLimit(request.headers);
    if (!rate.allowed) {
      const offline = buildOfflineDeterministicBrief(
        clientMessage,
        "Free trial rate limit reached. Switched to Offline Deterministic Scanner (or add your own API key in Settings).",
        customRiskTerms
      );
      return NextResponse.json(offline, { status: 200, headers: NO_STORE_HEADERS });
    }

    const serverKey = process.env.GEMINI_API_KEY?.trim();
    if (!serverKey) {
      const offline = buildOfflineDeterministicBrief(
        clientMessage,
        "Server trial key not configured. Running Offline Deterministic Scanner. Add your own Gemini, Groq, or OpenRouter key in BYOK Settings for AI extraction.",
        customRiskTerms
      );
      return NextResponse.json(offline, { status: 200, headers: NO_STORE_HEADERS });
    }

    try {
      const result = await runGeminiExtraction(
        clientMessage,
        serverKey,
        DEFAULT_GEMINI_MODEL,
        scopeProfile
      );
      const compiled = compileHybridBrief({
        sourceText: clientMessage,
        extraction: result.extraction,
        lexicalMatches,
        providerLabel: result.providerLabel,
        customRiskTerms,
      });
      return NextResponse.json(compiled, { status: 200, headers: NO_STORE_HEADERS });
    } catch (err) {
      const reason =
        err instanceof ProviderError
          ? `${err.message} Switched to Offline Deterministic Scanner.`
          : "AI extraction unavailable. Switched to Offline Deterministic Scanner.";
      const offline = buildOfflineDeterministicBrief(
        clientMessage,
        reason,
        customRiskTerms
      );
      return NextResponse.json(offline, { status: 200, headers: NO_STORE_HEADERS });
    }
  }

  const tryDemoFallback = async (byokWarning: string) => {
    const rate = await checkFreeTierRateLimit(request.headers);
    const serverKey = process.env.GEMINI_API_KEY?.trim();

    if (rate.allowed && serverKey) {
      try {
        const demoResult = await runGeminiExtraction(
          clientMessage,
          serverKey,
          DEFAULT_GEMINI_MODEL,
          scopeProfile
        );
        const compiled = compileHybridBrief({
          sourceText: clientMessage,
          extraction: demoResult.extraction,
          lexicalMatches,
          providerLabel: `${demoResult.providerLabel} (Trial Fallback)`,
          customRiskTerms,
        });
        return NextResponse.json(
          {
            ...compiled,
            fallbackReason: byokWarning,
            byokFallbackWarning: byokWarning,
          },
          { status: 200, headers: NO_STORE_HEADERS }
        );
      } catch {
        // Fall through to Offline Deterministic Scanner below
      }
    }

    const offline = buildOfflineDeterministicBrief(
      clientMessage,
      `${byokWarning} Switched to Offline Deterministic Scanner.`,
      customRiskTerms
    );
    return NextResponse.json(
      { ...offline, byokFallbackWarning: byokWarning },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  };

  if (!byokKey) {
    return tryDemoFallback(
      "BYOK mode is active without an API key. Temporarily used the trial fallback."
    );
  }

  try {
    let result;
    if (rawProvider === "groq") {
      result = await runGroqExtraction(
        clientMessage,
        byokKey,
        byokModel,
        scopeProfile,
        thinkingLevel
      );
    } else if (rawProvider === "openrouter") {
      result = await runOpenRouterExtraction(
        clientMessage,
        byokKey,
        byokModel,
        scopeProfile,
        thinkingLevel
      );
    } else if (rawProvider === "openai") {
      result = await runOpenAIExtraction(
        clientMessage,
        byokKey,
        byokModel,
        scopeProfile,
        thinkingLevel
      );
    } else {
      result = await runGeminiExtraction(
        clientMessage,
        byokKey,
        byokModel,
        scopeProfile,
        thinkingLevel
      );
    }

    const compiled = compileHybridBrief({
      sourceText: clientMessage,
      extraction: result.extraction,
      lexicalMatches,
      providerLabel: `${result.providerLabel} (BYOK)`,
      customRiskTerms,
    });
    return NextResponse.json(compiled, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    const errDetail =
      err instanceof ProviderError
        ? err.message
        : "BYOK extraction failed or hit its rate limit.";
    return tryDemoFallback(`${errDetail} Temporarily fell back to the trial API.`);
  }
}
