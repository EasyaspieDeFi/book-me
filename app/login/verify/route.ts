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
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const failed = NextResponse.redirect(new URL("/login?error=link", request.url));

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
  return NextResponse.redirect(new URL("/dashboard", request.url));
}
