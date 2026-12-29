import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildOfflineDeterministicBrief,
  compileHybridBrief,
} from "@/domain/verifier";
import { scanAmbiguities } from "@/domain/scanner";
import { NO_STORE_HEADERS } from "@/server/http-headers";
import { logServerEvent } from "@/server/logger";
import { sanitizeErrorMessage } from "@/server/llm-errors";
import {
  routeByokExtraction,
  routeFreeTierExtraction,
} from "@/server/llm-router";
import { checkEndpointRateLimit, checkFreeTierRateLimit } from "@/server/rate-limit";
import {
  matchPublicSampleBrief,
  readSampleCache,
  writeSampleCache,
} from "@/server/sample-cache";
import {
  ProviderError,
  hasInvalidApiKeyChars,
  parseProviderId,
  parseThinkingLevel,
  sanitizeHeaderApiKey,
} from "@/server/providers/types";

const MAX_ANALYZE_REQUEST_BYTES = 48 * 1024;

const AnalyzeRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Client message cannot be empty.")
    .max(8000, "Message exceeds 8,000-character limit."),
  scopeProfile: z
    .enum(["general", "web_saas", "mobile_app", "ecommerce", "brand_design"])
    .optional(),
  customRiskTerms: z.array(z.string().trim().max(80)).max(50).optional(),
});

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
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
  const byokModel =
    request.headers.get("x-byok-model")?.trim().slice(0, 128) || null;
  const thinkingLevel = parseThinkingLevel(
    request.headers.get("x-byok-thinking-level")
  );

  const isByok = byokKey.length > 0 || hasByokProviderHeader;

  if (isByok) {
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

    if (!byokKey) {
      return NextResponse.json(
        {
          error:
            "BYOK mode is active without an API key. Add your provider key in Settings -> AI & Keys.",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    try {
      const result = await routeByokExtraction({
        provider: rawProvider,
        apiKey: byokKey,
        model: byokModel,
        clientMessage,
        scopeProfile,
        thinkingLevel,
        callerSignal: request.signal,
      });

      const compiled = compileHybridBrief({
        sourceText: clientMessage,
        extraction: result.extraction,
        lexicalMatches,
        providerLabel: result.providerLabel,
        customRiskTerms,
      });

      const telemetry = {
        providerUsed: result.providerUsed,
        modelUsed: result.modelUsed,
        failoverHops: result.failoverHops,
        repairedSchema: result.repairedSchema,
        cacheHit: false,
        latencyMs: Date.now() - startedAt,
        downgradedHallucinations: compiled.downgradedHallucinations,
      };

      logServerEvent("info", "analyze.byok.success", {
        route: "/api/analyze",
        status: 200,
        durationMs: telemetry.latencyMs,
        meta: {
          providerUsed: telemetry.providerUsed,
          modelUsed: telemetry.modelUsed,
          downgradedHallucinations: telemetry.downgradedHallucinations,
        },
      });

      return NextResponse.json(
        { ...compiled, telemetry },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    } catch (err) {
      const status =
        err instanceof ProviderError &&
        [400, 401, 403, 404, 429, 502, 503, 504].includes(err.status)
          ? err.status
          : 502;
      const safeError = sanitizeErrorMessage(err);
      logServerEvent("warn", "analyze.byok.failed", {
        route: "/api/analyze",
        status,
        durationMs: Date.now() - startedAt,
        meta: { provider: rawProvider, error: safeError },
      });
      return NextResponse.json(
        { error: safeError },
        { status, headers: NO_STORE_HEADERS }
      );
    }
  }

  // Free-tier path: public sample-brief cache (exact static sample matches only)
  const sampleId =
    customRiskTerms.length === 0 ? matchPublicSampleBrief(clientMessage) : null;
  if (sampleId) {
    const cached = await readSampleCache(sampleId);
    if (cached) {
      const latencyMs = Date.now() - startedAt;
      logServerEvent("info", "analyze.sample_cache.hit", {
        route: "/api/analyze",
        status: 200,
        durationMs: latencyMs,
        meta: { sampleId },
      });
      return NextResponse.json(
        {
          ...cached,
          telemetry: {
            providerUsed: cached.telemetry?.providerUsed ?? "cache",
            modelUsed: cached.telemetry?.modelUsed ?? cached.providerLabel,
            failoverHops: 0,
            repairedSchema: false,
            cacheHit: true,
            latencyMs,
            downgradedHallucinations: cached.downgradedHallucinations,
          },
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }
  }

  const rate = await checkFreeTierRateLimit(request.headers);
  if (!rate.allowed) {
    const offline = buildOfflineDeterministicBrief(
      clientMessage,
      "Free trial rate limit reached. Switched to Offline Deterministic Scanner (or add your own API key in Settings).",
      customRiskTerms
    );
    return NextResponse.json(offline, { status: 200, headers: NO_STORE_HEADERS });
  }

  const routed = await routeFreeTierExtraction({
    clientMessage,
    scopeProfile,
    callerSignal: request.signal,
  });

  if (!routed.ok) {
    const offline = buildOfflineDeterministicBrief(
      clientMessage,
      routed.reason,
      customRiskTerms
    );
    const latencyMs = Date.now() - startedAt;
    logServerEvent("warn", "analyze.free_tier.offline_fallback", {
      route: "/api/analyze",
      status: 200,
      durationMs: latencyMs,
      meta: { failoverHops: routed.failoverHops },
    });
    return NextResponse.json(
      {
        ...offline,
        telemetry: {
          providerUsed: "offline_deterministic",
          modelUsed: "deterministic",
          failoverHops: routed.failoverHops,
          repairedSchema: false,
          cacheHit: false,
          latencyMs,
          downgradedHallucinations: offline.downgradedHallucinations,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  const compiled = compileHybridBrief({
    sourceText: clientMessage,
    extraction: routed.extraction,
    lexicalMatches,
    providerLabel: routed.providerLabel,
    customRiskTerms,
  });

  const telemetry = {
    providerUsed: routed.providerUsed,
    modelUsed: routed.modelUsed,
    failoverHops: routed.failoverHops,
    repairedSchema: routed.repairedSchema,
    cacheHit: false,
    latencyMs: Date.now() - startedAt,
    downgradedHallucinations: compiled.downgradedHallucinations,
  };

  const payload = routed.failoverNote
    ? { ...compiled, fallbackReason: routed.failoverNote, telemetry }
    : { ...compiled, telemetry };

  if (sampleId) {
    await writeSampleCache(sampleId, payload);
  }

  logServerEvent("info", "analyze.free_tier.success", {
    route: "/api/analyze",
    status: 200,
    durationMs: telemetry.latencyMs,
    meta: {
      providerUsed: telemetry.providerUsed,
      modelUsed: telemetry.modelUsed,
      failoverHops: telemetry.failoverHops,
      repairedSchema: telemetry.repairedSchema,
      cacheHit: false,
      downgradedHallucinations: telemetry.downgradedHallucinations,
    },
  });

  return NextResponse.json(payload, { status: 200, headers: NO_STORE_HEADERS });
}
