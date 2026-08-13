import { prisma } from "@/lib/db";
import { generateSlots, type Slot } from "./slots";

/**
 * Bridges the pure slot engine to the database. The engine stays free of
 * Prisma so it can be tested exhaustively; this is the only place the two meet.
 */

export type AvailabilityWindow = {
  slots: Slot[];
  /** The artist's IANA zone. The client's zone is resolved in the browser. */
  calendarTimezone: string;
};

export async function getAvailability(params: {
  calendarId: string;
  durationMinutes: number;
  from?: Date;
  days?: number;
  now?: Date;
  /** Ignore this booking when checking conflicts — it's the one being moved. */
  excludeBookingId?: string;
}): Promise<AvailabilityWindow | null> {
  const { calendarId, durationMinutes, excludeBookingId } = params;
  const now = params.now ?? new Date();
  const from = params.from ?? now;
  const days = params.days ?? 30;
  const rangeEnd = new Date(from.getTime() + days * 24 * 60 * 60 * 1000);

  const calendar = await prisma.bookingCalendar.findUnique({
    where: { id: calendarId },
    include: { availabilityRules: true, exceptions: true },
  });
  if (!calendar || !calendar.isActive) return null;

  const existing = await prisma.booking.findMany({
    where: {
      calendarId,
      // A cancelled booking frees its slot; a no-show does not retroactively.
      status: { in: ["CONFIRMED", "PENDING_DEPOSIT", "QUOTED"] },
      startsAt: { not: null, lt: rangeEnd },
      endsAt: { gt: from },
      ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
    },
    select: { startsAt: true, endsAt: true },
  });

  const slots = generateSlots({
    calendar: {
      timezone: calendar.timezone,
      bufferAfterMinutes: calendar.bufferAfterMinutes,
      minNoticeHours: calendar.minNoticeHours,
      maxAdvanceDays: calendar.maxAdvanceDays,
    },
    durationMinutes,
    rules: calendar.availabilityRules.map((r) => ({
      weekday: r.weekday,
      startTime: r.startTime,
      endTime: r.endTime,
    })),
    exceptions: calendar.exceptions.map((e) => ({
      date: e.date,
      isBlocked: e.isBlocked,
      startTime: e.startTime,
      endTime: e.endTime,
    })),
    existingBookings: existing
      .filter((b): b is { startsAt: Date; endsAt: Date } => b.startsAt !== null && b.endsAt !== null)
      .map((b) => ({ startsAt: b.startsAt, endsAt: b.endsAt })),
    rangeStart: from,
    rangeEnd,
    now,
  });

  return { slots, calendarTimezone: calendar.timezone };
}
