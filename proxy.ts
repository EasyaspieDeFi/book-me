import { NextResponse, type NextRequest } from "next/server";
import { clientIp, limitKey, rateLimit } from "@/lib/security/rateLimit";
import { isFirstPartyHost, resolveHost } from "@/lib/domains/resolve";

/**
 * Two jobs, both of which have to happen before routing.
 *
 * 1. **Rate limiting** public, unauthenticated GETs. This cannot live in the
 *    page: a page component cannot set an arbitrary status code, so a throttled
 *    request rendered as a page would return 200 and nothing automated could
 *    tell it was being limited. Middleware can return a real 429.
 *
 * 2. **Custom domains.** An artist who bought lucyink.com through us gets their
 *    page at the root of it. Next routes on path alone, so the only place that
 *    can turn a *host* into a route is here.
 *
 * `proxy.ts` is Next 16's replacement for the deprecated `middleware.ts`.
 *
 * Both the limiter's counters and the host cache live in module memory, which
 * needs a single long-lived Node process. Proxy always runs on Node, so that
 * holds by construction — no runtime config needed (setting one is a build
 * error). See lib/security/rateLimit.ts for the multi-instance caveat.
 */
export const config = {
  // Everything except Next's own assets and static files. The host check below
  // returns immediately for our own hostname, so the broadened matcher costs a
  // string comparison on normal traffic rather than a database query.
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml|.*\\.(?:png|jpg|jpeg|gif|svg|webp|avif|ico|css|js|woff2?)$).*)",
  ],
};

/**
 * Paths that keep their meaning on a custom domain.
 *
 * `/book/manage/…` is the link a CLIENT was emailed, and it is not scoped to
 * any artist's handle — rewriting it under one would break every manage link
 * opened from a confirmation email. `/api` and `/_next` are the app's own
 * plumbing and must reach their real routes for server actions and
 * client-side navigation to work at all. `/r/…` is the badge: it has to escape
 * the artist's domain to reach us, which is the entire point of it.
 */
const PASSTHROUGH = ["/api", "/_next", "/book/manage", "/r"];

/** Product surfaces that belong on our hostname, not on the artist's. */
const FIRST_PARTY_ONLY = ["/dashboard", "/login", "/signup"];

/** The app's own origin, or null when APP_URL is unset or unparseable. */
function firstPartyOrigin(): string | null {
  const configured = process.env.APP_URL?.trim();
  if (!configured) return null;
  try {
    return new URL(configured).origin;
  } catch {
    return null;
  }
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/book/manage/")) {
    const result = rateLimit({
      key: limitKey("manage-view", clientIp(request.headers)),
      limit: 30,
      windowSeconds: 300,
    });

    if (!result.ok) {
      return new NextResponse("Too many requests", {
        status: 429,
        headers: {
          "retry-after": String(result.retryAfterSeconds),
          "cache-control": "no-store",
        },
      });
    }
  }

  const host = request.headers.get("host");
  if (isFirstPartyHost(host)) return NextResponse.next();

  const resolved = await resolveHost(host);
  // An unknown host is served as the app itself rather than refused. Someone
  // else's stale DNS record pointed at us is not worth a hard failure, and a
  // deployment whose APP_URL is unset must not 404 its own traffic.
  if (!resolved) return NextResponse.next();

  if (PASSTHROUGH.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return NextResponse.next();
  }

  // Signing in on a customer's domain would set our session cookie there, which
  // is both a security smell and a support ticket when it does not follow them
  // back to book.me. Send them to the real thing instead.
  if (FIRST_PARTY_ONLY.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    const appUrl = firstPartyOrigin();
    // With no APP_URL there is nowhere to send them, and rewriting the host to
    // itself would redirect the request straight back here — a loop. Serving
    // the page on the wrong host is the lesser fault.
    if (!appUrl) return NextResponse.next();

    // Origin taken wholesale rather than host-only: forcing https and dropping
    // the port produces an unreachable URL in development.
    const target = new URL(request.nextUrl.pathname + request.nextUrl.search, appUrl);
    return NextResponse.redirect(target, 308);
  }

  // Already an explicit handle path — /@lucyink and /@lucyink/book/… still
  // resolve on the custom domain, so old links keep working.
  if (pathname.startsWith("/@")) return NextResponse.next();

  const rewritten = new URL(request.nextUrl);
  rewritten.pathname = `/@${resolved.slug}${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(rewritten);
}
