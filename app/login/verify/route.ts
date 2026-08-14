import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { hashToken, looksLikeToken } from "@/lib/auth/tokens";
import { createSession } from "@/lib/auth/session";

/**
 * Consumes a magic link and starts a session.
 *
 * A GET that mutates is normally wrong, but an emailed link can only be a GET.
 * The compensating controls are that the token is single-use, short-lived, and
 * carries 256 bits of entropy.
 */
/**
 * Redirects to a path on the host the browser actually asked for.
 *
 * `request.url` carries the address the server is BOUND to, not the one in the
 * URL bar — a process listening on 0.0.0.0 reports `0.0.0.0` here. Redirecting
 * there sends the browser to a different origin, and the session cookie just
 * set is host-only (no Domain attribute), so it is not sent with the follow-up
 * request and the dashboard bounces straight back to sign-in.
 *
 * Reading Host is safe here in a way it is not when building an emailed link:
 * the path is a constant, so a forged header can only return a visitor to the
 * host they were already on.
 */
function redirectTo(request: NextRequest, path: string): NextResponse {
  const url = new URL(path, request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) {
    url.host = host;
    url.protocol = request.headers.get("x-forwarded-proto") ?? url.protocol;
  }
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const failed = redirectTo(request, "/login?error=link");

  if (!looksLikeToken(token)) return failed;

  // Atomic claim: `usedAt: null` in the WHERE means two concurrent requests
  // cannot both succeed — Postgres lets exactly one row update through.
  // Checking-then-updating would be a race.
  const claimed = await prisma.loginToken.updateMany({
    where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1) return failed;

  const record = await prisma.loginToken.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { email: true },
  });
  if (!record) return failed;

  const user = await prisma.user.findUnique({
    where: { email: record.email },
    select: { id: true, memberships: { select: { id: true }, take: 1 } },
  });
  if (!user || user.memberships.length === 0) return failed;

  await createSession(user.id);
  return redirectTo(request, "/dashboard");
}
