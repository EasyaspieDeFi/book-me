import { TZDate } from "@date-fns/tz";

/**
 * Pure slot-generation engine. No Prisma, no Date.now() — `now` is always
 * injected so tests are deterministic.
 *
 * Core idea: everything that matters (weekday, "9 to 5", exceptions) is
 * expressed in the CALENDAR's local wall-clock time, not UTC. A UTC day
 * boundary can land mid-afternoon in Honolulu, so we walk calendar-local
 * dates and only convert to a UTC instant once we have a concrete
 * (year, month, day, hour, minute) in the calendar's IANA zone. `TZDate`
 * (from @date-fns/tz) does that conversion, including DST, for us.
 *
 * Ported from Staging-Totsuka `lib/booking/slots.ts`. One deliberate change:
 * `durationMinutes` is a top-level input rather than a property of the
 * calendar, because here it comes from the chosen Service — a 30-minute
 * touch-up and a 6-hour session share one artist's calendar.
 */

export type SlotInput = {
  calendar: {
    timezone: string;
    bufferAfterMinutes: number;
    minNoticeHours: number;
    maxAdvanceDays: number;
  };
  /** From the Service being booked, not the calendar. */
  durationMinutes: number;
  rules: { weekday: number; startTime: string; endTime: string }[];
  exceptions: {
    date: string; // "YYYY-MM-DD", calendar-local
    isBlocked: boolean;
    startTime?: string | null;
    endTime?: string | null;
  }[];
  existingBookings: { startsAt: Date; endsAt: Date }[];
  rangeStart: Date; // UTC
  rangeEnd: Date; // UTC
  now: Date; // injected, never Date.now() inside — tests depend on this
};

export type Slot = { startsAt: Date; endsAt: Date };

type Window = { startTime: string; endTime: string };

type LocalDate = { year: number; month: number; day: number }; // month is 0-11

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Parse "HH:MM" into minutes since local midnight. */
function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(":").map((n) => parseInt(n, 10));
  return (h || 0) * 60 + (m || 0);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** "YYYY-MM-DD" for a local date, matching AvailabilityException.date. */
function formatLocalDate(d: LocalDate): string {
  return `${d.year}-${pad2(d.month + 1)}-${pad2(d.day)}`;
}

/** Calendar-local (year, month, day) for a UTC instant, in the given zone. */
function toLocalDate(instant: Date, timezone: string): LocalDate {
  const z = new TZDate(instant, timezone);
  return { year: z.getFullYear(), month: z.getMonth(), day: z.getDate() };
}

/** Next calendar day, using UTC arithmetic so DST never skips or repeats a day. */
function nextLocalDate(d: LocalDate): LocalDate {
  const utcMs = Date.UTC(d.year, d.month, d.day) + DAY_MS;
  const next = new Date(utcMs);
  return { year: next.getUTCFullYear(), month: next.getUTCMonth(), day: next.getUTCDate() };
}

/**
 * Weekday (0=Sun..6=Sat) of a local date in the given zone. Evaluated at
 * local noon — every IANA zone's DST transition happens well outside
 * midday, so this is never ambiguous or nonexistent.
 */
function weekdayOf(d: LocalDate, timezone: string): number {
  return new TZDate(d.year, d.month, d.day, 12, 0, 0, timezone).getDay();
}

/**
 * The UTC instant for a calendar-local wall-clock time, or null if that
 * wall-clock time does not exist in the zone (the spring-forward gap).
 * @date-fns/tz silently normalizes a nonexistent time to *something*, so we
 * verify the constructed instant round-trips back to the hour/minute we
 * asked for; if it doesn't, the time was skipped by the DST transition.
 */
function localTimeToInstant(d: LocalDate, minutesSinceMidnight: number, timezone: string): Date | null {
  const hh = Math.floor(minutesSinceMidnight / 60);
  const mm = minutesSinceMidnight % 60;
  const candidate = new TZDate(d.year, d.month, d.day, hh, mm, 0, timezone);
  if (candidate.getHours() !== hh || candidate.getMinutes() !== mm) {
    return null; // fell inside a DST spring-forward gap — this wall time never happened
  }
  return new Date(candidate.getTime());
}

export function generateSlots(input: SlotInput): Slot[] {
  const { calendar, durationMinutes, rules, exceptions, existingBookings, rangeStart, rangeEnd, now } =
    input;
  const { timezone, bufferAfterMinutes, minNoticeHours, maxAdvanceDays } = calendar;

  const stepMinutes = durationMinutes + bufferAfterMinutes;
  if (stepMinutes <= 0 || durationMinutes <= 0) return [];

  const notBefore = now.getTime() + minNoticeHours * HOUR_MS;
  const notAfter = now.getTime() + maxAdvanceDays * DAY_MS;

  // Widen by a day on each side so instants near the UTC range edges (which
  // can belong to a different calendar-local day depending on the zone) are
  // still considered, then trim to the real range at the end.
  let cursor = toLocalDate(new Date(rangeStart.getTime() - DAY_MS), timezone);
  const stop = toLocalDate(new Date(rangeEnd.getTime() + DAY_MS), timezone);

  const results: Slot[] = [];
  const seen = new Set<number>();

  // Bound the loop defensively — callers should pass sane ranges, but a
  // runaway loop here would hang a request.
  let guard = 0;
  while (guard < 400) {
    guard += 1;

    const weekday = weekdayOf(cursor, timezone);
    const dateStr = formatLocalDate(cursor);
    const exception = exceptions.find((e) => e.date === dateStr);

    let windows: Window[];
    if (exception) {
      windows =
        !exception.isBlocked && exception.startTime && exception.endTime
          ? [{ startTime: exception.startTime, endTime: exception.endTime }]
          : [];
    } else {
      windows = rules
        .filter((r) => r.weekday === weekday)
        .map((r) => ({ startTime: r.startTime, endTime: r.endTime }));
    }

    for (const win of windows) {
      const winStart = parseTimeToMinutes(win.startTime);
      const winEnd = parseTimeToMinutes(win.endTime);

      for (
        let candidateMinutes = winStart;
        candidateMinutes + durationMinutes <= winEnd;
        candidateMinutes += stepMinutes
      ) {
        const startsAt = localTimeToInstant(cursor, candidateMinutes, timezone);
        if (!startsAt) continue; // nonexistent local time (DST gap)

        const startMs = startsAt.getTime();
        if (startMs < rangeStart.getTime() || startMs >= rangeEnd.getTime()) continue;
        if (startMs < notBefore) continue;
        if (startMs > notAfter) continue;

        const endsAt = new Date(startMs + durationMinutes * MINUTE_MS);
        const endMs = endsAt.getTime();

        const overlapsBooking = existingBookings.some((b) => {
          const occupiedStart = b.startsAt.getTime();
          const occupiedEnd = b.endsAt.getTime() + bufferAfterMinutes * MINUTE_MS;
          return startMs < occupiedEnd && endMs > occupiedStart;
        });
        if (overlapsBooking) continue;

        if (seen.has(startMs)) continue;
        seen.add(startMs);
        results.push({ startsAt, endsAt });
      }
    }

    if (cursor.year === stop.year && cursor.month === stop.month && cursor.day === stop.day) break;
    cursor = nextLocalDate(cursor);
  }

  results.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return results;
}
