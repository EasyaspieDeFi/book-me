import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getArtist } from "@/lib/auth/session";
import { getFunnel } from "@/lib/analytics/funnel";
import { daysAgo, requestNow } from "@/lib/now";
import { Wordmark } from "@/components/brand/Wordmark";
import { BookingCard, type DashboardBooking } from "./BookingCard";
import { signOut } from "./actions";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
};

export default async function DashboardPage() {
  const artist = await getArtist();
  if (!artist) redirect("/login");

  const [bookings, calendar, funnel] = await Promise.all([
    prisma.booking.findMany({
      // Scoped by shop, always. This is the only tenancy boundary that matters.
      where: { shopId: artist.shopId },
      include: {
        service: { select: { name: true } },
        // History is what tells an artist whether to trust a booking: a
        // regular versus someone who has already missed twice.
        client: {
          select: {
            noShowCount: true,
            _count: { select: { bookings: true } },
          },
        },
      },
      orderBy: [{ startsAt: "asc" }, { createdAt: "desc" }],
      take: 100,
    }),
    prisma.bookingCalendar.findFirst({
      where: { shopId: artist.shopId },
      select: { timezone: true },
    }),
    getFunnel(artist.shopId, daysAgo(30)),
  ]);

  const shopTimezone = calendar?.timezone ?? "UTC";

  const toCard = (b: (typeof bookings)[number]): DashboardBooking => ({
    id: b.id,
    name: b.name,
    email: b.email,
    phone: b.phone,
    serviceName: b.service?.name ?? null,
    status: b.status,
    startsAtIso: b.startsAt?.toISOString() ?? null,
    durationMinutes:
      b.startsAt && b.endsAt ? Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60000) : null,
    depositCents: b.depositCents,
    depositStatus: b.depositStatus,
    paymentMethod: b.paymentMethod,
    message: b.message,
    placement: b.placement,
    sizeInches: b.sizeInches,
    budgetCents: b.budgetCents,
    referenceUrl: b.referenceUrl,
    shopTimezone,
    // `bookings` counts this one too, so a first-timer reads as 1.
    bookingCount: b.client?._count.bookings ?? null,
    noShowCount: b.client?.noShowCount ?? 0,
  });

  // "Needs you" is the whole point of this screen: a deposit the client says
  // they sent, or an inquiry nobody has answered. Everything else can wait.
  const needsAction = bookings.filter(
    (b) => b.depositStatus === "CLAIMED" || b.status === "INQUIRY"
  );
  const needsActionIds = new Set(needsAction.map((b) => b.id));

  const now = requestNow();
  const upcoming = bookings.filter(
    (b) =>
      !needsActionIds.has(b.id) &&
      b.startsAt !== null &&
      b.startsAt > now &&
      !["CANCELLED", "NO_SHOW", "COMPLETED"].includes(b.status)
  );
  const past = bookings.filter((b) => !needsActionIds.has(b.id) && !upcoming.includes(b));

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-20 pt-10">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-eyebrow text-faint">{artist.shopName}</p>
          <h1 className="mt-1.5 font-display text-[32px] leading-tight tracking-tight">Bookings</h1>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <Link href="/dashboard/design" className="text-[12.5px] text-muted underline underline-offset-4">
            Your page
          </Link>
          <Link href="/dashboard/settings" className="text-[12.5px] text-muted underline underline-offset-4">
            Settings
          </Link>
          <form action={signOut}>
            <button type="submit" className="text-[12.5px] text-muted underline underline-offset-4">
              Sign out
            </button>
          </form>
        </div>
      </header>

      <section className="mt-6 grid grid-cols-3 gap-2 rounded-2xl border border-line p-4">
        <Stat label="Views" value={String(funnel.pageViews)} />
        <Stat label="Bookings" value={String(funnel.bookingsCreated)} />
        <Stat label="Convert" value={`${funnel.conversionRate}%`} />
        <p className="col-span-3 mt-1 text-[11px] text-faint">
          Last 30 days
          {/* Only once it has happened. A row of zeroes reads as a feature the
              artist is failing at, and this one is not theirs to work on. */}
          {funnel.badgeTaps > 0 &&
            ` · ${funnel.badgeTaps} ${funnel.badgeTaps === 1 ? "person" : "people"} tapped through to book-me`}
        </p>
      </section>

      <Group title="Needs you" empty="Nothing waiting on you." bookings={needsAction.map(toCard)} />
      <Group title="Upcoming" empty="No upcoming bookings." bookings={upcoming.map(toCard)} />
      <Group title="Past" empty="Nothing yet." bookings={past.map(toCard)} />

      {/* The dashboard header carries the *shop's* name, not ours — this is
          the artist's workspace, and our identity sits at the bottom of it in
          the same quiet register as the badge on their public page. */}
      <footer className="mt-12 flex flex-col items-center gap-4">
        <Link
          href={`/@${artist.shopSlug}`}
          className="text-[11px] uppercase tracking-eyebrow text-faint"
        >
          View your page
        </Link>
        <Wordmark className="text-faint" />
      </footer>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="tabular text-[22px] leading-none">{value}</p>
      <p className="mt-1 text-[11px] uppercase tracking-eyebrow text-faint">{label}</p>
    </div>
  );
}

function Group({
  title,
  empty,
  bookings,
}: {
  title: string;
  empty: string;
  bookings: DashboardBooking[];
}) {
  return (
    <section className="mt-9">
      <h2 className="text-[11px] uppercase tracking-eyebrow text-faint">{title}</h2>
      {bookings.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-muted">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {bookings.map((b) => (
            <BookingCard key={b.id} booking={b} />
          ))}
        </ul>
      )}
    </section>
  );
}
