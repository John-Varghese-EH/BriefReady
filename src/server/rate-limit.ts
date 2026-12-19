import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

let limiter: Ratelimit | null = null;
let warnedMissingRedis = false;

function getLimiter(): Ratelimit | null {
  if (limiter) return limiter;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    if (!warnedMissingRedis && process.env.NODE_ENV !== "test") {
      warnedMissingRedis = true;
      console.warn(
        "[BriefReady] UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN missing; free-tier rate limiting bypassed in local dev."
      );
    }
    return null;
  }

  limiter = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(10, "1 m"),
    analytics: false,
    prefix: "briefready:rl",
  });

  return limiter;
}

export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "anonymous";
}

export async function checkFreeTierRateLimit(headers: Headers): Promise<{
  allowed: boolean;
  remaining: number;
  resetMs: number;
}> {
  const instance = getLimiter();
  if (!instance) {
    return { allowed: true, remaining: 10, resetMs: 0 };
  }

  const ip = extractClientIp(headers);
  const res = await instance.limit(ip);
  return {
    allowed: res.success,
    remaining: res.remaining,
    resetMs: Math.max(0, res.reset - Date.now()),
  };
}
