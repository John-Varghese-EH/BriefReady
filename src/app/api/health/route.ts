import { NextResponse } from "next/server";
import { NO_STORE_HEADERS } from "@/server/http-headers";
import pkg from "../../../../package.json";

const BOOT_TIME_MS = Date.now();

export async function GET() {
  const providers = {
    gemini: Boolean(
      process.env.GEMINI_API_KEYS?.trim() || process.env.GEMINI_API_KEY?.trim()
    ),
    adaption: Boolean(process.env.ADAPTION_API_KEY?.trim()),
    groq: Boolean(process.env.GROQ_API_KEY?.trim()),
    openrouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
  };

  const aiProvidersConfigured = [
    providers.gemini,
    providers.adaption,
    providers.groq,
    providers.openrouter,
    Boolean(process.env.OPENAI_API_KEY?.trim()),
  ].filter(Boolean).length;

  const redisConfigured = Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );

  return NextResponse.json(
    {
      status: "ok",
      service: "briefready",
      version: pkg.version,
      timestamp: new Date().toISOString(),
      uptimeSec: Math.max(0, Math.floor((Date.now() - BOOT_TIME_MS) / 1000)),
      providers,
      redisCircuitBreaker: redisConfigured,
      offlineEngine: true,
      zeroPersistence: true,
      engines: {
        offlineDeterministicScanner: true,
        localPiiScrubber: true,
        aiProvidersConfigured,
        distributedRateLimit: redisConfigured,
      },
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
