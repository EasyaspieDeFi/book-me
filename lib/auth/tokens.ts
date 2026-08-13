import { createHash, randomBytes } from "node:crypto";

/**
 * Token generation and hashing for magic links and sessions.
 *
 * Both are bearer credentials: whoever holds the raw string is the user. So the
 * database only ever stores SHA-256 of the token — a leaked dump contains
 * nothing that can be used to log in.
 *
 * SHA-256 rather than bcrypt/argon2 on purpose. Those exist to make *guessing*
 * expensive for low-entropy secrets like passwords. These tokens carry 256 bits
 * of CSPRNG entropy, so there is nothing to guess, and a slow hash on every
 * request would only cost latency.
 */

export const LOGIN_TOKEN_TTL_MINUTES = 15;
export const SESSION_TTL_DAYS = 30;

/** 32 random bytes, base64url — URL-safe and safe to put in a cookie. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function loginTokenExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + LOGIN_TOKEN_TTL_MINUTES * 60_000);
}

export function sessionExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60_000);
}

/** Shape check before a database lookup, so junk never reaches Postgres. */
export function looksLikeToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{32,64}$/.test(value);
}
