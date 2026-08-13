import { describe, expect, it } from "vitest";
import { TZDate } from "@date-fns/tz";
import { generateSlots, type SlotInput } from "@/lib/booking/slots";

// Ported from Staging-Totsuka __tests__/booking-slots.test.ts. The only shape
// change is that durationMinutes is a top-level input (it comes from the
// Service here, not the calendar) — see lib/booking/slots.ts.

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const NY = "America/New_York";
const HST = "Pacific/Honolulu";

/** Build a UTC Date for a local wall-clock instant in a given IANA zone. */
function localInstant(
  year: number,
  month0: number, // 0-11
  day: number,
  hour: number,
  minute: number,
  timezone: string
): Date {
  return new Date(new TZDate(year, month0, day, hour, minute, 0, timezone).getTime());
}

/** {hour, minute} of a UTC instant, read back in the given zone. */
function localParts(instant: Date, timezone: string): { hour: number; minute: number } {
  const z = new TZDate(instant, timezone);
  return { hour: z.getHours(), minute: z.getMinutes() };
}

/** {year, month0, day} of a UTC instant, read back in the given zone. */
function localDateParts(instant: Date, timezone: string) {
  const z = new TZDate(instant, timezone);
  return { year: z.getFullYear(), month0: z.getMonth(), day: z.getDate() };
}

function baseCalendar(overrides: Partial<SlotInput["calendar"]> = {}): SlotInput["calendar"] {
  return {
    timezone: NY,
    bufferAfterMinutes: 0,
    minNoticeHours: 0,
    maxAdvanceDays: 365,
    ...overrides,
  };
}

function baseInput(overrides: Partial<SlotInput> = {}): SlotInput {
  return {
    calendar: baseCalendar(),
    durationMinutes: 30,
    rules: [],
    exceptions: [],
    existingBookings: [],
    rangeStart: new Date("2026-08-02T00:00:00Z"),
    rangeEnd: new Date("2026-08-09T00:00:00Z"),
    now: new Date("2026-08-01T00:00:00Z"),
    ...overrides,
  };
}

// 2026-08-03 is a Monday. 2026-08-08 is a Saturday.

