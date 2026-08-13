import { NextResponse, type NextRequest } from "next/server";
import { clientIp, limitKey, rateLimit } from "@/lib/security/rateLimit";

/**
 * Rate limiting for public, unauthenticated GETs.
 *
 * `proxy.ts` is Next 16's replacement for the deprecated `middleware.ts`.
 *
 * This lives in middleware rather than in the page because a page component
 * cannot set an arbitrary status code — a throttled request rendered as a page
 * would return 200, and nothing automated could tell it was being limited.
 * Middleware can return a real 429 with Retry-After.
 *
 * The limiter keeps counters in module memory, which needs a single
 * long-lived Node process. Proxy always runs on Node, so that holds by
 * construction — no runtime config needed (setting one is a build error). See
 * lib/security/rateLimit.ts for the multi-instance caveat.
 */
export const config = {
  matcher: ["/book/manage/:path*"],
};

export default function proxy(request: NextRequest) {
  const ip = clientIp(request.headers);
  const result = rateLimit({
    key: limitKey("manage-view", ip),
    limit: 30,
    windowSeconds: 300,
  });

  if (result.ok) return NextResponse.next();

  return new NextResponse("Too many requests", {
    status: 429,
    headers: {
      "retry-after": String(result.retryAfterSeconds),
      "cache-control": "no-store",
    },
  });
}
