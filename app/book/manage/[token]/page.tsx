import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { looksLikeManageToken } from "@/lib/booking/token";
import { depositTerms } from "@/lib/booking/terms";
import { canTakeCardDeposits } from "@/lib/billing/connect";
import { parseContent } from "@/lib/page/content";
import { backgroundStyle, themeStyle } from "@/lib/page/theme";
import { prisma } from "@/lib/db";
import { getAvailability } from "@/lib/booking/availability";
import { formatCents, formatDuration } from "@/lib/money";
import { buildPayoutLink, depositNote } from "@/lib/payout";
import { ManageBookingClient } from "./ManageBookingClient";
import { BookingWhen } from "./BookingWhen";
import { DepositStep } from "./DepositStep";
import { canCancelStatus, canRescheduleStatus } from "@/lib/booking/status";

type Params = { token: string };

// A manage link must never be indexed or previewed — the token is the credential.
//
// `absolute` opts out of the root layout's "%s — book-me" template. A client
// opens this from an email about their own appointment with their own artist;
// our name in their tab is noise at best, and at worst reads as though the
// booking is with us rather than with them.
export const metadata: Metadata = {
  title: { absolute: "Your booking" },
  robots: { index: false, follow: false },
};

// Semantic tokens, not Tailwind's literal palette: this screen now carries the
// artist's theme, and a fixed `text-emerald-400` that reads fine on near-black
// disappears on a page whose owner picked a pale background.
const STATUS_COPY: Record<string, { label: string; tone: string }> = {
  INQUIRY: { label: "Awaiting a quote", tone: "text-muted" },
  QUOTED: { label: "Quote sent", tone: "text-muted" },
  PENDING_DEPOSIT: { label: "Deposit needed to confirm", tone: "text-warn" },
  CONFIRMED: { label: "Confirmed", tone: "text-good" },
  COMPLETED: { label: "Completed", tone: "text-muted" },
  CANCELLED: { label: "Cancelled", tone: "text-bad" },
  NO_SHOW: { label: "Missed", tone: "text-bad" },
};

export default async function ManageBookingPage({ params }: { params: Promise<Params> }) {
  const { token } = await params;

  // Per-IP throttling happens in middleware.ts, which can return a real 429.
  // This is just the cheap shape check, so a junk URL never reaches the
  // database at all.
  if (!looksLikeManageToken(token)) notFound();

  const booking = await prisma.booking.findUnique({
    where: { manageToken: token },
    include: {
      service: true,
      shop: {
        select: {
          name: true,
          slug: true,
          payoutHandles: { where: { isActive: true } },
          stripeAccountId: true,
          stripeChargesEnabled: true,
          // The artist's design, so this screen belongs to the same page the
          // client booked from rather than dropping them onto a stock receipt
          // at the exact moment they are about to send money.
          pages: { take: 1, select: { contentJson: true } },
        },
      },
    },
  });
  if (!booking) notFound();

  const { theme } = parseContent(booking.shop.pages[0]?.contentJson ?? null);

  const canCancel = canCancelStatus(booking.status);
  const canReschedule = canRescheduleStatus(booking.status) && booking.calendarId !== null;
  const status = STATUS_COPY[booking.status] ?? { label: booking.status, tone: "text-muted" };

  // Only load availability when a reschedule is actually possible.
  const availability =
    canReschedule && booking.calendarId
      ? await getAvailability({
          calendarId: booking.calendarId,
          durationMinutes:
            booking.startsAt && booking.endsAt
              ? Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60000)
              : (booking.service?.durationMinutes ?? 60),
          excludeBookingId: booking.id,
        })
      : null;

  const durationMinutes =
    booking.startsAt && booking.endsAt
      ? Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60000)
      : null;

  const depositCents = booking.depositCents ?? 0;
  const needsDeposit =
    depositCents > 0 &&
    booking.status !== "CANCELLED" &&
    booking.depositStatus !== "VERIFIED" &&
    booking.depositStatus !== "WAIVED";

  const payoutLinks = needsDeposit
    ? booking.shop.payoutHandles.map((h) =>
        buildPayoutLink({
          provider: h.provider,
          handle: h.handle,
          amountCents: depositCents,
          note: depositNote({ shopName: booking.shop.name, clientName: booking.name }),
        })
      )
    : [];

  return (
    <div style={themeStyle(theme)} className="min-h-dvh font-page-body">
      <div aria-hidden className="fixed inset-0 -z-10" style={backgroundStyle(theme)} />
      <main className="mx-auto min-h-dvh max-w-md px-5 pb-20 pt-12">
      <header>
        <p className="text-[11px] uppercase tracking-eyebrow text-faint">
          {booking.shop.name}
        </p>
        <h1 className="mt-2 font-page-display text-[32px] leading-tight tracking-tight">
          {booking.service?.name ?? "Your booking"}
        </h1>
        <p className={`mt-2 text-[13.5px] ${status.tone}`}>{status.label}</p>
      </header>

      <dl className="mt-8 border-t border-line">
        <BookingWhen
          startsAtIso={booking.startsAt?.toISOString() ?? null}
          calendarTimezone={availability?.calendarTimezone ?? "UTC"}
        />

        {durationMinutes !== null && (
          <Row label="Length" value={formatDuration(durationMinutes)} />
        )}

        {booking.depositCents !== null && booking.depositCents > 0 && (
          <Row
            label="Deposit"
            value={`${formatCents(booking.depositCents)} · ${
              booking.depositStatus === "VERIFIED"
                ? "received"
                : booking.depositStatus === "CLAIMED"
                  ? "awaiting confirmation"
                  : "not yet sent"
            }`}
          />
        )}

        <Row label="Name" value={booking.name} />
      </dl>

      {needsDeposit && (
        <DepositStep
          token={token}
          amountCents={booking.depositCents ?? 0}
          links={payoutLinks}
          terms={depositTerms(booking.depositTermsText)}
          claimed={booking.depositStatus === "CLAIMED"}
          // Stripe's own answer, mirrored via account.updated. Offering a card
          // button for an account that cannot charge sends the client to a
          // checkout that fails, which is worse than not offering it.
          cardEnabled={canTakeCardDeposits(booking.shop) && (booking.depositCents ?? 0) >= 50}
        />
      )}

      {booking.status === "CANCELLED" ? (
        <p className="mt-8 rounded-2xl border border-line px-4 py-5 text-center text-[14px] text-muted">
          This booking was cancelled. To rebook, visit{" "}
          <Link href={`/@${booking.shop.slug}`} className="text-ink underline underline-offset-4">
            @{booking.shop.slug}
          </Link>
          .
        </p>
      ) : (
        <ManageBookingClient
          token={token}
          canCancel={canCancel}
          canReschedule={canReschedule}
          slots={(availability?.slots ?? []).map((s) => s.startsAt.toISOString())}
          calendarTimezone={availability?.calendarTimezone ?? "UTC"}
          depositTerms={depositTerms(booking.depositTermsText)}
          hasDeposit={(booking.depositCents ?? 0) > 0}
        />
      )}

        <footer className="mt-12 text-center">
          <Link
            href={`/@${booking.shop.slug}`}
            className="text-[11px] uppercase tracking-eyebrow text-faint"
          >
            @{booking.shop.slug}
          </Link>
        </footer>
      </main>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-4">
      <dt className="text-[13px] text-faint">{label}</dt>
      <dd className="tabular text-right text-[14.5px]">{value}</dd>
    </div>
  );
}
