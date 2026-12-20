import https from "node:https";
import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkEndpointRateLimit } from "@/server/rate-limit";
import {
  type VerifiedPublicHttpsTarget,
  resolveAndPinPublicHttpsUrl,
} from "@/server/url-safety";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
};

const MAX_WEBHOOK_REQUEST_BYTES = 64 * 1024;

const WebhookRequestSchema = z.object({
  webhookUrl: z.string().url().max(500),
  provider: z.enum(["slack", "discord", "custom"]),
  projectTitle: z.string().max(200),
  summary: z.string().max(1000),
  readinessScore: z.number().min(0).max(100),
  providerLabel: z.string().max(120),
  p0Questions: z.array(z.string().max(500)).max(10),
  contradictions: z.array(z.string().max(500)).max(10),
  markdownBrief: z.string().max(16000),
});

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(0, maxLen - 3))}...`;
}

function postJsonToPinnedTarget(
  target: VerifiedPublicHttpsTarget,
  payloadJson: string,
  timeoutMs = 8000
): Promise<{ statusCode: number }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        protocol: "https:",
        hostname: target.hostname,
        servername: isIP(target.hostname) ? undefined : target.hostname,
        port: target.url.port ? Number(target.url.port) : 443,
        path: `${target.url.pathname}${target.url.search}`,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payloadJson),
        },
        lookup: (_host, opts, callback) => {
          if (opts && typeof opts === "object" && opts.all) {
            callback(null, [
              { address: target.address, family: target.family },
            ]);
          } else {
            callback(null, target.address, target.family);
          }
        },
      },
      (res) => {
        res.resume();
        resolve({ statusCode: res.statusCode ?? 0 });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error("Webhook request timed out"));
    });
    req.on("error", reject);
    req.write(payloadJson);
    req.end();
  });
}

export async function POST(request: NextRequest) {
  const rate = await checkEndpointRateLimit(request.headers, "webhook", 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Webhook rate limit reached. Please wait a minute and retry." },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_WEBHOOK_REQUEST_BYTES) {
    return NextResponse.json(
      { error: "Webhook request payload is too large." },
      { status: 413, headers: NO_STORE_HEADERS }
    );
  }

  let body: unknown;
  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_WEBHOOK_REQUEST_BYTES) {
      return NextResponse.json(
        { error: "Webhook request payload is too large." },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = WebhookRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid webhook payload." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const data = parsed.data;
  const pinnedTarget = await resolveAndPinPublicHttpsUrl(data.webhookUrl);
  if (!pinnedTarget) {
    return NextResponse.json(
      { error: "Webhook URL must resolve to a public HTTPS endpoint." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let outboundBody: Record<string, unknown>;
  if (data.provider === "slack") {
    const blockers =
      data.p0Questions.length > 0
        ? data.p0Questions.map((q, i) => `${i + 1}. ${q}`).join("\n")
        : "None";
    outboundBody = {
      text: truncateText(
        `*${data.projectTitle}* | Readiness: ${data.readinessScore}% (${data.providerLabel})\n${data.summary}\n\n*P0 Quote Blockers:*\n${blockers}`,
        3800
      ),
    };
  } else if (data.provider === "discord") {
    const rawBlockers =
      data.p0Questions.length > 0
        ? data.p0Questions.map((q, i) => `${i + 1}. ${q}`).join("\n")
        : "None";
    outboundBody = {
      embeds: [
        {
          title: truncateText(
            `${data.projectTitle} (${data.readinessScore}% Ready)`,
            256
          ),
          description: truncateText(data.summary, 4096),
          fields: [
            {
              name: "P0 Quote Blockers",
              value: truncateText(rawBlockers, 1024),
            },
          ],
        },
      ],
    };
  } else {
    outboundBody = {
      source: "BriefReady",
      projectTitle: data.projectTitle,
      readinessScore: data.readinessScore,
      providerLabel: data.providerLabel,
      summary: data.summary,
      p0Questions: data.p0Questions,
      contradictions: data.contradictions,
      markdown: data.markdownBrief,
    };
  }

  try {
    const { statusCode } = await postJsonToPinnedTarget(
      pinnedTarget,
      JSON.stringify(outboundBody),
      8000
    );

    // Reject HTTP 3xx redirects to prevent redirect-based SSRF
    if (statusCode >= 300 && statusCode < 400) {
      return NextResponse.json(
        { error: "Target webhook redirected; redirects are not permitted." },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    if (statusCode < 200 || statusCode >= 300) {
      return NextResponse.json(
        { error: `Target webhook returned HTTP ${statusCode || 502}.` },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "Failed to deliver webhook safely within timeout." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
