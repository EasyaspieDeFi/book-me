import { describe, expect, it } from "vitest";
import {
  generateToken,
  hashToken,
  LOGIN_TOKEN_TTL_MINUTES,
  loginTokenExpiry,
  looksLikeToken,
  SESSION_TTL_DAYS,
  sessionExpiry,
} from "@/lib/auth/tokens";

describe("generateToken", () => {
  it("is URL-safe, so it survives an email link and a cookie", () => {
    for (let i = 0; i < 50; i++) {
      expect(generateToken()).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it("carries 32 bytes of entropy", () => {
    // base64url of 32 bytes is 43 chars with no padding.
    expect(generateToken()).toHaveLength(43);
  });

  it("never repeats", () => {
    const seen = new Set(Array.from({ length: 1000 }, () => generateToken()));
    expect(seen.size).toBe(1000);
  });

  it("has no shared prefix — unlike a cuid, there is no timestamp to leak", () => {
    const prefixes = new Set(Array.from({ length: 200 }, () => generateToken().slice(0, 8)));
    expect(prefixes.size).toBe(200);
  });

  it("passes its own shape check", () => {
    expect(looksLikeToken(generateToken())).toBe(true);
  });
});

describe("hashToken", () => {
  it("is stable, so a token can be looked up by hash", () => {
    const token = generateToken();
    expect(hashToken(token)).toBe(hashToken(token));
  });

  it("differs for different tokens", () => {
    expect(hashToken("a")).not.toBe(hashToken("b"));
  });

  it("does not contain the token — a database dump must not yield logins", () => {
    const token = generateToken();
    const hash = hashToken(token);
    expect(hash).not.toContain(token);
    expect(hash).toHaveLength(64); // sha256 hex
  });

  it("is not reversible by shape: hashing the hash gives something else again", () => {
    const token = generateToken();
    expect(hashToken(hashToken(token))).not.toBe(hashToken(token));
  });
});

describe("looksLikeToken", () => {
  it("rejects junk before it reaches the database", () => {
    expect(looksLikeToken("")).toBe(false);
    expect(looksLikeToken("short")).toBe(false);
    expect(looksLikeToken("../../etc/passwd")).toBe(false);
    expect(looksLikeToken("a".repeat(200))).toBe(false);
    expect(looksLikeToken("has spaces in it aaaaaaaaaaaaaaaaaaaaa")).toBe(false);
  });
});

describe("expiries", () => {
  const now = new Date("2026-08-13T12:00:00Z");

  it("keeps a magic link short-lived", () => {
    const expiry = loginTokenExpiry(now);
    expect(expiry.getTime() - now.getTime()).toBe(LOGIN_TOKEN_TTL_MINUTES * 60_000);
    expect(LOGIN_TOKEN_TTL_MINUTES).toBeLessThanOrEqual(15);
  });

  it("gives a session a usable but bounded life", () => {
    const expiry = sessionExpiry(now);
    expect(expiry.getTime() - now.getTime()).toBe(SESSION_TTL_DAYS * 24 * 60 * 60_000);
  });

  it("makes a session outlive a login link by a wide margin", () => {
    expect(sessionExpiry(now).getTime()).toBeGreaterThan(loginTokenExpiry(now).getTime());
  });
});
