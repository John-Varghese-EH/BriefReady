import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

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

function isSafePublicHttpsUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return false;
  }

  // Block private IPv4 literals
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return false;
    }
  }

  return true;
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = WebhookRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid webhook payload." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (!isSafePublicHttpsUrl(data.webhookUrl)) {
    return NextResponse.json(
      { error: "Webhook URL must be a public HTTPS endpoint." },
      { status: 400 }
    );
  }

  let outboundBody: Record<string, unknown>;
  if (data.provider === "slack") {
    const blockers =
      data.p0Questions.length > 0
        ? data.p0Questions.map((q, i) => `${i + 1}. ${q}`).join("\n")
        : "None";
    outboundBody = {
      text: `*${data.projectTitle}* — Readiness: ${data.readinessScore}% (${data.providerLabel})\n${data.summary}\n\n*P0 Quote Blockers:*\n${blockers}`,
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
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return NextResponse.json(
        { error: `Target webhook returned HTTP ${res.status}.` },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Failed to deliver webhook within timeout." },
      { status: 502 }
    );
  }
}
