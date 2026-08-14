import { afterEach, describe, expect, it } from "vitest";
import { platformFeeBps, platformFeeCents } from "@/lib/billing/connect";

const ORIGINAL = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL };
});

describe("platformFeeBps", () => {
  it("takes nothing unless a rate is deliberately configured", () => {
    delete process.env.DEPOSIT_PLATFORM_FEE_BPS;
    expect(platformFeeBps()).toBe(0);
  });

  it("ignores junk and negatives rather than inventing a rate", () => {
    process.env.DEPOSIT_PLATFORM_FEE_BPS = "abc";
    expect(platformFeeBps()).toBe(0);

    process.env.DEPOSIT_PLATFORM_FEE_BPS = "-400";
    expect(platformFeeBps()).toBe(0);
  });

  it("caps a fat-fingered rate well short of confiscation", () => {
    // "50%" typed as bps-by-mistake must not take half of a deposit.
    process.env.DEPOSIT_PLATFORM_FEE_BPS = "5000";
    expect(platformFeeBps()).toBe(1000);
  });

  it("reads the planned 3-5% range", () => {
    process.env.DEPOSIT_PLATFORM_FEE_BPS = "400";
    expect(platformFeeBps()).toBe(400);
  });
});

describe("platformFeeCents", () => {
  it("is zero at the configured default, so the artist keeps the whole deposit", () => {
    delete process.env.DEPOSIT_PLATFORM_FEE_BPS;
    expect(platformFeeCents(5000)).toBe(0);
  });

  it("takes the configured share of the deposit", () => {
    process.env.DEPOSIT_PLATFORM_FEE_BPS = "400"; // 4%
    expect(platformFeeCents(5000)).toBe(200);
    expect(platformFeeCents(10_000)).toBe(400);
  });

  it("floors rather than rounds — never take more than the rate says", () => {
    process.env.DEPOSIT_PLATFORM_FEE_BPS = "400";
    // 4% of 4999 is 199.96
    expect(platformFeeCents(4999)).toBe(199);
  });

  it("never meets or exceeds the charge, which Stripe would reject", () => {
    process.env.DEPOSIT_PLATFORM_FEE_BPS = "1000";
    // A tiny deposit where the fee would otherwise round up into the whole
    // amount still has to leave the artist something.
    expect(platformFeeCents(1)).toBe(0);
    expect(platformFeeCents(10)).toBe(1);
    expect(platformFeeCents(5)).toBeLessThan(5);
  });

  it("handles a zero or negative deposit without producing a fee", () => {
    process.env.DEPOSIT_PLATFORM_FEE_BPS = "400";
    expect(platformFeeCents(0)).toBe(0);
    expect(platformFeeCents(-100)).toBe(0);
  });
});
