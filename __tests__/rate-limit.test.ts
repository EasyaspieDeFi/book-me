import { beforeEach, describe, expect, it } from "vitest";
import { __resetRateLimits, clientIp, limitKey, rateLimit } from "@/lib/security/rateLimit";

beforeEach(() => __resetRateLimits());

const base = { key: "k", limit: 3, windowSeconds: 60 };

describe("rateLimit", () => {
  it("allows up to the limit and then blocks", () => {
    const now = 1_000_000;
    expect(rateLimit({ ...base, now }).ok).toBe(true);
    expect(rateLimit({ ...base, now }).ok).toBe(true);
    expect(rateLimit({ ...base, now }).ok).toBe(true);
    expect(rateLimit({ ...base, now }).ok).toBe(false);
  });

  it("counts down remaining", () => {
    const now = 1_000_000;
    expect(rateLimit({ ...base, now }).remaining).toBe(2);
    expect(rateLimit({ ...base, now }).remaining).toBe(1);
    expect(rateLimit({ ...base, now }).remaining).toBe(0);
  });

  it("reports how long to wait once blocked", () => {
    const now = 1_000_000;
    for (let i = 0; i < 3; i++) rateLimit({ ...base, now });
    const blocked = rateLimit({ ...base, now: now + 10_000 });
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(50);
  });

  it("opens a fresh window once the old one expires", () => {
    const now = 1_000_000;
    for (let i = 0; i < 4; i++) rateLimit({ ...base, now });
    expect(rateLimit({ ...base, now }).ok).toBe(false);
    expect(rateLimit({ ...base, now: now + 60_001 }).ok).toBe(true);
  });

  it("keeps separate keys independent, so one abuser cannot block everyone", () => {
    const now = 1_000_000;
    for (let i = 0; i < 4; i++) rateLimit({ ...base, key: "attacker", now });
    expect(rateLimit({ ...base, key: "attacker", now }).ok).toBe(false);
    expect(rateLimit({ ...base, key: "someone-else", now }).ok).toBe(true);
  });

  it("namespaces scopes so different actions do not share a budget", () => {
    expect(limitKey("cancel", "1.2.3.4")).toBe("cancel:1.2.3.4");
    expect(limitKey("view", "1.2.3.4")).not.toBe(limitKey("cancel", "1.2.3.4"));
  });
});

describe("clientIp", () => {
  it("takes the first entry of x-forwarded-for", () => {
    const h = new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1, 10.0.0.2" });
    expect(clientIp(h)).toBe("203.0.113.9");
  });

  it("falls back to x-real-ip", () => {
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
  });

  it("returns a stable placeholder when neither is present", () => {
    // Everyone unidentified shares one bucket, which is the safe direction.
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
