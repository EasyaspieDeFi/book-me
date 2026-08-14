import { describe, expect, it } from "vitest";
import {
  PASSWORD_MIN_LENGTH,
  hashPassword,
  validatePassword,
  verifyPassword,
} from "@/lib/auth/password";

describe("hashPassword", () => {
  it("round-trips the password it was given", async () => {
    const hash = await hashPassword("correct horse battery staple");
    await expect(verifyPassword("correct horse battery staple", hash)).resolves.toBe(true);
  });

  it("rejects a near miss", async () => {
    const hash = await hashPassword("correct horse battery staple");
    await expect(verifyPassword("correct horse battery stapl", hash)).resolves.toBe(false);
    await expect(verifyPassword("Correct horse battery staple", hash)).resolves.toBe(false);
    await expect(verifyPassword("", hash)).resolves.toBe(false);
  });

  it("salts, so the same password hashes differently every time", async () => {
    const a = await hashPassword("the same password");
    const b = await hashPassword("the same password");
    expect(a).not.toBe(b);
    // Both still verify — the salt travels inside the hash.
    await expect(verifyPassword("the same password", a)).resolves.toBe(true);
    await expect(verifyPassword("the same password", b)).resolves.toBe(true);
  });

  it("never stores the password in the clear", async () => {
    const hash = await hashPassword("hotramen420");
    expect(hash).not.toContain("hotramen420");
  });

  it("records its cost parameters, so they can be raised later", async () => {
    const hash = await hashPassword("whatever");
    expect(hash.startsWith("scrypt$32768$8$1$")).toBe(true);
    expect(hash.split("$")).toHaveLength(6);
  });

  it("treats different unicode spellings of one password as equal", async () => {
    // é as one codepoint vs e + combining accent. A password manager and a
    // keyboard can disagree about which one they send.
    const hash = await hashPassword("café partout");
    await expect(verifyPassword("café partout", hash)).resolves.toBe(true);
  });
});

describe("verifyPassword", () => {
  it("returns false rather than throwing on a missing or malformed hash", async () => {
    await expect(verifyPassword("anything", null)).resolves.toBe(false);
    await expect(verifyPassword("anything", undefined)).resolves.toBe(false);
    await expect(verifyPassword("anything", "")).resolves.toBe(false);
    await expect(verifyPassword("anything", "not-a-hash")).resolves.toBe(false);
    await expect(verifyPassword("anything", "scrypt$x$y$z$q$r")).resolves.toBe(false);
    // Right shape, absurd cost — must not crash the sign-in route.
    await expect(verifyPassword("anything", "scrypt$99999999$8$1$c2FsdA==$a2V5")).resolves.toBe(false);
  });

  it("rejects a hash whose stored key has been truncated", async () => {
    const hash = await hashPassword("a real password here");
    const parts = hash.split("$");
    parts[5] = parts[5].slice(0, 20);
    await expect(verifyPassword("a real password here", parts.join("$"))).resolves.toBe(false);
  });
});

describe("validatePassword", () => {
  it("accepts a long passphrase", () => {
    expect(validatePassword("a reasonably long passphrase").ok).toBe(true);
  });

  it("rejects anything under the minimum", () => {
    const result = validatePassword("a".repeat(PASSWORD_MIN_LENGTH - 1));
    expect(result.ok).toBe(false);
  });

  it("rejects the passwords that get tried first", () => {
    expect(validatePassword("password123").ok).toBe(false);
    expect(validatePassword("PASSWORD123").ok).toBe(false);
    expect(validatePassword("  password123  ").ok).toBe(false);
  });

  it("rejects one long enough to be a denial of service", () => {
    expect(validatePassword("a".repeat(5000)).ok).toBe(false);
  });
});
