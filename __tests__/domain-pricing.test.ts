import { afterEach, describe, expect, it } from "vitest";
import { markupCentsPerYear, retailQuote } from "@/lib/domains/pricing";

const ORIGINAL = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL };
});

const wholesale = {
  domain: "lucyink.com",
  years: 1,
  currency: "USD",
  subtotalCents: 1499,
  icannFeeCents: 18,
  totalCents: 1517,
};

describe("markupCentsPerYear", () => {
  it("is zero unless someone deliberately sets one", () => {
    delete process.env.DOMAIN_MARKUP_CENTS;
    expect(markupCentsPerYear()).toBe(0);
  });

  it("ignores junk and negatives rather than charging a negative margin", () => {
    process.env.DOMAIN_MARKUP_CENTS = "not a number";
    expect(markupCentsPerYear()).toBe(0);

    process.env.DOMAIN_MARKUP_CENTS = "-500";
    expect(markupCentsPerYear()).toBe(0);
  });

  it("reads a configured margin", () => {
    process.env.DOMAIN_MARKUP_CENTS = "500";
    expect(markupCentsPerYear()).toBe(500);
  });
});

describe("retailQuote", () => {
  it("sells at cost by default", () => {
    delete process.env.DOMAIN_MARKUP_CENTS;
    const quote = retailQuote(wholesale);
    expect(quote.markupCents).toBe(0);
    expect(quote.retailTotalCents).toBe(1517);
  });

  it("adds the margin on top of the registrar's total", () => {
    process.env.DOMAIN_MARKUP_CENTS = "500";
    const quote = retailQuote(wholesale);
    expect(quote.markupCents).toBe(500);
    expect(quote.retailTotalCents).toBe(2017);
    // The wholesale numbers are carried through untouched, so the purchase row
    // records what the domain cost us as well as what we charged.
    expect(quote.subtotalCents).toBe(1499);
    expect(quote.icannFeeCents).toBe(18);
  });

  it("charges the margin per year on a multi-year registration", () => {
    process.env.DOMAIN_MARKUP_CENTS = "500";
    const quote = retailQuote({ ...wholesale, years: 3, totalCents: 4551 });
    expect(quote.markupCents).toBe(1500);
    expect(quote.retailTotalCents).toBe(6051);
  });
});
