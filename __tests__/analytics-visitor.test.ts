import { describe, expect, it } from "vitest";
import { isBot, visitorHash } from "@/lib/analytics/visitor";

const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Instagram 300.0";
const day1 = new Date("2026-08-11T10:00:00Z");
const day2 = new Date("2026-08-12T10:00:00Z");

describe("visitorHash", () => {
  it("is stable for the same visitor within a day", () => {
    expect(visitorHash({ ip: "1.2.3.4", userAgent: ua, now: day1 })).toBe(
      visitorHash({ ip: "1.2.3.4", userAgent: ua, now: new Date("2026-08-11T23:59:00Z") })
    );
  });

  it("rotates at midnight, so it cannot follow anyone across days", () => {
    expect(visitorHash({ ip: "1.2.3.4", userAgent: ua, now: day1 })).not.toBe(
      visitorHash({ ip: "1.2.3.4", userAgent: ua, now: day2 })
    );
  });

  it("separates different visitors", () => {
    expect(visitorHash({ ip: "1.2.3.4", userAgent: ua, now: day1 })).not.toBe(
      visitorHash({ ip: "5.6.7.8", userAgent: ua, now: day1 })
    );
  });

  it("never returns the raw address", () => {
    const hash = visitorHash({ ip: "1.2.3.4", userAgent: ua, now: day1 });
    expect(hash).not.toContain("1.2.3.4");
    expect(hash).toHaveLength(32);
  });

  it("returns null when there is nothing to hash", () => {
    expect(visitorHash({ ip: null, userAgent: null, now: day1 })).toBeNull();
  });
});

describe("isBot", () => {
  it("passes a real phone browser", () => {
    expect(isBot(ua)).toBe(false);
    expect(isBot("Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15")).toBe(false);
  });

  it("catches the link-preview fetchers that hit every shared link", () => {
    // These are the ones that would otherwise inflate the number the whole
    // product is judged on.
    expect(isBot("facebookexternalhit/1.1")).toBe(true);
    expect(isBot("WhatsApp/2.23")).toBe(true);
    expect(isBot("TelegramBot (like TwitterBot)")).toBe(true);
    expect(isBot("Slackbot-LinkExpanding 1.0")).toBe(true);
  });

  it("catches crawlers and scripts", () => {
    expect(isBot("Googlebot/2.1")).toBe(true);
    expect(isBot("curl/8.4.0")).toBe(true);
    expect(isBot("HeadlessChrome/120")).toBe(true);
  });

  it("treats a missing user agent as a bot", () => {
    expect(isBot(null)).toBe(true);
  });
});
