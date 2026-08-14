import { afterEach, describe, expect, it } from "vitest";
import {
  appHostname,
  canonicalTarget,
  isApex,
  isReservedHostname,
  normalizeHostname,
  registrableDomain,
  validateHostname,
} from "@/lib/domains/hostname";

const ORIGINAL = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL };
});

describe("normalizeHostname", () => {
  it("strips scheme, path, port, case and trailing dot", () => {
    expect(normalizeHostname("HTTPS://Lucyink.COM:8443/book/1")).toBe("lucyink.com");
    expect(normalizeHostname("lucyink.com.")).toBe("lucyink.com");
  });

  it("returns empty string for nothing, rather than throwing", () => {
    expect(normalizeHostname(null)).toBe("");
    expect(normalizeHostname(undefined)).toBe("");
    expect(normalizeHostname("   ")).toBe("");
  });
});

describe("validateHostname", () => {
  it("accepts a normal domain", () => {
    const result = validateHostname("  LucyInk.com ");
    expect(result).toEqual({ ok: true, hostname: "lucyink.com" });
  });

  it("requires a TLD", () => {
    const result = validateHostname("lucyink");
    expect(result.ok).toBe(false);
  });

  it("rejects labels that start or end with a dash", () => {
    expect(validateHostname("-lucyink.com").ok).toBe(false);
    expect(validateHostname("lucyink-.com").ok).toBe(false);
    // A dash in the middle is legal and common.
    expect(validateHostname("lucy-ink.com").ok).toBe(true);
  });

  it("rejects empty labels and non-ASCII", () => {
    expect(validateHostname("lucy..com").ok).toBe(false);
    expect(validateHostname("lucyínk.com").ok).toBe(false);
  });

  it("rejects a label over 63 characters", () => {
    expect(validateHostname(`${"a".repeat(64)}.com`).ok).toBe(false);
    expect(validateHostname(`${"a".repeat(63)}.com`).ok).toBe(true);
  });
});

describe("registrableDomain", () => {
  it("drops subdomains — a subdomain is not something you can buy", () => {
    expect(registrableDomain("www.lucyink.com")).toBe("lucyink.com");
    expect(registrableDomain("book.studio.lucyink.com")).toBe("lucyink.com");
  });

  it("leaves an apex alone", () => {
    expect(registrableDomain("lucyink.com")).toBe("lucyink.com");
  });

  it("keeps three labels for known two-label suffixes", () => {
    expect(registrableDomain("lucyink.co.uk")).toBe("lucyink.co.uk");
    expect(registrableDomain("www.lucyink.co.uk")).toBe("lucyink.co.uk");
    expect(registrableDomain("shop.lucyink.com.au")).toBe("lucyink.com.au");
  });
});

describe("isApex", () => {
  it("distinguishes the registrable domain from a subdomain of it", () => {
    expect(isApex("lucyink.com")).toBe(true);
    expect(isApex("www.lucyink.com")).toBe(false);
    expect(isApex("lucyink.co.uk")).toBe(true);
  });
});

describe("isReservedHostname", () => {
  it("refuses to sell our own hostname or anything under it", () => {
    process.env.APP_URL = "https://book.me";
    expect(isReservedHostname("book.me")).toBe(true);
    expect(isReservedHostname("lucyink.book.me")).toBe(true);
  });

  it("refuses the CNAME target, which would shadow every customer domain", () => {
    process.env.APP_URL = "https://book.me";
    process.env.DOMAIN_CNAME_TARGET = "edge.bookme.app";
    expect(isReservedHostname("edge.bookme.app")).toBe(true);
  });

  it("allows an ordinary customer domain", () => {
    process.env.APP_URL = "https://book.me";
    expect(isReservedHostname("lucyink.com")).toBe(false);
  });

  it("treats an empty host as reserved rather than buyable", () => {
    expect(isReservedHostname("")).toBe(true);
  });
});

describe("appHostname / canonicalTarget", () => {
  it("reads the app host out of APP_URL", () => {
    process.env.APP_URL = "https://book.me/";
    expect(appHostname()).toBe("book.me");
  });

  it("falls back to the app host when no CNAME target is set", () => {
    process.env.APP_URL = "https://book.me";
    delete process.env.DOMAIN_CNAME_TARGET;
    expect(canonicalTarget()).toBe("book.me");
  });
});
