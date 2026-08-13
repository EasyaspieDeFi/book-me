import { describe, expect, it } from "vitest";
import { buildPayoutLink, depositNote } from "@/lib/payout";

const base = { amountCents: 5000, note: "Deposit — Riley (Lucy Ink)" };

describe("buildPayoutLink", () => {
  it("builds a Cash App link with the amount prefilled", () => {
    const link = buildPayoutLink({ ...base, provider: "CASHAPP", handle: "$lucyink" });
    expect(link.url).toBe("https://cash.app/$lucyink/50");
    expect(link.handle).toBe("$lucyink");
  });

  it("accepts a Cash App handle with or without the $", () => {
    const withSign = buildPayoutLink({ ...base, provider: "CASHAPP", handle: "$lucyink" });
    const without = buildPayoutLink({ ...base, provider: "CASHAPP", handle: "lucyink" });
    expect(without.url).toBe(withSign.url);
    expect(without.handle).toBe("$lucyink");
  });

  it("keeps cents when the deposit isn't a whole dollar", () => {
    const link = buildPayoutLink({ ...base, provider: "CASHAPP", handle: "lucyink", amountCents: 1250 });
    expect(link.url).toBe("https://cash.app/$lucyink/12.50");
  });

  it("builds a Venmo link with amount and note", () => {
    const link = buildPayoutLink({ ...base, provider: "VENMO", handle: "@lucy-ink" });
    const url = new URL(link.url!);
    expect(url.origin + url.pathname).toBe("https://venmo.com/lucy-ink");
    expect(url.searchParams.get("txn")).toBe("pay");
    expect(url.searchParams.get("amount")).toBe("50");
    expect(url.searchParams.get("note")).toBe(base.note);
  });

  it("uses https, not a custom scheme — Instagram's browser often blocks those", () => {
    for (const provider of ["CASHAPP", "VENMO"] as const) {
      const link = buildPayoutLink({ ...base, provider, handle: "someone" });
      expect(link.url?.startsWith("https://")).toBe(true);
    }
  });

  it("gives Zelle no URL, because Zelle has no public payment link", () => {
    const link = buildPayoutLink({ ...base, provider: "ZELLE", handle: "lucy@example.com" });
    expect(link.url).toBeNull();
    expect(link.instruction).toContain("$50");
    expect(link.instruction).toContain("lucy@example.com");
  });

  it("escapes a handle so it cannot break out of the URL", () => {
    const link = buildPayoutLink({ ...base, provider: "VENMO", handle: "evil/../../path?x=1" });
    expect(link.url).not.toContain("../");
    expect(new URL(link.url!).pathname).toBe("/evil%2F..%2F..%2Fpath%3Fx%3D1");
  });
});

describe("depositNote", () => {
  it("names the client and shop so the artist can match the payment up", () => {
    expect(depositNote({ shopName: "Lucy Ink", clientName: "Riley Chen" })).toBe(
      "Deposit — Riley Chen (Lucy Ink)"
    );
  });
});
