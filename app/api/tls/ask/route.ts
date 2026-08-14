import { prisma } from "@/lib/db";
import { isFirstPartyHost } from "@/lib/domains/resolve";
import { normalizeHostname } from "@/lib/domains/hostname";
import { clientIp, limitKey, rateLimit } from "@/lib/security/rateLimit";

/**
 * Caddy's on-demand TLS gate.
 *
 * Caddy calls this before issuing a certificate for a hostname it has never
 * seen. Without it, on-demand TLS issues a certificate to ANYONE who points a
 * DNS record at the box — which burns Let's Encrypt rate limits, and hands a
 * stranger a valid certificate served by our origin.
 *
 * Not authenticated, because Caddy cannot authenticate. It is bound to
 * localhost in the Caddyfile instead, so nothing off-box can reach it.
 *
 * **Fails closed.** A database timeout answers 403, never 500 and never 200. A
 * missing certificate is a broken site for one artist; a wrongly issued one is
 * an abuse vector, and a 500 makes Caddy retry into an already-struggling
 * database.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Deliberately NOT the routing predicate in lib/domains/resolve.ts.
 *
 * Routing requires the page to be published; a certificate must not. An artist
 * who unpublishes for a week would otherwise have their certificate expire and
 * come back to a browser security warning instead of a hidden page. The
 * question here is only "do we serve this hostname at all".
 */
const TTL_MS = 300_000;
const MAX_ENTRIES = 5_000;

const decisions = new Map<string, { allow: boolean; expiresAt: number }>();

function cached(host: string): boolean | null {
  const entry = decisions.get(host);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    decisions.delete(host);
    return null;
  }
  return entry.allow;
}

function remember(host: string, allow: boolean): void {
  if (decisions.size >= MAX_ENTRIES) {
    const oldest = decisions.keys().next();
    if (!oldest.done) decisions.delete(oldest.value);
  }
  decisions.set(host, { allow, expiresAt: Date.now() + TTL_MS });
}

function answer(allow: boolean): Response {
  return new Response(null, { status: allow ? 200 : 403 });
}

export async function GET(req: Request): Promise<Response> {
  // Scanners hitting :443 with random SNI make Caddy ask about each one. The
  // limit keeps that noise off the database.
  const limited = rateLimit({
    key: limitKey("tls-ask", clientIp(req.headers)),
    limit: 60,
    windowSeconds: 60,
  });
  if (!limited.ok) return answer(false);

  const requested = new URL(req.url).searchParams.get("domain");
  if (!requested) return answer(false);

  const host = normalizeHostname(requested);
  if (!host) return answer(false);

  // Our own hostnames have explicit site blocks in the Caddyfile with their own
  // certificates. Letting them through here would mean two systems issuing for
  // the same name.
  if (isFirstPartyHost(host)) return answer(false);

  const known = cached(host);
  if (known !== null) return answer(known);

  try {
    const domain = await prisma.customDomain.findUnique({
      where: { hostname: host },
      select: { status: true },
    });

    const allow = domain?.status === "ACTIVE";
    remember(host, allow);
    return answer(allow);
  } catch (error) {
    // Not cached: a database blip is transient, and caching the denial would
    // outlive it and keep a real domain dark for the full TTL.
    console.error(`[tls-ask] lookup failed for ${host}`, error);
    return answer(false);
  }
}
