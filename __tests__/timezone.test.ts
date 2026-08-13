import { describe, expect, it } from "vitest";
import {
  dayKey,
  formatFullDateTime,
  formatTime,
  zoneAbbreviation,
  zonesAgree,
} from "@/lib/timezone";

const NY = "America/New_York";
const LA = "America/Los_Angeles";
const HST = "Pacific/Honolulu";

// 2026-08-05T22:00:00Z — 6pm in New York, 3pm in Los Angeles, noon in Honolulu.
const instant = new Date("2026-08-05T22:00:00Z");

describe("timezone rendering", () => {
  it("renders one instant as a different wall clock in each zone", () => {
    expect(formatTime(instant, NY)).toBe("6:00 PM");
    expect(formatTime(instant, LA)).toBe("3:00 PM");
    expect(formatTime(instant, HST)).toBe("12:00 PM");
  });

  it("labels the zone so a time is never shown bare", () => {
    expect(zoneAbbreviation(instant, NY)).toBe("EDT");
    expect(zoneAbbreviation(instant, HST)).toBe("HST");
  });

  it("groups by the viewer's calendar day, not the UTC day", () => {
    // 2026-08-06T02:00Z is still the 5th in Los Angeles.
    const lateUtc = new Date("2026-08-06T02:00:00Z");
    expect(dayKey(lateUtc, "UTC")).toBe("2026-08-06");
    expect(dayKey(lateUtc, LA)).toBe("2026-08-05");
  });

  it("treats aliases of the same zone as agreeing, so no spurious warning shows", () => {
    expect(zonesAgree(instant, LA, "US/Pacific")).toBe(true);
  });

  it("detects a genuine zone difference, which is what triggers the warning", () => {
    expect(zonesAgree(instant, NY, LA)).toBe(false);
    expect(zonesAgree(instant, LA, HST)).toBe(false);
  });

  it("reflects DST: the same wall clock maps to different offsets in Jan and Jul", () => {
    const winter = new Date("2026-01-15T18:00:00Z");
    const summer = new Date("2026-07-15T18:00:00Z");
    expect(zoneAbbreviation(winter, NY)).toBe("EST");
    expect(zoneAbbreviation(summer, NY)).toBe("EDT");
    expect(formatTime(winter, NY)).toBe("1:00 PM");
    expect(formatTime(summer, NY)).toBe("2:00 PM");
  });

  it("does not shift Hawaii across the year, since it has no DST", () => {
    expect(zoneAbbreviation(new Date("2026-01-15T22:00:00Z"), HST)).toBe("HST");
    expect(zoneAbbreviation(new Date("2026-07-15T22:00:00Z"), HST)).toBe("HST");
  });

  it("includes the weekday in a full date, so a client can sanity-check the day", () => {
    expect(formatFullDateTime(instant, NY)).toContain("Wednesday");
  });
});
