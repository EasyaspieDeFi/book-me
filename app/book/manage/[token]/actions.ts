"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { getAvailability } from "@/lib/booking/availability";
import { track } from "@/lib/analytics/track";
import { canCancelStatus, canRescheduleStatus } from "@/lib/booking/status";
import { clientIp, limitKey, rateLimit } from "@/lib/security/rateLimit";
import { looksLikeManageToken } from "@/lib/booking/token";
import { createDepositCheckout } from "@/lib/billing/deposit";

/**
 * These actions are reachable by anyone holding a link, so both are limited by
 * IP. The generous-but-finite budget stops token guessing and repeated
 * cancel/reschedule churn without getting in a real client's way.
 */
async function guard(scope: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ip = clientIp(await headers());
  const result = rateLimit({ key: limitKey(scope, ip), limit: 20, windowSeconds: 300 });
  if (result.ok) return { ok: true };
  return {
    ok: false,
    error: `Too many attempts. Try again in ${result.retryAfterSeconds} seconds.`,
  };
}

/**
 * Actions behind the client-facing manage link. The manage token is the only
 * credential, so every action re-derives the booking from it and never trusts
 * an id, a time, or a status supplied by the caller.
 */

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function cancelBooking(token: string): Promise<ActionResult> {
  const guarded = await guard("booking-cancel");
  if (!guarded.ok) return guarded;
  if (!looksLikeManageToken(token)) return { ok: false, error: "This link is no longer valid." };

  const booking = await prisma.booking.findUnique({
    where: { manageToken: token },
    select: { id: true, shopId: true, status: true },
  });
  if (!booking) return { ok: false, error: "This link is no longer valid." };

  if (booking.status === "CANCELLED") return { ok: true }; // already there; not an error
  if (!canCancelStatus(booking.status)) {
    return { ok: false, error: "This booking can no longer be cancelled online." };
  }

  await prisma.booking.update({
    where: { id: booking.id },
    data: { status: "CANCELLED", cancelledAt: new Date() },
  });

  await track({ shopId: booking.shopId, type: "BOOKING_CANCELLED", bookingId: booking.id });
  revalidatePath(`/book/manage/${token}`);
  return { ok: true };
}

/**
 * The client says they sent the money. This is CLAIMED, never VERIFIED — no
 * webhook exists for a Cash App or Venmo personal transfer, so only the artist
 * can confirm it actually arrived. Screenshot fraud is a known pattern on both,
 * which is exactly why these two states are distinct.
 */
export async function claimDeposit(
  token: string,
  method: "CASHAPP_HANDOFF" | "VENMO_HANDOFF" | "ZELLE_HANDOFF"
): Promise<ActionResult> {
  const guarded = await guard("deposit-claim");
  if (!guarded.ok) return guarded;
  if (!looksLikeManageToken(token)) return { ok: false, error: "This link is no longer valid." };

  const booking = await prisma.booking.findUnique({
    where: { manageToken: token },
    select: { id: true, shopId: true, depositStatus: true, depositCents: true },
  });
  if (!booking) return { ok: false, error: "This link is no longer valid." };
  if (!booking.depositCents || booking.depositCents <= 0) {
    return { ok: false, error: "This booking doesn't need a deposit." };
  }
  if (booking.depositStatus === "VERIFIED") return { ok: true };

  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      depositStatus: "CLAIMED",
      paymentMethod: method,
      depositClaimedAt: new Date(),
    },
  });

  await track({ shopId: booking.shopId, type: "DEPOSIT_CLAIMED", bookingId: booking.id });
  revalidatePath(`/book/manage/${token}`);
  return { ok: true };
}

export async function rescheduleBooking(token: string, startsAtIso: string): Promise<ActionResult> {
  const guarded = await guard("booking-reschedule");
  if (!guarded.ok) return guarded;
  if (!looksLikeManageToken(token)) return { ok: false, error: "This link is no longer valid." };

  const booking = await prisma.booking.findUnique({
    where: { manageToken: token },
    select: {
      id: true,
      shopId: true,
      status: true,
      calendarId: true,
      startsAt: true,
      endsAt: true,
      service: { select: { durationMinutes: true } },
    },
  });
  if (!booking) return { ok: false, error: "This link is no longer valid." };

  if (!canRescheduleStatus(booking.status)) {
    return { ok: false, error: "This booking can no longer be changed online." };
  }
  if (!booking.calendarId) {
    return { ok: false, error: "This booking has no calendar to reschedule against." };
  }

  const requested = new Date(startsAtIso);
  if (Number.isNaN(requested.getTime())) return { ok: false, error: "That time isn't valid." };

  // Keep the booking's own length, which may differ from the service default
  // if the artist adjusted it when quoting.
  const durationMinutes =
    booking.startsAt && booking.endsAt
      ? Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60000)
      : (booking.service?.durationMinutes ?? 60);

  // Re-derive availability on the server. The picker is a convenience; this is
  // the check that actually matters, and it excludes this booking so its own
  // current slot doesn't read as a conflict.
  const availability = await getAvailability({
    calendarId: booking.calendarId,
    durationMinutes,
    excludeBookingId: booking.id,
  });
  if (!availability) return { ok: false, error: "That calendar isn't taking bookings right now." };

  const isOffered = availability.slots.some((s) => s.startsAt.getTime() === requested.getTime());
  if (!isOffered) {
    return { ok: false, error: "That time was just taken. Please pick another." };
  }

  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      startsAt: requested,
      endsAt: new Date(requested.getTime() + durationMinutes * 60000),
    },
  });

  await track({ shopId: booking.shopId, type: "BOOKING_RESCHEDULED", bookingId: booking.id });
  revalidatePath(`/book/manage/${token}`);
  return { ok: true };
}

/**
 * Tier 1: the client pays the deposit by card.
 *
 * Returns a Stripe URL for the browser to follow — a server action cannot
 * redirect to a third-party host. Nothing is marked paid here; only the webhook
 * moves the deposit to VERIFIED, because a client who reaches the success URL
 * has not necessarily had a card actually settle.
 */
export async function startCardDeposit(
  token: string
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const guarded = await guard("deposit-card");
  if (!guarded.ok) return guarded;
  if (!looksLikeManageToken(token)) return { ok: false, error: "This link is no longer valid." };

  return createDepositCheckout({
    manageToken: token,
    origin: (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  });
}
