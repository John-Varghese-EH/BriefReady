import { Redis } from "@upstash/redis";

const REDIS_OP_TIMEOUT_MS = 500;
const localOpenUntil = new Map<string, number>();

export interface CircuitBreakerRedisLike {
  get<T = unknown>(key: string): Promise<T | null>;
  set(
    key: string,
    value: string | number,
    options?: { ex?: number; exat?: number; nx?: true }
  ): Promise<unknown>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
}

let cachedRedis: CircuitBreakerRedisLike | null | undefined;
let injectedRedis: CircuitBreakerRedisLike | null | undefined;

function getRedisClient(): CircuitBreakerRedisLike | null {
  if (injectedRedis !== undefined) return injectedRedis;
  if (cachedRedis !== undefined) return cachedRedis;

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    cachedRedis = null;
    return null;
  }

  try {
    cachedRedis = Redis.fromEnv() as unknown as CircuitBreakerRedisLike;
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

export function setCircuitBreakerRedisForTests(
  client: CircuitBreakerRedisLike | null | undefined
): void {
  injectedRedis = client;
}

export function resetCircuitBreakerStateForTests(): void {
  localOpenUntil.clear();
  injectedRedis = undefined;
  cachedRedis = undefined;
}

export async function isCircuitOpen(slotKey: string): Promise<boolean> {
  const now = Date.now();
  const localUntil = localOpenUntil.get(slotKey);
  if (typeof localUntil === "number") {
    if (localUntil > now) {
      return true;
    }
    localOpenUntil.delete(slotKey);
  }

  const redis = getRedisClient();
  if (!redis) return false;

  const val = await withTimeout(redis.get<string | number>(`cb:open:${slotKey}`), null);
  if (val !== null && val !== undefined) {
    const parsedUntil = Number(val);
    if (Number.isFinite(parsedUntil) && parsedUntil > now) {
      localOpenUntil.set(slotKey, parsedUntil);
    }
    return true;
  }
  return false;
}

export async function tripCircuit(
  slotKey: string,
  cooldownSec: number,
  absoluteResetEpochSec?: number
): Promise<void> {
  const nowMs = Date.now();
  const hasAbsolute =
    typeof absoluteResetEpochSec === "number" &&
    Number.isFinite(absoluteResetEpochSec) &&
    absoluteResetEpochSec > Math.floor(nowMs / 1000);

  const openUntilMs = hasAbsolute
    ? Math.floor(absoluteResetEpochSec) * 1000
    : nowMs + Math.max(1, Math.ceil(cooldownSec)) * 1000;

  localOpenUntil.set(slotKey, openUntilMs);

  const redis = getRedisClient();
  if (!redis) return;

  const opts = hasAbsolute
    ? { exat: Math.floor(absoluteResetEpochSec) }
    : { ex: Math.max(1, Math.ceil(cooldownSec)) };

  await withTimeout(redis.set(`cb:open:${slotKey}`, String(openUntilMs), opts), null);
}

export async function recordFailure(
  slotKey: string,
  threshold = 3
): Promise<number> {
  const redis = getRedisClient();
  if (!redis) {
    return 1;
  }

  const failKey = `cb:fail:${slotKey}`;
  const count = await withTimeout(redis.incr(failKey), 0);
  if (count === 1) {
    await withTimeout(redis.expire(failKey, 60), null);
  }
  if (count >= threshold) {
    await tripCircuit(slotKey, 30);
    await withTimeout(redis.del(failKey), null);
  }
  return count;
}

export async function acquireHalfOpenProbe(slotKey: string): Promise<boolean> {
  const redis = getRedisClient();
  if (!redis) {
    const localUntil = localOpenUntil.get(slotKey);
    if (localUntil && localUntil > Date.now()) {
      return false;
    }
    localOpenUntil.set(slotKey, Date.now() + 10_000);
    return true;
  }

  const result = await withTimeout(
    redis.set(`cb:probe:${slotKey}`, "1", { ex: 10, nx: true }),
    null
  );
  return result === "OK" || result === true || result === 1;
}

export async function recordSuccess(slotKey: string): Promise<void> {
  localOpenUntil.delete(slotKey);

  const redis = getRedisClient();
  if (!redis) return;

  await withTimeout(
    redis.del(`cb:fail:${slotKey}`, `cb:open:${slotKey}`),
    null
  );
}
