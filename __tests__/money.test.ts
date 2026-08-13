import { describe, expect, it } from "vitest";
import { formatCents, formatDuration, formatServicePrice, resolveDepositCents } from "@/lib/money";

describe("formatCents", () => {
  it("drops the decimals on whole dollars", () => {
    expect(formatCents(15000)).toBe("$150");
  });

  it("keeps them when there are cents", () => {
    expect(formatCents(8550)).toBe("$85.50");
  });

  it("groups thousands", () => {
    expect(formatCents(120000)).toBe("$1,200");
  });

  it("handles zero", () => {
    expect(formatCents(0)).toBe("$0");
  });
});

describe("formatServicePrice", () => {
  it("shows a flat price", () => {
    expect(formatServicePrice({ priceMode: "FIXED", priceCents: 15000 })).toBe("$150");
  });

  it("prefixes a FROM price", () => {
    expect(formatServicePrice({ priceMode: "FROM", priceCents: 90000 })).toBe("from $900");
  });

  it("shows nothing for quote-only work", () => {
    expect(formatServicePrice({ priceMode: "QUOTE", priceCents: null })).toBeNull();
  });

  it("shows nothing when a price is missing, whatever the mode claims", () => {
    expect(formatServicePrice({ priceMode: "FIXED", priceCents: null })).toBeNull();
  });

  it("renders a complimentary service as Free, not $0", () => {
    expect(formatServicePrice({ priceMode: "FIXED", priceCents: 0 })).toBe("Free");
  });
});

describe("formatDuration", () => {
  it("renders sub-hour durations in minutes", () => {
    expect(formatDuration(45)).toBe("45 min");
  });

  it("renders whole hours without stray minutes", () => {
    expect(formatDuration(360)).toBe("6h");
  });

  it("renders mixed durations", () => {
    expect(formatDuration(210)).toBe("3h 30m");
  });
});

describe("resolveDepositCents", () => {
  it("prefers a flat deposit", () => {
    expect(
      resolveDepositCents({ priceCents: 90000, depositCents: 20000, depositPercent: 50 })
    ).toBe(20000);
  });

  it("computes a percentage deposit off the price", () => {
    expect(resolveDepositCents({ priceCents: 28000, depositCents: null, depositPercent: 25 })).toBe(
      7000
    );
  });

  it("rounds to whole cents", () => {
    expect(resolveDepositCents({ priceCents: 9999, depositCents: null, depositPercent: 20 })).toBe(
      2000
    );
  });

  it("returns null when a percentage has no price to apply to — a QUOTE service", () => {
    expect(resolveDepositCents({ priceCents: null, depositCents: null, depositPercent: 20 })).toBeNull();
  });

  it("returns null when no deposit is configured", () => {
    expect(resolveDepositCents({ priceCents: 15000, depositCents: null, depositPercent: null })).toBeNull();
  });
});
