import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildOfflineDeterministicBrief,
  compileHybridBrief,
} from "@/domain/verifier";
import { scanAmbiguities } from "@/domain/scanner";
import { checkFreeTierRateLimit } from "@/server/rate-limit";
import {
  DEFAULT_GEMINI_MODEL,
  runGeminiExtraction,
} from "@/server/providers/gemini";
import { runGroqExtraction } from "@/server/providers/groq";
import { runOpenRouterExtraction } from "@/server/providers/openrouter";
import { ProviderError, parseProviderId } from "@/server/providers/types";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
};

const AnalyzeRequestSchema = z.object({
  text: z.string().trim().min(1, "Client message cannot be empty.").max(8000, "Message exceeds 8,000-character limit."),
  scopeProfile: z.enum(["general", "web_saas", "mobile_app", "ecommerce", "brand_design"]).optional(),
  customRiskTerms: z.array(z.string().trim().max(80)).max(50).optional(),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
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
      { status: 400 }
    );
  }

  const clientMessage = parsedBody.data.text;
  const scopeProfile = parsedBody.data.scopeProfile;
  const customRiskTerms = parsedBody.data.customRiskTerms ?? [];
  const lexicalMatches = scanAmbiguities(clientMessage, customRiskTerms);

  // Ephemeral BYOK headers, never logged or persisted
  const byokKey = request.headers.get("x-byok-key")?.trim().slice(0, 512) || "";
  const rawProvider = parseProviderId(request.headers.get("x-byok-provider"));
  const byokModel = request.headers.get("x-byok-model")?.trim().slice(0, 128) || null;

  const isByok = byokKey.length > 0;

  if (!isByok) {
    const rate = await checkFreeTierRateLimit(request.headers);
    if (!rate.allowed) {
      const offline = buildOfflineDeterministicBrief(
        clientMessage,
        "Free demo rate limit reached. Switched to Offline Deterministic Scanner (or add your own API key in Settings).",
        customRiskTerms
      );
      return NextResponse.json(offline, { status: 200, headers: NO_STORE_HEADERS });
    }

    const serverKey = process.env.GEMINI_API_KEY?.trim();
    if (!serverKey) {
      const offline = buildOfflineDeterministicBrief(
        clientMessage,
        "Server demo key not configured. Running Offline Deterministic Scanner. Add your own Gemini, Groq, or OpenRouter key in BYOK Settings for AI extraction.",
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

  try {
    let result;
    if (rawProvider === "groq") {
      result = await runGroqExtraction(
        clientMessage,
        byokKey,
        byokModel,
        scopeProfile
      );
    } else if (rawProvider === "openrouter") {
      result = await runOpenRouterExtraction(
        clientMessage,
        byokKey,
        byokModel,
        scopeProfile
      );
    } else {
      result = await runGeminiExtraction(
        clientMessage,
        byokKey,
        byokModel,
        scopeProfile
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
    const reason =
      err instanceof ProviderError
        ? `${err.message} Switched to Offline Deterministic Scanner.`
        : "BYOK extraction failed. Switched to Offline Deterministic Scanner.";
    const offline = buildOfflineDeterministicBrief(
      clientMessage,
      reason,
      customRiskTerms
    );
    return NextResponse.json(offline, { status: 200, headers: NO_STORE_HEADERS });
  }
}
