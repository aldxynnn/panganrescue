export interface RateLimitConfig {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAt: number;
  retryAfterSec: number;
}

interface BucketEntry {
  timestamps: number[];
}

const buckets = new Map<string, BucketEntry>();
const MAX_BUCKETS = 2000;

function pruneStaleBuckets(now: number, maxWindowMs: number): void {
  if (buckets.size < MAX_BUCKETS) {
    return;
  }
  const cutoff = now - maxWindowMs;
  for (const [key, entry] of buckets.entries()) {
    const latest = entry.timestamps[entry.timestamps.length - 1] ?? 0;
    if (latest < cutoff) {
      buckets.delete(key);
    }
  }
  // Enforce hard upper bound even under spoofed IP floods within the active window (LRU/FIFO eviction)
  while (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) {
      break;
    }
    buckets.delete(oldestKey);
  }
}

/**
 * In-memory sliding-window rate limiter keyed by scope + actor/IP identifier.
 * Deterministic and testable via optional `now` parameter.
 */
export function checkRateLimit(
  key: string,
  config: RateLimitConfig,
  now: number = Date.now(),
): RateLimitResult {
  const { limit, windowMs } = config;
  const windowStart = now - windowMs;

  if (!buckets.has(key)) {
    pruneStaleBuckets(now, windowMs);
  }

  const existing = buckets.get(key);
  const recent = existing ? existing.timestamps.filter((ts) => ts > windowStart) : [];

  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    const resetAt = oldest + windowMs;
    const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000));
    buckets.delete(key);
    buckets.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      limit,
      resetAt,
      retryAfterSec,
    };
  }

  recent.push(now);
  buckets.delete(key);
  buckets.set(key, { timestamps: recent });

  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    limit,
    resetAt: now + windowMs,
    retryAfterSec: 0,
  };
}

/**
 * Checks multiple rate-limit keys (e.g. both user ID and client IP).
 * Rejects if any bucket is exhausted without consuming from the remaining buckets if already blocked.
 */
export function checkCompositeRateLimit(
  keys: readonly string[],
  config: RateLimitConfig,
  now: number = Date.now(),
): RateLimitResult {
  const uniqueKeys = Array.from(new Set(keys.filter((k) => k.trim().length > 0)));
  const windowStart = now - config.windowMs;

  for (const key of uniqueKeys) {
    const existing = buckets.get(key);
    const recent = existing ? existing.timestamps.filter((ts) => ts > windowStart) : [];
    if (recent.length >= config.limit) {
      const oldest = recent[0] ?? now;
      const resetAt = oldest + config.windowMs;
      buckets.set(key, { timestamps: recent });
      return {
        allowed: false,
        remaining: 0,
        limit: config.limit,
        resetAt,
        retryAfterSec: Math.max(1, Math.ceil((resetAt - now) / 1000)),
      };
    }
  }

  let minRemaining = config.limit;
  for (const key of uniqueKeys) {
    const result = checkRateLimit(key, config, now);
    if (result.remaining < minRemaining) {
      minRemaining = result.remaining;
    }
  }

  return {
    allowed: true,
    remaining: minRemaining,
    limit: config.limit,
    resetAt: now + config.windowMs,
    retryAfterSec: 0,
  };
}

export function extractClientIp(request: Request): string {
  const vercelForwarded = request.headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) {
      return first;
    }
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) {
    return realIp;
  }

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) {
      return first;
    }
  }

  return "unknown";
}

export function resetRateLimitBuckets(): void {
  buckets.clear();
}
