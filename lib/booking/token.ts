import { randomBytes, timingSafeEqual } from "node:crypto";

/**
 * The manage token is a bearer credential: whoever holds it can cancel or move
 * someone else's appointment. It must be unguessable.
 *
 * It used to be `@default(cuid())`, which is the wrong tool. A cuid is
 * timestamp + sequential counter + machine fingerprint + a short random tail,
 * so tokens minted near each other look like this:
 *
 *   cmsr33s06 0003 8job qnbhlj8u
 *   cmsr33s0e 0007 8job rva5wz7j
 *
 * — same prefix, incrementing counter, identical fingerprint, ~8 random chars.
 * cuid is built for collision resistance, not secrecy.
 *
 * 24 random bytes from a CSPRNG, base64url encoded: 192 bits, URL-safe, no
 * structure to lean on. The Prisma default is deliberately removed so a token
 * can only come from here.
 */
export function newManageToken(): string {
  return randomBytes(24).toString("base64url");
}

/** Cheap shape check before hitting the database on a junk URL. */
export function looksLikeManageToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{16,64}$/.test(value);
}

/**
 * Constant-time comparison, for anywhere a token is checked against a known
 * value rather than looked up by index.
 */
export function tokensMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
