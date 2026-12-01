import { sql } from "drizzle-orm";
import { db } from "@/db";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

type MemoryBucket = {
  count: number;
  resetAtMs: number;
};

declare global {
  var __zpvFallbackRateLimits: Map<string, MemoryBucket> | undefined;
}

function consumeMemoryFallback(
  key: string,
  limit: number,
  windowSeconds: number
): RateLimitResult {
  if (!globalThis.__zpvFallbackRateLimits) {
    globalThis.__zpvFallbackRateLimits = new Map<string, MemoryBucket>();
  }
  const map = globalThis.__zpvFallbackRateLimits;
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const existing = map.get(key);

  if (!existing || existing.resetAtMs <= now) {
    map.set(key, { count: 1, resetAtMs: now + windowMs });
    if (map.size > 2000) {
      for (const [k, entry] of map.entries()) {
        if (entry.resetAtMs <= now) map.delete(k);
      }
    }
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSec: windowSeconds,
    };
  }

  const nextCount = existing.count + 1;
  existing.count = nextCount;
  const retryAfterSec = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
  return {
    allowed: nextCount <= limit,
    remaining: Math.max(0, limit - nextCount),
    retryAfterSec,
  };
}

/**
 * Atomic PostgreSQL-backed sliding/fixed window rate limiter shared across serverless instances.
 * Falls back cleanly to process-local memory if Postgres is temporarily unreachable.
 */
export async function consumeRateLimit({
  key,
  limit,
  windowSeconds,
}: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<RateLimitResult> {
  if (!process.env.DATABASE_URL) {
    return consumeMemoryFallback(key, limit, windowSeconds);
  }

  const boundedKey = key.slice(0, 160);
  try {
    const res = await db.execute<{
      count: number;
      retry_after_sec: number;
    }>(sql`
      INSERT INTO public.rate_limits (key, count, reset_at)
      VALUES (${boundedKey}, 1, now() + (${windowSeconds} * interval '1 second'))
      ON CONFLICT (key) DO UPDATE SET
        count = CASE
          WHEN public.rate_limits.reset_at <= now() THEN 1
          ELSE public.rate_limits.count + 1
        END,
        reset_at = CASE
          WHEN public.rate_limits.reset_at <= now() THEN now() + (${windowSeconds} * interval '1 second')
          ELSE public.rate_limits.reset_at
        END
      RETURNING
        count,
        GREATEST(1, CEIL(EXTRACT(EPOCH FROM (reset_at - now()))))::int AS retry_after_sec
    `);

    const row = res.rows[0];
    if (!row) {
      return consumeMemoryFallback(boundedKey, limit, windowSeconds);
    }

    return {
      allowed: row.count <= limit,
      remaining: Math.max(0, limit - row.count),
      retryAfterSec: row.retry_after_sec ?? windowSeconds,
    };
  } catch {
    return consumeMemoryFallback(boundedKey, limit, windowSeconds);
  }
}
