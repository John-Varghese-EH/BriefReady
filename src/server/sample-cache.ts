import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import type { CompiledBrief } from "@/domain/verifier";

export const SCHEMA_VERSION = "v2";
const BASE_TTL_SEC = 86_400;
const REDIS_OP_TIMEOUT_MS = 500;

export interface SampleCacheRedisLike {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: string, options?: { ex?: number }): Promise<unknown>;
}

let cachedRedis: SampleCacheRedisLike | null | undefined;
let injectedRedis: SampleCacheRedisLike | null | undefined;

function normalizeSampleText(text: string): string {
  return text.replace(/\r\n/g, "\n").trim();
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

const PUBLIC_SAMPLE_HASH_MAP = new Map<string, string>(
  SAMPLE_BRIEFS.map((sample) => [
    sha256Hex(normalizeSampleText(sample.text)),
    sample.id,
  ])
);

function getRedisClient(): SampleCacheRedisLike | null {
  if (injectedRedis !== undefined) return injectedRedis;
  if (cachedRedis !== undefined) return cachedRedis;

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    cachedRedis = null;
    return null;
  }

  try {
    cachedRedis = Redis.fromEnv() as unknown as SampleCacheRedisLike;
    return cachedRedis;
  } catch {
    cachedRedis = null;
    return null;
  }
}

async function withTimeout<T>(
  promise: Promise<T>,
  fallback: T,
  timeoutMs = REDIS_OP_TIMEOUT_MS
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function setSampleCacheRedisForTests(
  client: SampleCacheRedisLike | null | undefined
): void {
  injectedRedis = client;
}

export function resetSampleCacheStateForTests(): void {
  injectedRedis = undefined;
  cachedRedis = undefined;
}

export function matchPublicSampleBrief(text: string): string | null {
  const normalized = normalizeSampleText(text);
  if (!normalized) return null;
  const hash = sha256Hex(normalized);
  return PUBLIC_SAMPLE_HASH_MAP.get(hash) ?? null;
}

export function getSampleCacheKey(sampleId: string): string {
  return `cache:sample:${sampleId}:${SCHEMA_VERSION}`;
}

export async function readSampleCache(
  sampleId: string
): Promise<CompiledBrief | null> {
  const redis = getRedisClient();
  if (!redis) return null;

  const raw = await withTimeout(
    redis.get<CompiledBrief | string>(getSampleCacheKey(sampleId)),
    null
  );
  if (!raw) return null;

  try {
    const parsed =
      typeof raw === "string" ? (JSON.parse(raw) as CompiledBrief) : raw;
    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.mode === "ai_verified" &&
      Array.isArray(parsed.items)
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function writeSampleCache(
  sampleId: string,
  brief: CompiledBrief
): Promise<void> {
  const redis = getRedisClient();
  if (!redis) return;
  if (brief.mode !== "ai_verified") return;

  const jitter = Math.floor(Math.random() * Math.floor(BASE_TTL_SEC * 0.1));
  const ttlSec = BASE_TTL_SEC + jitter;

  await withTimeout(
    redis.set(getSampleCacheKey(sampleId), JSON.stringify(brief), {
      ex: ttlSec,
    }),
    null
  );
}
