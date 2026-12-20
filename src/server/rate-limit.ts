import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const limiters = new Map<string, Ratelimit>();
let warnedMissingRedis = false;

interface MemoryBucket {
  timestamps: number[];
}

const memoryBuckets = new Map<string, MemoryBucket>();
const MAX_MEMORY_BUCKETS = 5000;

function getRedisLimiter(scope: string, maxRequests: number, windowMs: number): Ratelimit | null {
  const cacheKey = `${scope}:${maxRequests}:${windowMs}`;
  const existing = limiters.get(cacheKey);
  if (existing) return existing;

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (!url || !token) {
    if (!warnedMissingRedis && process.env.NODE_ENV !== "test") {
      warnedMissingRedis = true;
      console.warn(
        "[BriefReady] UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN missing; using bounded in-memory rate limiter."
      );
    }
    return null;
  }

  const windowSec = Math.max(1, Math.round(windowMs / 1000));
  const instance = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(maxRequests, `${windowSec} s`),
    analytics: false,
    prefix: `briefready:rl:${scope}`,
  });

  limiters.set(cacheKey, instance);
  return instance;
}

function checkMemoryRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetMs: number } {
  const now = Date.now();
  const cutoff = now - windowMs;

  if (memoryBuckets.size > MAX_MEMORY_BUCKETS) {
    for (const [k, bucket] of memoryBuckets.entries()) {
      const active = bucket.timestamps.filter((t) => t > cutoff);
      if (active.length === 0) {
        memoryBuckets.delete(k);
      } else {
        bucket.timestamps = active;
      }
      if (memoryBuckets.size <= MAX_MEMORY_BUCKETS * 0.8) break;
    }
  }

  const bucket = memoryBuckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    return {
      allowed: false,
      remaining: 0,
      resetMs: Math.max(0, oldest + windowMs - now),
    };
  }

  bucket.timestamps.push(now);
  memoryBuckets.set(key, bucket);

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - bucket.timestamps.length),
    resetMs: windowMs,
  };
}

export function extractClientIp(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return "anonymous";
}

export async function checkEndpointRateLimit(
  headers: Headers,
  scope: string,
  maxRequests = 10,
  windowMs = 60_000
): Promise<{
  allowed: boolean;
  remaining: number;
  resetMs: number;
}> {
  if (process.env.NODE_ENV === "test") {
    return { allowed: true, remaining: maxRequests, resetMs: 0 };
  }

  const ip = extractClientIp(headers);
  const instance = getRedisLimiter(scope, maxRequests, windowMs);

  if (!instance) {
    return checkMemoryRateLimit(`${scope}:${ip}`, maxRequests, windowMs);
  }

  try {
    const res = await instance.limit(ip);
    return {
      allowed: res.success,
      remaining: res.remaining,
      resetMs: Math.max(0, res.reset - Date.now()),
    };
  } catch {
    return checkMemoryRateLimit(`${scope}:${ip}`, maxRequests, windowMs);
  }
}

export async function checkFreeTierRateLimit(headers: Headers): Promise<{
  allowed: boolean;
  remaining: number;
  resetMs: number;
}> {
  return checkEndpointRateLimit(headers, "analyze", 10, 60_000);
}
