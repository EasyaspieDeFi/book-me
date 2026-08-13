"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { sendDepositConfirmedEmail } from "@/lib/email/booking";
import { markClientVisited } from "@/lib/booking/client";
import { prisma } from "@/lib/db";
import { getArtist } from "@/lib/auth/session";
import { destroySession } from "@/lib/auth/session";
import { resolveDepositCents } from "@/lib/money";

/**
 * Artist-side actions.
 *
 * Every one re-reads the session and scopes the update by shopId. An id from
 * the client is never trusted on its own — otherwise one artist could confirm
 * or cancel another artist's bookings by guessing an id.
 */

export type Result = { ok: true } | { ok: false; error: string };

const NOT_YOURS = "That booking isn't yours.";

/** Loads a booking only if it belongs to the signed-in artist's shop. */
async function ownedBooking(bookingId: string) {
  const artist = await getArtist();
  if (!artist) return null;

  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, shopId: artist.shopId },
    include: { service: true },
  });
  return booking ? { artist, booking } : null;
}

/**
 * The artist confirms the deposit actually landed.
 *
 * This is the only path to VERIFIED for a Tier 0 handoff, because no webhook
 * exists for a Cash App or Venmo personal transfer. The client saying they sent
 * it (CLAIMED) is a claim; this is the confirmation.
 */
export async function confirmDeposit(bookingId: string): Promise<Result> {
  const found = await ownedBooking(bookingId);
  if (!found) return { ok: false, error: NOT_YOURS };
  const { booking } = found;

  if (!booking.depositCents || booking.depositCents <= 0) {
    return { ok: false, error: "This booking has no deposit." };
  }

  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      depositStatus: "VERIFIED",
      depositConfirmedAt: new Date(),
      // Receiving the deposit is what turns a held slot into a real booking.
      status: booking.startsAt ? "CONFIRMED" : booking.status,
    },
  });

  const calendar = await prisma.bookingCalendar.findFirst({
    where: { shopId: found.artist.shopId },
    select: { timezone: true },
  });

  after(() =>
    sendDepositConfirmedEmail({
      clientName: booking.name,
      clientEmail: booking.email,
      artistEmail: found.artist.email,
      shopName: found.artist.shopName,
      serviceName: booking.service?.name ?? null,
      startsAt: booking.startsAt,
      durationMinutes:
        booking.startsAt && booking.endsAt
          ? Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60000)
          : null,
      timezone: calendar?.timezone ?? "UTC",
      depositCents: booking.depositCents,
      manageToken: booking.manageToken,
      isInquiry: false,
    })
  );

  revalidatePath("/dashboard");
  return { ok: true };
}

const Quote = z.object({
  bookingId: z.string().min(1),
  priceCents: z.number().int().positive().max(100_000_00),
  durationMinutes: z.number().int().positive().max(12 * 60),
});

/** Answer an inquiry with a price and a length, which puts it in line for a deposit. */
export async function quoteInquiry(input: unknown): Promise<Result> {
  const parsed = Quote.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const found = await ownedBooking(parsed.data.bookingId);
  if (!found) return { ok: false, error: NOT_YOURS };
  const { booking } = found;

  if (booking.status !== "INQUIRY") {
    return { ok: false, error: "This inquiry has already been answered." };
  }

  // Deposit follows the service's own rule, against the quoted price.
  const depositCents = booking.service
    ? resolveDepositCents({
        priceCents: parsed.data.priceCents,
        depositCents: booking.service.depositCents,
        depositPercent: booking.service.depositPercent,
      })
    : null;

  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      status: depositCents && depositCents > 0 ? "PENDING_DEPOSIT" : "QUOTED",
      quotedCents: parsed.data.priceCents,
      quotedAt: new Date(),
      depositCents: depositCents ?? null,
      depositStatus: depositCents && depositCents > 0 ? "REQUESTED" : "NONE",
    },
  });

  revalidatePath("/dashboard");
  return { ok: true };
}

const StatusChange = z.object({
  bookingId: z.string().min(1),
  status: z.enum(["COMPLETED", "NO_SHOW", "CANCELLED"]),
});

export async function setBookingStatus(input: unknown): Promise<Result> {
  const parsed = StatusChange.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const found = await ownedBooking(parsed.data.bookingId);
  if (!found) return { ok: false, error: NOT_YOURS };
  const { booking } = found;

  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      status: parsed.data.status,
      ...(parsed.data.status === "CANCELLED" ? { cancelledAt: new Date() } : {}),
    },
  });

  if (booking.clientId) {
    // A no-show is worth remembering: it is the number the whole deposit model
    // exists to move, and it tells the artist who to require a deposit from
    // next time.
    if (parsed.data.status === "NO_SHOW") {
      await prisma.client.update({
        where: { id: booking.clientId },
        data: { noShowCount: { increment: 1 } },
      });
    }
    if (parsed.data.status === "COMPLETED") {
      await markClientVisited(booking.clientId, booking.startsAt ?? new Date());
    }
  }

  revalidatePath("/dashboard");
  return { ok: true };
}

export async function signOut(): Promise<void> {
  await destroySession();
}
