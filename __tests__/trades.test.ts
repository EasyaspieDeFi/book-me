import { describe, expect, it } from "vitest";
import type { Trade } from "@prisma/client";
import { TRADES, TRADE_ORDER, tradeLabel, tradesSentence } from "@/lib/trades";
import { templateFor } from "@/lib/onboarding/templates";

/**
 * These guard the thing that actually broke when nails was added: the trade
 * used to be a ternary in four files, so a third value silently fell through
 * to "Hair stylist". Anything keyed by trade must cover every trade.
 */

const ALL: Trade[] = ["TATTOO", "HAIR", "NAILS"];

describe("trade metadata", () => {
  it("has an entry for every trade", () => {
    for (const trade of ALL) {
      expect(TRADES[trade], trade).toBeDefined();
      expect(TRADES[trade].label.length).toBeGreaterThan(0);
      expect(TRADES[trade].plural.length).toBeGreaterThan(0);
      expect(TRADES[trade].hint.length).toBeGreaterThan(0);
      expect(TRADES[trade].namePlaceholder.length).toBeGreaterThan(0);
    }
  });

  it("gives every trade a distinct label — no trade renders as another", () => {
    const labels = ALL.map(tradeLabel);
    expect(new Set(labels).size).toBe(ALL.length);
    expect(tradeLabel("NAILS")).toBe("Nail tech");
  });

  it("offers every trade at signup", () => {
    expect([...TRADE_ORDER].sort()).toEqual([...ALL].sort());
  });

  it("lists all trades in running copy", () => {
    const sentence = tradesSentence();
    for (const trade of ALL) expect(sentence).toContain(TRADES[trade].plural);
  });
});

describe("onboarding templates", () => {
  it("returns a template for every trade", () => {
    for (const trade of ALL) expect(templateFor(trade).services.length).toBeGreaterThan(0);
  });

  it("gives every trade both booking modes to start from", () => {
    // The core product bet: one page does instant work and quoted work. A
    // template with only one mode would hide half the product at signup.
    for (const trade of ALL) {
      const modes = new Set(templateFor(trade).services.map((s) => s.bookingMode));
      expect(modes.has("INSTANT"), `${trade} has no instant service`).toBe(true);
      expect(modes.has("INQUIRY"), `${trade} has no inquiry service`).toBe(true);
    }
  });

  it("opens at least one day a week for every trade", () => {
    for (const trade of ALL) {
      const hours = templateFor(trade).hours;
      expect(hours.length, trade).toBeGreaterThan(0);
      for (const rule of hours) {
        expect(rule.startTime < rule.endTime, `${trade} weekday ${rule.weekday}`).toBe(true);
        expect(rule.weekday).toBeGreaterThanOrEqual(0);
        expect(rule.weekday).toBeLessThanOrEqual(6);
      }
    }
  });

  it("never sets both a flat and a percentage deposit on one service", () => {
    // resolveDepositCents prefers the flat amount, so having both would make
    // the percentage silently dead.
    for (const trade of ALL) {
      for (const svc of templateFor(trade).services) {
        const both = svc.depositCents !== null && svc.depositPercent !== null;
        expect(both, `${trade}: ${svc.name}`).toBe(false);
      }
    }
  });

  it("only quotes prices it can show — a priced service always has an amount", () => {
    for (const trade of ALL) {
      for (const svc of templateFor(trade).services) {
        if (svc.priceMode === "QUOTE") expect(svc.priceCents, `${trade}: ${svc.name}`).toBeNull();
        else expect(svc.priceCents, `${trade}: ${svc.name}`).not.toBeNull();
      }
    }
  });

  it("gives nails the fill service that drives its repeat business", () => {
    const names = templateFor("NAILS").services.map((s) => s.name.toLowerCase());
    expect(names.some((n) => n.includes("fill"))).toBe(true);
  });
});
