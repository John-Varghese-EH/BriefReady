import { NextRequest, NextResponse } from "next/server";
import { discoverModels, type DiscoverableProvider } from "@/server/model-catalog";
import { probeAdaptionStack } from "@/server/providers/adaption";
import { NO_STORE_HEADERS } from "@/server/http-headers";
import { checkEndpointRateLimit } from "@/server/rate-limit";
import {
  ProviderError,
  hasInvalidApiKeyChars,
  parseProviderId,
  sanitizeHeaderApiKey,
} from "@/server/providers/types";

export async function POST(request: NextRequest) {
  const rate = await checkEndpointRateLimit(request.headers, "models", 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many model requests. Please wait a minute." },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  const rawApiKey = request.headers.get("x-byok-key");
  if (hasInvalidApiKeyChars(rawApiKey)) {
    return NextResponse.json(
      { error: "API key contains invalid characters. Paste a clean ASCII key." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
  const apiKey = sanitizeHeaderApiKey(rawApiKey);
  if (!apiKey) {
    return NextResponse.json(
      { error: "Enter your provider API key first." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const provider = parseProviderId(
    request.headers.get("x-byok-provider")
  ) as DiscoverableProvider;
  const requestedModel =
    request.headers.get("x-byok-model")?.trim().slice(0, 128) || "";

  if (provider === "adaption" && requestedModel.startsWith("stack:")) {
    const probe = await probeAdaptionStack(apiKey, requestedModel);
    return NextResponse.json(
      probe.ok
        ? {
            provider,
            stackVerified: true,
            message: probe.message,
            models: [
              {
                id: requestedModel,
                label: requestedModel,
                strictJsonSchema: false,
                thinking: false,
              },
            ],
          }
        : { error: probe.message, stackVerified: false },
      { status: probe.status, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const models = await discoverModels(provider, apiKey);
    return NextResponse.json(
      { provider, models },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    const message =
      err instanceof ProviderError ? err.message : "Model discovery failed.";
    return NextResponse.json(
      { error: message },
      { status: err instanceof ProviderError ? err.status : 502, headers: NO_STORE_HEADERS }
    );
  }
}
