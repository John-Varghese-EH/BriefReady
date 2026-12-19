import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildOfflineDeterministicBrief,
  verifyAndCompileBrief,
} from "@/domain/verifier";
import { scanAmbiguities } from "@/domain/scanner";
import { checkFreeTierRateLimit } from "@/server/rate-limit";
import { runGeminiExtraction } from "@/server/providers/gemini";
import { runGroqExtraction } from "@/server/providers/groq";
import { runOpenRouterExtraction } from "@/server/providers/openrouter";
import { ProviderError, ProviderId } from "@/server/providers/types";

const AnalyzeRequestSchema = z.object({
  text: z.string().trim().min(1, "Client message cannot be empty.").max(8000, "Message exceeds 8,000-character limit."),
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
  const lexicalMatches = scanAmbiguities(clientMessage);

  // Ephemeral BYOK headers — never logged or persisted
  const byokKey = request.headers.get("x-byok-key")?.trim() || "";
  const rawProvider = (
    request.headers.get("x-byok-provider")?.trim().toLowerCase() || "gemini"
  ) as ProviderId;
  const byokModel = request.headers.get("x-byok-model")?.trim() || null;

  const isByok = byokKey.length > 0;

  if (!isByok) {
    const rate = await checkFreeTierRateLimit(request.headers);
    if (!rate.allowed) {
      const offline = buildOfflineDeterministicBrief(
        clientMessage,
        "Free demo rate limit reached. Switched to Offline Deterministic Scanner (or add your own API key in Settings)."
      );
      return NextResponse.json(offline, { status: 200 });
    }

    const serverKey = process.env.GEMINI_API_KEY?.trim();
    if (!serverKey) {
      const offline = buildOfflineDeterministicBrief(
        clientMessage,
        "Server demo key not configured. Running Offline Deterministic Scanner — add your own Gemini, Groq, or OpenRouter key in BYOK Settings for AI extraction."
      );
      return NextResponse.json(offline, { status: 200 });
    }

    try {
      const result = await runGeminiExtraction(
        clientMessage,
        serverKey,
        "gemini-3.5-flash-lite"
      );
      const compiled = verifyAndCompileBrief({
        sourceText: clientMessage,
        extraction: result.extraction,
        lexicalMatches,
        mode: "ai_verified",
        providerLabel: result.providerLabel,
      });
      return NextResponse.json(compiled, { status: 200 });
    } catch (err) {
      const reason =
        err instanceof ProviderError
          ? `${err.message} Switched to Offline Deterministic Scanner.`
          : "AI extraction unavailable. Switched to Offline Deterministic Scanner.";
      const offline = buildOfflineDeterministicBrief(clientMessage, reason);
      return NextResponse.json(offline, { status: 200 });
    }
  }

  try {
    let result;
    if (rawProvider === "groq") {
      result = await runGroqExtraction(clientMessage, byokKey, byokModel);
    } else if (rawProvider === "openrouter") {
      result = await runOpenRouterExtraction(clientMessage, byokKey, byokModel);
    } else {
      result = await runGeminiExtraction(clientMessage, byokKey, byokModel);
    }

    const compiled = verifyAndCompileBrief({
      sourceText: clientMessage,
      extraction: result.extraction,
      lexicalMatches,
      mode: "ai_verified",
      providerLabel: `${result.providerLabel} (BYOK)`,
    });
    return NextResponse.json(compiled, { status: 200 });
  } catch (err) {
    const reason =
      err instanceof ProviderError
        ? `${err.message} Switched to Offline Deterministic Scanner.`
        : "BYOK extraction failed. Switched to Offline Deterministic Scanner.";
    const offline = buildOfflineDeterministicBrief(clientMessage, reason);
    return NextResponse.json(offline, { status: 200 });
  }
}
