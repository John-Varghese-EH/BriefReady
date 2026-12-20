import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkEndpointRateLimit } from "@/server/rate-limit";
import { resolveAndVerifyPublicHttpsUrl } from "@/server/url-safety";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
};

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

export async function POST(request: NextRequest) {
  const rate = await checkEndpointRateLimit(request.headers, "webhook", 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Webhook rate limit reached. Please wait a minute and retry." },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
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
  const isSafeTarget = await resolveAndVerifyPublicHttpsUrl(data.webhookUrl);
  if (!isSafeTarget) {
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
      text: `*${data.projectTitle}* | Readiness: ${data.readinessScore}% (${data.providerLabel})\n${data.summary}\n\n*P0 Quote Blockers:*\n${blockers}`,
    };
  } else if (data.provider === "discord") {
    outboundBody = {
      embeds: [
        {
          title: `${data.projectTitle} (${data.readinessScore}% Ready)`,
          description: data.summary,
          fields: [
            {
              name: "P0 Quote Blockers",
              value:
                data.p0Questions.length > 0
                  ? data.p0Questions.map((q, i) => `${i + 1}. ${q}`).join("\n")
                  : "None",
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
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(data.webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(outboundBody),
      redirect: "error",
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return NextResponse.json(
        { error: `Target webhook returned HTTP ${res.status}.` },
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
