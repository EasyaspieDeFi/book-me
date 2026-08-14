import { prisma } from "@/lib/db";
import { appHostname, canonicalTarget, normalizeHostname } from "./hostname";

/**
 * Host → page, for every public request.
 *
 * This is the hottest lookup in the app: it runs in the proxy ahead of routing,
 * on requests that have not yet been proven to be for anything real. Two things
 * keep it cheap.
 *
 * First, our own hostname short-circuits before touching the database — the
 * overwhelming majority of traffic is book.me itself, and that path does no
 * query at all.
 *
 * Second, results are memoised for a minute, negatives included. Negative
 * caching is the one that matters: a host that resolves nowhere is almost
 * always a scanner or a stale DNS record pointed at us by someone who has left,
 * and without it each of those is an unbounded stream of database round-trips.
 *
 * A minute is short enough that a domain going live feels immediate to the
 * artist who just bought it, and long enough to flatten a burst.
 */

export type HostResolution = { slug: string } | null;

const TTL_MS = 60_000;

type CacheEntry = { value: HostResolution; expiresAt: number };

/**
 * Module-memory cache, the same trade-off as lib/security/rateLimit.ts: one
 * long-lived Node process per instance, so a multi-instance deployment caches
 * per instance rather than globally. That is fine — entries are independent and
 * self-expiring, and the database stays authoritative.
 */
const cache = new Map<string, CacheEntry>();

/** Bounded so a flood of unknown hosts cannot grow the map without limit. */
const MAX_ENTRIES = 5_000;

function readCache(host: string): CacheEntry | undefined {
  const entry = cache.get(host);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(host);
    return undefined;
  }
  return entry;
}

function writeCache(host: string, value: HostResolution): void {
  if (cache.size >= MAX_ENTRIES) {
    // Oldest insertion first — Map preserves it, and an approximate eviction is
    // enough for a cache whose entries all expire within a minute anyway.
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(host, { value, expiresAt: Date.now() + TTL_MS });
}

/** Drops a host from the cache, so a change in the dashboard shows up at once. */
export function forgetHost(hostname: string): void {
  cache.delete(normalizeHostname(hostname));
}

/** True for hosts the app serves as itself, rather than on someone's behalf. */
export function isFirstPartyHost(rawHost: string | null | undefined): boolean {
  const host = normalizeHostname(rawHost);
  if (!host) return true;

  const ours = new Set([appHostname(), canonicalTarget()]);
  if (ours.has(host)) return true;

  // Bare localhost and 127.0.0.1 in development, plus any *.localhost alias.
  if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost")) return true;

  return false;
}

/**
 * The page a custom host serves, or null.
 *
 * Only ACTIVE domains resolve. One still REGISTERING has no certificate and no
 * DNS yet, and one that FAILED must not quietly start serving because a later
 * row happened to reference the same page.
 */
export async function resolveHost(rawHost: string | null | undefined): Promise<HostResolution> {
  const host = normalizeHostname(rawHost);
  if (!host || isFirstPartyHost(host)) return null;

  const cached = readCache(host);
  if (cached) return cached.value;

  const domain = await prisma.customDomain.findUnique({
    where: { hostname: host },
    select: { status: true, page: { select: { slug: true, isPublished: true } } },
  });

  const value: HostResolution =
    domain?.status === "ACTIVE" && domain.page?.isPublished ? { slug: domain.page.slug } : null;

  writeCache(host, value);
  return value;
}
