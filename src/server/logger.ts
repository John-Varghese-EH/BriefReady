const REDACTED_KEY_RE =
  /(?:api[-_]?key|token|secret|password|authorization|cookie|credential|x-byok-key)/i;

export interface StructuredLogEntry {
  timestamp: string;
  level: "info" | "warn" | "error";
  event: string;
  route?: string;
  durationMs?: number;
  status?: number;
  meta?: Record<string, unknown>;
}

export function sanitizeLogMeta(
  meta: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (REDACTED_KEY_RE.test(key)) {
      clean[key] = "[REDACTED]";
      continue;
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      clean[key] = sanitizeLogMeta(value as Record<string, unknown>);
    } else if (typeof value === "string" && value.length > 240) {
      clean[key] = `${value.slice(0, 240)}...`;
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

export function buildStructuredLog(
  level: StructuredLogEntry["level"],
  event: string,
  fields?: {
    route?: string;
    durationMs?: number;
    status?: number;
    meta?: Record<string, unknown>;
  }
): StructuredLogEntry {
  return {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...(fields?.route ? { route: fields.route } : {}),
    ...(typeof fields?.durationMs === "number"
      ? { durationMs: Math.max(0, Math.round(fields.durationMs)) }
      : {}),
    ...(typeof fields?.status === "number" ? { status: fields.status } : {}),
    ...(fields?.meta ? { meta: sanitizeLogMeta(fields.meta) } : {}),
  };
}

export function logServerEvent(
  level: StructuredLogEntry["level"],
  event: string,
  fields?: {
    route?: string;
    durationMs?: number;
    status?: number;
    meta?: Record<string, unknown>;
  }
): StructuredLogEntry {
  const entry = buildStructuredLog(level, event, fields);
  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else if (process.env.NODE_ENV !== "test") {
    console.info(line);
  }
  return entry;
}