describe("generateSlots", () => {
  it("produces 16 slots for a plain Mon-Fri 9-5, 30-minute calendar on a Monday", () => {
    const result = generateSlots(
      baseInput({
        rules: [{ weekday: 1, startTime: "09:00", endTime: "17:00" }],
      })
    );

    expect(result).toHaveLength(16);
    expect(localParts(result[0].startsAt, NY)).toEqual({ hour: 9, minute: 0 });
    expect(localParts(result[result.length - 1].startsAt, NY)).toEqual({ hour: 16, minute: 30 });
    for (const slot of result) {
      expect(localDateParts(slot.startsAt, NY)).toEqual({ year: 2026, month0: 7, day: 3 });
    }
  });

  it("renders the same UTC instant as different wall times for a Honolulu calendar vs. a New York booker", () => {
    // 2026-08-05 is a Wednesday.
    const result = generateSlots(
      baseInput({
        calendar: baseCalendar({ timezone: HST }),
        rules: [{ weekday: 3, startTime: "09:00", endTime: "09:30" }],
      })
    );

    expect(result).toHaveLength(1);
    const [slot] = result;

    // Same instant...
    expect(localParts(slot.startsAt, HST)).toEqual({ hour: 9, minute: 0 });
    // ...renders as a different wall clock time in a different zone.
    // HST is UTC-10 year-round; NY is UTC-4 in August (EDT) — 6 hours ahead of HST.
    expect(localParts(slot.startsAt, NY)).toEqual({ hour: 15, minute: 0 });
  });

  describe("DST", () => {
    it("does not emit a nonexistent 02:xx slot on the US spring-forward date, and does not shift the whole day", () => {
      // 2026-03-08 is the US spring-forward date (clocks jump 01:59:59 -> 03:00:00).
      const result = generateSlots(
        baseInput({
          calendar: baseCalendar(),
          rules: [{ weekday: 0, startTime: "01:00", endTime: "04:00" }],
          rangeStart: new Date("2026-03-06T00:00:00Z"),
          rangeEnd: new Date("2026-03-10T00:00:00Z"),
          now: new Date("2026-02-01T00:00:00Z"),
        })
      );

      const parts = result.map((s) => localParts(s.startsAt, NY));
      expect(parts).toEqual([
        { hour: 1, minute: 0 },
        { hour: 1, minute: 30 },
        { hour: 3, minute: 0 },
        { hour: 3, minute: 30 },
      ]);
      expect(parts.some((p) => p.hour === 2)).toBe(false);
    });

    it("leaves Hawaii unaffected by DST — March and November produce identical local start times", () => {
      const marchResult = generateSlots(
        baseInput({
          calendar: baseCalendar({ timezone: HST }),
          rules: [{ weekday: 0, startTime: "09:00", endTime: "09:30" }],
          rangeStart: new Date("2026-03-07T00:00:00Z"),
          rangeEnd: new Date("2026-03-09T00:00:00Z"),
          now: new Date("2026-02-01T00:00:00Z"),
        })
      );
      const novemberResult = generateSlots(
        baseInput({
          calendar: baseCalendar({ timezone: HST }),
          rules: [{ weekday: 0, startTime: "09:00", endTime: "09:30" }],
          rangeStart: new Date("2026-10-31T00:00:00Z"),
          rangeEnd: new Date("2026-11-02T00:00:00Z"),
          now: new Date("2026-02-01T00:00:00Z"),
        })
      );

      // 2026-03-08 and 2026-11-01 are both Sundays — the US spring-forward
      // and fall-back dates, respectively.
      expect(marchResult).toHaveLength(1);
      expect(novemberResult).toHaveLength(1);
      expect(localParts(marchResult[0].startsAt, HST)).toEqual({ hour: 9, minute: 0 });
      expect(localParts(novemberResult[0].startsAt, HST)).toEqual({ hour: 9, minute: 0 });
    });
  });

  it("minNoticeHours drops slots that start too soon relative to the injected now", () => {
    const result = generateSlots(
      baseInput({
        calendar: baseCalendar({ timezone: "UTC", minNoticeHours: 4 }),
        rules: [{ weekday: 1, startTime: "00:00", endTime: "23:30" }],
        rangeStart: new Date("2026-08-02T00:00:00Z"),
        rangeEnd: new Date("2026-08-05T00:00:00Z"),
        now: new Date("2026-08-03T10:00:00Z"), // Monday itself; notBefore = 14:00Z
      })
    );

    expect(result.every((s) => s.startsAt.getTime() >= new Date("2026-08-03T14:00:00Z").getTime())).toBe(
      true
    );
    expect(result[0].startsAt.toISOString()).toBe("2026-08-03T14:00:00.000Z");
    expect(result).toHaveLength(19); // 14:00 .. 23:00 in 30-minute steps inclusive
  });

  it("maxAdvanceDays truncates the far end", () => {
    const rules = Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      startTime: "00:00",
      endTime: "00:30",
    }));

    const result = generateSlots(
      baseInput({
        calendar: baseCalendar({ timezone: "UTC", maxAdvanceDays: 2 }),
        rules,
        rangeStart: new Date("2026-08-03T00:00:00Z"),
        rangeEnd: new Date("2026-08-10T00:00:00Z"),
        now: new Date("2026-08-03T00:00:00Z"),
      })
    );

    // now + 2 days = 2026-08-05T00:00:00Z, inclusive.
    expect(result.map((s) => s.startsAt.toISOString())).toEqual([
      "2026-08-03T00:00:00.000Z",
      "2026-08-04T00:00:00.000Z",
      "2026-08-05T00:00:00.000Z",
    ]);
  });

  it("a blocked exception removes the whole day and leaves the rest of the week alone", () => {
    const rules = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startTime: "09:00", endTime: "17:00" }));

    const result = generateSlots(
      baseInput({
        rules,
        exceptions: [{ date: "2026-08-04", isBlocked: true }], // Tuesday
      })
    );

    const days = new Set(result.map((s) => JSON.stringify(localDateParts(s.startsAt, NY))));
    expect(days.has(JSON.stringify({ year: 2026, month0: 7, day: 4 }))).toBe(false);
    // Monday, Wednesday, Thursday, Friday all still have their full 16 slots.
    expect(days.size).toBe(4);
    expect(result).toHaveLength(16 * 4);
  });

  it("an isBlocked=false exception adds hours on a day with no rule", () => {
    const result = generateSlots(
      baseInput({
        rules: [], // no weekly rules at all
        exceptions: [{ date: "2026-08-08", isBlocked: false, startTime: "10:00", endTime: "11:00" }], // Saturday
        rangeStart: new Date("2026-08-07T00:00:00Z"),
        rangeEnd: new Date("2026-08-10T00:00:00Z"),
      })
    );

    expect(result).toHaveLength(2);
    expect(localParts(result[0].startsAt, NY)).toEqual({ hour: 10, minute: 0 });
    expect(localParts(result[1].startsAt, NY)).toEqual({ hour: 10, minute: 30 });
  });

  it("an existing booking removes exactly the overlapping slot and no others", () => {
    const result = generateSlots(
      baseInput({
        calendar: baseCalendar({ bufferAfterMinutes: 0 }),
        rules: [{ weekday: 3, startTime: "09:00", endTime: "11:00" }], // Wednesday
        rangeStart: new Date("2026-08-04T00:00:00Z"),
        rangeEnd: new Date("2026-08-07T00:00:00Z"),
        existingBookings: [
          {
            startsAt: localInstant(2026, 7, 5, 9, 30, NY),
            endsAt: localInstant(2026, 7, 5, 10, 0, NY),
          },
        ],
      })
    );

    const parts = result.map((s) => localParts(s.startsAt, NY));
    expect(parts).toEqual([
      { hour: 9, minute: 0 },
      { hour: 10, minute: 0 },
      { hour: 10, minute: 30 },
    ]);
  });

  it("bufferAfterMinutes removes the slot immediately following a booking", () => {
    // Split into two windows so the second window's start (09:30) lands on a
    // fixed boundary independent of step spacing, isolating the buffer's
    // effect on booking occupancy from its effect on candidate spacing.
    const rules = [
      { weekday: 3, startTime: "09:00", endTime: "09:30" },
      { weekday: 3, startTime: "09:30", endTime: "11:00" },
    ];
    const existingBookings = [
      {
        startsAt: localInstant(2026, 7, 5, 9, 0, NY),
        endsAt: localInstant(2026, 7, 5, 9, 30, NY),
      },
    ];
    const rangeStart = new Date("2026-08-04T00:00:00Z");
    const rangeEnd = new Date("2026-08-07T00:00:00Z");

    const withBuffer = generateSlots(
      baseInput({
        calendar: baseCalendar({ bufferAfterMinutes: 15 }),
        rules,
        rangeStart,
        rangeEnd,
        existingBookings,
      })
    );
    const withoutBuffer = generateSlots(
      baseInput({
        calendar: baseCalendar({ bufferAfterMinutes: 0 }),
        rules,
        rangeStart,
        rangeEnd,
        existingBookings,
      })
    );

    // Without a buffer, back-to-back booking is allowed: 09:30 is free, and
    // the second window's own 30-minute cadence yields three candidates.
    expect(withoutBuffer.map((s) => localParts(s.startsAt, NY))).toEqual([
      { hour: 9, minute: 30 },
      { hour: 10, minute: 0 },
      { hour: 10, minute: 30 },
    ]);

    // With a 15-minute buffer, 09:30 (immediately after the 09:00-09:30
    // booking) is blocked too — only the unaffected 10:15 slot remains.
    expect(withBuffer.map((s) => localParts(s.startsAt, NY))).toEqual([{ hour: 10, minute: 15 }]);
  });

  it("returns an empty array without crashing when there are no rules", () => {
    const result = generateSlots(baseInput({ rules: [] }));
    expect(result).toEqual([]);
  });

  it("uses the service duration, not a calendar duration — a 6-hour session yields one slot where a 30-minute one yields twelve", () => {
    const rules = [{ weekday: 1, startTime: "09:00", endTime: "15:00" }]; // Monday, 6 hours

    const longSession = generateSlots(baseInput({ rules, durationMinutes: 360 }));
    const shortSession = generateSlots(baseInput({ rules, durationMinutes: 30 }));

    expect(longSession).toHaveLength(1);
    expect(localParts(longSession[0].startsAt, NY)).toEqual({ hour: 9, minute: 0 });
    expect(localParts(longSession[0].endsAt, NY)).toEqual({ hour: 15, minute: 0 });
    expect(shortSession).toHaveLength(12);
  });
});
