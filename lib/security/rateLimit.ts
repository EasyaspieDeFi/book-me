/**
 * Fixed-window rate limiting, in process memory.
 *
 * Scope: this is correct for a single Node process, which is how this deploys
 * today (one systemd service behind Caddy). It is NOT correct across multiple
 * instances — if this ever runs more than one process, the counter has to move
 * to Redis or Postgres. Called out rather than silently assumed.
 *
 * Why it exists before the booking flow does: every public surface here is
 * unauthenticated. Without a limit, one person can enumerate manage tokens or
 * fill an artist's entire calendar with junk bookings, which takes a shop
 * offline for the cost of a shell loop.
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

// Bounded so a flood of unique keys cannot grow the map without limit.
const MAX_KEYS = 10_000;

export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
};

export function rateLimit(params: {
  key: string;
  limit: number;
  windowSeconds: number;
  now?: number;
}): RateLimitResult {
  const now = params.now ?? Date.now();
  const windowMs = params.windowSeconds * 1000;

  const existing = buckets.get(params.key);
  if (!existing || existing.resetAt <= now) {
    if (buckets.size >= MAX_KEYS) evictExpired(now);
    const bucket = { count: 1, resetAt: now + windowMs };
    buckets.set(params.key, bucket);
    return {
      ok: true,
      remaining: params.limit - 1,
      resetAt: bucket.resetAt,
      retryAfterSeconds: 0,
    };
  }

  existing.count += 1;
  const ok = existing.count <= params.limit;
  return {
    ok,
    remaining: Math.max(0, params.limit - existing.count),
    resetAt: existing.resetAt,
    retryAfterSeconds: ok ? 0 : Math.ceil((existing.resetAt - now) / 1000),
  };
}

function evictExpired(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  // Still full of live buckets: drop the oldest to stay bounded. Under a real
  // flood this degrades to letting some requests through rather than leaking.
  if (buckets.size >= MAX_KEYS) {
    const oldest = [...buckets.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
    for (const [key] of oldest.slice(0, Math.floor(MAX_KEYS / 4))) buckets.delete(key);
  }
}

/** Client IP from proxy headers. Caddy sets x-forwarded-for. */
export function clientIp(headers: Headers): string {
  const forwarded = (headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  return forwarded || headers.get("x-real-ip") || "unknown";
}

/** Namespaced key so limits on different actions don't share a bucket. */
export function limitKey(scope: string, identifier: string): string {
  return `${scope}:${identifier}`;
}

/** Test-only: drop all state between cases. */
export function __resetRateLimits(): void {
  buckets.clear();
}
