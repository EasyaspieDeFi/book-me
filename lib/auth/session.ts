import "server-only";
import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/db";
import { generateToken, hashToken, looksLikeToken, sessionExpiry } from "./tokens";

/**
 * Session lifecycle. The cookie holds the raw token; the database holds only
 * its hash, so sessions are revocable and a dump is not a set of live logins.
 */

export const SESSION_COOKIE = "bm_session";

export type Artist = {
  userId: string;
  email: string;
  name: string | null;
  shopId: string;
  shopSlug: string;
  shopName: string;
  role: "OWNER" | "ARTIST";
};

/**
 * Whether the session cookie should carry `Secure`.
 *
 * Not `NODE_ENV === "production"`. This app also runs as a production build on
 * a plain-HTTP address on the local network, and a browser silently discards a
 * Secure cookie on any origin that is not HTTPS or localhost — sign-in appears
 * to succeed, the session row is written, and the very next request arrives
 * anonymous. That failure is invisible from the server side.
 *
 * The flag follows the connection instead. `x-forwarded-proto` covers running
 * behind a TLS-terminating proxy, and APP_URL keeps a real HTTPS deployment
 * strict even if that proxy forgets to send the header.
 */
function secureCookie(h: Headers): boolean {
  const forwarded = h.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded) return forwarded === "https";
  if (process.env.APP_URL) return process.env.APP_URL.startsWith("https://");
  return process.env.NODE_ENV === "production";
}

export async function createSession(userId: string): Promise<string> {
  const token = generateToken();
  const h = await headers();

  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt: sessionExpiry(),
      userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
    },
  });

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookie(h),
    path: "/",
    expires: sessionExpiry(),
  });

  return token;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;

  if (token && looksLikeToken(token)) {
    // Delete rather than mark revoked: there is nothing worth keeping here, and
    // a row that cannot authenticate is a row that cannot leak.
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  jar.delete(SESSION_COOKIE);
}

/**
 * The signed-in artist, or null. Resolves the user's shop membership too —
 * every dashboard query is scoped by shopId, so there is no path that reads
 * data without one.
 */
export async function getArtist(): Promise<Artist | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token || !looksLikeToken(token)) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          memberships: {
            select: {
              role: true,
              shop: { select: { id: true, slug: true, name: true } },
            },
            take: 1,
          },
        },
      },
    },
  });

  if (!session) return null;
  if (session.expiresAt <= new Date()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  const membership = session.user.memberships[0];
  if (!membership) return null; // a user with no shop has nothing to sign in to

  return {
    userId: session.user.id,
    email: session.user.email,
    name: session.user.name,
    shopId: membership.shop.id,
    shopSlug: membership.shop.slug,
    shopName: membership.shop.name,
    role: membership.role,
  };
}

/** Removes expired sessions and login tokens. Cheap to call opportunistically. */
export async function pruneExpiredAuth(now: Date = new Date()): Promise<void> {
  await Promise.all([
    prisma.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.loginToken.deleteMany({ where: { expiresAt: { lt: now } } }),
  ]);
}
