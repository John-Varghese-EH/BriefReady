import { describe, expect, it } from "vitest";
import { GET as getHealth } from "@/app/api/health/route";
import { buildStructuredLog, sanitizeLogMeta } from "@/server/logger";
import {
  filterPaletteCommands,
  type PaletteCommand,
} from "@/components/CommandPalette";

describe("Production Reliability, Security & UX Polish", () => {
  it("GET /api/health returns HTTP 200 with structured status, no-store headers, and zero secrets", async () => {
    const response = await getHealth();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");

    const body = (await response.json()) as {
      status: string;
      service: string;
      version: string;
      uptimeSec: number;
      engines: {
        offlineDeterministicScanner: boolean;
        localPiiScrubber: boolean;
        aiProvidersConfigured: number;
        distributedRateLimit: boolean;
      };
    };

    expect(body.status).toBe("ok");
    expect(body.service).toBe("briefready");
    expect(body.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(body.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(body.engines.offlineDeterministicScanner).toBe(true);
    expect(body.engines.localPiiScrubber).toBe(true);
    expect(typeof body.engines.aiProvidersConfigured).toBe("number");
    // Ensure no raw env keys are ever exposed
    const rawJson = JSON.stringify(body);
    expect(rawJson).not.toMatch(/AIza|gsk_|sk-/);
  });

  it("redacts API keys, tokens, secrets, and authorization headers in structured logs", () => {
    const clean = sanitizeLogMeta({
      provider: "linear",
      apiKey: "lin_api_super_secret",
      apiToken: "jira_secret_123",
      authorization: "Bearer xyz",
      nested: {
        secretKey: "top-secret",
        safeField: "ok",
      },
    });

    expect(clean?.provider).toBe("linear");
    expect(clean?.apiKey).toBe("[REDACTED]");
    expect(clean?.apiToken).toBe("[REDACTED]");
    expect(clean?.authorization).toBe("[REDACTED]");
    expect((clean?.nested as Record<string, unknown>)?.secretKey).toBe(
      "[REDACTED]"
    );
    expect((clean?.nested as Record<string, unknown>)?.safeField).toBe("ok");

    const entry = buildStructuredLog("info", "pm_push_success", {
      route: "/api/pm-push",
      durationMs: 42.7,
      status: 200,
      meta: { token: "hidden", provider: "notion" },
    });
    expect(entry.durationMs).toBe(43);
    expect(entry.meta?.token).toBe("[REDACTED]");
    expect(entry.meta?.provider).toBe("notion");
  });

  it("filters Ctrl+K command palette items by multi-word query and excludes disabled items", () => {
    const commands: PaletteCommand[] = [
      {
        id: "audit",
        label: "Audit Brief",
        section: "Audit",
        keywords: "scan run",
        onSelect: () => {},
      },
      {
        id: "linear",
        label: "Copy Linear Issue Spec",
        section: "Exports",
        keywords: "pm ticket markdown",
        onSelect: () => {},
      },
      {
        id: "undo",
        label: "Undo Last Edit",
        section: "Audit",
        disabled: true,
        onSelect: () => {},
      },
    ];

    expect(filterPaletteCommands(commands, "")).toHaveLength(2);
    const linearMatches = filterPaletteCommands(commands, "linear pm");
    expect(linearMatches.map((c) => c.id)).toEqual(["linear"]);
    expect(filterPaletteCommands(commands, "undo")).toHaveLength(0);
  });
});
