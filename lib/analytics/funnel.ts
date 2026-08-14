import { prisma } from "@/lib/db";

/**
 * The only funnel that matters: an Instagram bio tap turning into a held
 * booking. Every step is a navigation, so all of it is captured server-side.
 */
export type Funnel = {
  visitors: number; // unique per day, summed over the range
  pageViews: number;
  bookingsStarted: number;
  bookingsCreated: number;
  /**
   * Page view -> booking created, as a percentage, clamped to 100.
   *
   * The clamp is not cosmetic dishonesty: a client who bookmarks or is sent a
   * service link directly creates a booking without ever hitting the bio page,
   * so the raw ratio really can exceed 1. Showing "200%" on a dashboard reads
   * as a bug, so the headline number is capped and the raw counts sit next to
   * it for anyone who wants to do the division themselves.
   */
  conversionRate: number;
  /**
   * Taps on this page's "Booked with book-me" badge.
   *
   * Not part of the artist's own funnel — it measures OUR growth loop, not
   * their bookings — but it is counted per shop because that is the useful
   * grain: it says which pages are bringing other artists in.
   */
  badgeTaps: number;
};

export async function getFunnel(shopId: string, since: Date): Promise<Funnel> {
  const [counts, visitors] = await Promise.all([
    prisma.pageEvent.groupBy({
      by: ["type"],
      where: { shopId, createdAt: { gte: since } },
      _count: { _all: true },
    }),
    prisma.pageEvent.findMany({
      where: { shopId, createdAt: { gte: since }, visitorHash: { not: null } },
      distinct: ["visitorHash"],
      select: { visitorHash: true },
    }),
  ]);

  const count = (type: string) => counts.find((c) => c.type === type)?._count._all ?? 0;

  const pageViews = count("PAGE_VIEW");
  const bookingsCreated = count("BOOKING_CREATED");

  return {
    visitors: visitors.length,
    pageViews,
    bookingsStarted: count("BOOKING_STARTED"),
    bookingsCreated,
    conversionRate:
      pageViews === 0
        ? 0
        : Math.min(100, Math.round((bookingsCreated / pageViews) * 1000) / 10),
    badgeTaps: count("BADGE_TAP"),
  };
}
