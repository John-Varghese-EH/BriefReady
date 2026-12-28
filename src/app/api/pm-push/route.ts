import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { NO_STORE_HEADERS } from "@/server/http-headers";
import { logServerEvent } from "@/server/logger";
import { checkEndpointRateLimit } from "@/server/rate-limit";

const MAX_PM_PUSH_BYTES = 48 * 1024;
const JIRA_DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.atlassian\.net$/i;

export function isAllowedJiraDomain(domain: string): boolean {
  const cleaned = domain
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "");
  return JIRA_DOMAIN_RE.test(cleaned);
}

const BasePayloadSchema = z.object({
  projectTitle: z.string().trim().min(1).max(200),
  summary: z.string().trim().max(1500),
  readinessScore: z.number().min(0).max(100),
  markdownBody: z.string().trim().min(1).max(20000),
  checklistTitles: z.array(z.string().max(300)).max(30).default([]),
});

const LinearPushSchema = BasePayloadSchema.extend({
  provider: z.literal("linear"),
  apiKey: z.string().trim().min(8).max(300),
  teamId: z.string().trim().min(2).max(120),
});

const NotionPushSchema = BasePayloadSchema.extend({
  provider: z.literal("notion"),
  apiKey: z.string().trim().min(8).max(300),
  parentPageId: z.string().trim().min(8).max(120),
});

const JiraPushSchema = BasePayloadSchema.extend({
  provider: z.literal("jira"),
  siteDomain: z.string().trim().min(10).max(120),
  email: z.string().trim().email().max(160),
  apiToken: z.string().trim().min(8).max(400),
  projectKey: z
    .string()
    .trim()
    .regex(/^[A-Z][A-Z0-9_]{1,15}$/, "Invalid Jira project key (e.g. PROJ)"),
});

export const PmPushRequestSchema = z.discriminatedUnion("provider", [
  LinearPushSchema,
  NotionPushSchema,
  JiraPushSchema,
]);

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 10_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      redirect: "error",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const rate = await checkEndpointRateLimit(
    request.headers,
    "pm-push",
    12,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "PM push rate limit reached. Wait a minute and try again." },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_PM_PUSH_BYTES) {
    return NextResponse.json(
      { error: "Request payload exceeds the 48 KB limit." },
      { status: 413, headers: NO_STORE_HEADERS }
    );
  }

  let body: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_PM_PUSH_BYTES) {
      return NextResponse.json(
        { error: "Request payload exceeds the 48 KB limit." },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = PmPushRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid PM connector payload." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const data = parsed.data;

  try {
    if (data.provider === "linear") {
      const gql = {
        query:
          "mutation CreateIssue($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier url } } }",
        variables: {
          input: {
            teamId: data.teamId,
            title: `[BriefReady ${Math.round(data.readinessScore)}%] ${data.projectTitle}`,
            description: data.markdownBody.slice(0, 16000),
          },
        },
      };
      const res = await fetchWithTimeout("https://api.linear.app/graphql", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: data.apiKey,
        },
        body: JSON.stringify(gql),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: {
          issueCreate?: {
            success?: boolean;
            issue?: { id?: string; identifier?: string; url?: string };
          };
        };
        errors?: Array<{ message?: string }>;
      };
      if (!res.ok || !json.data?.issueCreate?.success) {
        return NextResponse.json(
          {
            error:
              json.errors?.[0]?.message ||
              `Linear rejected the request (HTTP ${res.status}). Check your API key and Team ID.`,
          },
          { status: res.status === 401 ? 401 : 502, headers: NO_STORE_HEADERS }
        );
      }
      logServerEvent("info", "pm_push_success", {
        route: "/api/pm-push",
        durationMs: Date.now() - startedAt,
        status: 200,
        meta: { provider: "linear" },
      });
      return NextResponse.json(
        {
          ok: true,
          provider: "linear",
          identifier: json.data.issueCreate.issue?.identifier ?? "",
          url: json.data.issueCreate.issue?.url ?? "",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (data.provider === "notion") {
      const blocks = [
        {
          object: "block",
          type: "callout",
          callout: {
            rich_text: [
              {
                type: "text",
                text: {
                  content: `Readiness Score: ${Math.round(data.readinessScore)}% | ${data.summary}`.slice(
                    0,
                    1800
                  ),
                },
              },
            ],
          },
        },
        ...data.checklistTitles.slice(0, 20).map((title) => ({
          object: "block",
          type: "to_do",
          to_do: {
            checked: false,
            rich_text: [{ type: "text", text: { content: title.slice(0, 300) } }],
          },
        })),
      ];

      const res = await fetchWithTimeout("https://api.notion.com/v1/pages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${data.apiKey}`,
          "Notion-Version": "2022-06-28",
        },
        body: JSON.stringify({
          parent: { page_id: data.parentPageId.replace(/-/g, "") },
          properties: {
            title: {
              title: [
                {
                  text: {
                    content: `${data.projectTitle} (${Math.round(data.readinessScore)}% Ready)`.slice(
                      0,
                      200
                    ),
                  },
                },
              ],
            },
          },
          children: blocks,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        message?: string;
      };
      if (!res.ok || !json.id) {
        return NextResponse.json(
          {
            error:
              json.message ||
              `Notion rejected the request (HTTP ${res.status}). Check your integration token and Parent Page ID.`,
          },
          { status: res.status === 401 ? 401 : 502, headers: NO_STORE_HEADERS }
        );
      }
      return NextResponse.json(
        {
          ok: true,
          provider: "notion",
          id: json.id,
          url: json.url ?? "",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    // Jira Cloud (strict *.atlassian.net allowlist)
    const cleanDomain = data.siteDomain
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/.*$/, "")
      .toLowerCase();
    if (!isAllowedJiraDomain(cleanDomain)) {
      return NextResponse.json(
        {
          error:
            "Jira site domain must be an official Atlassian Cloud host (e.g. your-team.atlassian.net).",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const authToken = Buffer.from(
      `${data.email}:${data.apiToken}`,
      "utf8"
    ).toString("base64");

    const jiraPayload = {
      fields: {
        project: { key: data.projectKey },
        summary: `[BriefReady ${Math.round(data.readinessScore)}%] ${data.projectTitle}`.slice(
          0,
          240
        ),
        issuetype: { name: "Task" },
        description: {
          type: "doc",
          version: 1,
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: data.markdownBody.slice(0, 12000),
                },
              ],
            },
          ],
        },
      },
    };

    const res = await fetchWithTimeout(
      `https://${cleanDomain}/rest/api/3/issue`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Basic ${authToken}`,
        },
        body: JSON.stringify(jiraPayload),
      }
    );
    const json = (await res.json().catch(() => ({}))) as {
      key?: string;
      errorMessages?: string[];
    };
    if (!res.ok || !json.key) {
      return NextResponse.json(
        {
          error:
            json.errorMessages?.[0] ||
            `Jira rejected the request (HTTP ${res.status}). Check your domain, email, API token, and project key.`,
        },
        { status: res.status === 401 ? 401 : 502, headers: NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      {
        ok: true,
        provider: "jira",
        key: json.key,
        url: `https://${cleanDomain}/browse/${json.key}`,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    logServerEvent("warn", "pm_push_network_error", {
      route: "/api/pm-push",
      durationMs: Date.now() - startedAt,
      status: 502,
      meta: { provider: data.provider },
    });
    return NextResponse.json(
      { error: "Unable to reach PM provider safely within timeout." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
