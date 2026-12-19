import { NextRequest, NextResponse } from "next/server";
import { testGeminiConnection } from "@/server/providers/gemini";
import { testGroqConnection } from "@/server/providers/groq";
import { testOpenRouterConnection } from "@/server/providers/openrouter";
import { ProviderId } from "@/server/providers/types";

export async function POST(request: NextRequest) {
  const apiKey = request.headers.get("x-byok-key")?.trim() || "";
  const provider = (
    request.headers.get("x-byok-provider")?.trim().toLowerCase() || "gemini"
  ) as ProviderId;
  const model = request.headers.get("x-byok-model")?.trim() || null;

  if (!apiKey) {
    return NextResponse.json(
      { ok: false, message: "Please enter an API key first." },
      { status: 400 }
    );
  }

  try {
    if (provider === "groq") {
      const result = await testGroqConnection(apiKey, model);
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }
    if (provider === "openrouter") {
      const result = await testOpenRouterConnection(apiKey);
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }
    const result = await testGeminiConnection(apiKey, model);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch {
    return NextResponse.json(
      { ok: false, message: "Connection check failed." },
      { status: 502 }
    );
  }
}
