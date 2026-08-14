import "server-only";
import type Stripe from "stripe";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getStripe } from "./stripe";
import { canTakeCardDeposits, platformFeeCents } from "./connect";
import { depositTerms } from "@/lib/booking/terms";

/**
 * Tier 1 deposits — a card payment that actually confirms a booking.
 *
 * The whole point, per PLAN.md §3: Tier 0 ends with the client saying they sent
 * money and the artist believing them, and fake payment screenshots are a known
 * scam on both Cash App and Venmo. Here a webhook confirms it, so CLAIMED
 * stops being a state anyone has to adjudicate.
 *
 * Charges are DIRECT on the artist's connected account — see connect.ts. Every
 * Stripe call in this file therefore carries `{ stripeAccount }`, and the
 * resulting events arrive from that account rather than from ours.
 */

export type DepositCheckoutResult = { ok: true; url: string } | { ok: false; error: string };

/**
 * Starts a card payment for a booking's deposit.
 *
 * Keyed on the manage token, not a booking id: this is called by the CLIENT
 * from their emailed link, who has no session and must never be able to name a
 * booking that is not theirs.
 */
export async function createDepositCheckout(input: {
  manageToken: string;
  origin: string;
}): Promise<DepositCheckoutResult> {
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Card payments aren't available." };

  const booking = await prisma.booking.findUnique({
    where: { manageToken: input.manageToken },
    select: {
      id: true,
      status: true,
      depositCents: true,
      depositStatus: true,
      depositTermsText: true,
      email: true,
      name: true,
      service: { select: { name: true } },
      shop: {
        select: {
          name: true,
          stripeAccountId: true,
          stripeChargesEnabled: true,
        },
      },
    },
  });

  if (!booking) return { ok: false, error: "This link is no longer valid." };
  if (booking.status === "CANCELLED") return { ok: false, error: "This booking was cancelled." };

  const amountCents = booking.depositCents ?? 0;
  if (amountCents <= 0) return { ok: false, error: "This booking doesn't need a deposit." };
  if (booking.depositStatus === "VERIFIED" || booking.depositStatus === "WAIVED") {
    return { ok: false, error: "This deposit is already settled." };
  }
  // Stripe's own floor. Below this the charge is refused, and a sub-50¢ deposit
  // is not a real deposit anyway.
  if (amountCents < 50) return { ok: false, error: "That deposit is too small to pay by card." };

  if (!canTakeCardDeposits(booking.shop) || !booking.shop.stripeAccountId) {
    return { ok: false, error: "This artist isn't taking card payments." };
  }

  const terms = depositTerms(booking.depositTermsText);
  const feeCents = platformFeeCents(amountCents);

  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        // Prefills the receipt and saves the client typing it on a phone.
        customer_email: booking.email,
        line_items: [
          {
            price_data: {
              currency: "usd",
              unit_amount: amountCents,
              product_data: {
                name: `Deposit — ${booking.service?.name ?? "booking"}`,
                // Shown on Stripe's own checkout page, so the terms are in
                // front of the client at the moment they pay rather than only
                // on ours.
                description: `${booking.shop.name}. ${terms}`,
              },
            },
            quantity: 1,
          },
        ],
        // Zero today by decision, so the key is omitted entirely rather than
        // sent as 0 — Stripe treats an explicit 0 and an absent fee the same,
        // but an absent one reads correctly in the Dashboard.
        payment_intent_data: feeCents > 0 ? { application_fee_amount: feeCents } : undefined,
        success_url: `${input.origin}/book/manage/${input.manageToken}?paid=1`,
        cancel_url: `${input.origin}/book/manage/${input.manageToken}`,
        metadata: {
          type: "booking_deposit",
          bookingId: booking.id,
          platformFeeCents: String(feeCents),
        },
      },
      // Direct charge: created on the artist's account, so the money and the
      // liability are both theirs.
      { stripeAccount: booking.shop.stripeAccountId }
    );

    if (!session.url) throw new Error("Stripe returned a session with no URL.");

    // The terms as shown, frozen now. If the artist edits their terms later,
    // this booking keeps the version this client actually agreed to.
    if (!booking.depositTermsText) {
      await prisma.booking.update({
        where: { id: booking.id },
        data: { depositTermsText: terms },
      });
    }

    return { ok: true, url: session.url };
  } catch (error) {
    // Logged in full, shown generically. The audience here is the CLIENT, not
    // the artist: "Invalid API Key provided: sk_test_*ogus" tells them nothing
    // they can act on and leaks our configuration into a stranger's browser.
    // (The domain flow deliberately does the opposite — there the reader is the
    // artist, and the registrar's own wording is the useful part.)
    console.error("[stripe] deposit checkout failed", error);
    return { ok: false, error: "Couldn't start the payment. Try again in a moment." };
  }
}

// ---------------------------------------------------------------------------
// Fulfilment
// ---------------------------------------------------------------------------

/** A settled deposit on a connected account. */
export function isDepositCheckoutEvent(event: Stripe.Event): boolean {
  if (event.type !== "checkout.session.completed") return false;
  const session = event.data.object as Stripe.Checkout.Session;
  return session.metadata?.type === "booking_deposit";
}

async function claimEvent(event: Stripe.Event): Promise<boolean> {
  try {
    await prisma.webhookEvent.create({ data: { id: event.id, type: event.type } });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return false;
    }
    throw error;
  }
}

/**
 * Marks the deposit received and, where it makes sense, confirms the booking.
 *
 * Unlike the domain path there is nothing irreversible here — no money leaves,
 * no third party is called — so a replay is harmless and the event claim is
 * belt-and-braces rather than load-bearing.
 */
export async function fulfillDepositCheckout(event: Stripe.Event): Promise<void> {
  const session = event.data.object as Stripe.Checkout.Session;
  const bookingId = session.metadata?.bookingId;
  if (!bookingId) throw new Error("Deposit checkout is missing bookingId metadata.");

  if (!(await claimEvent(event))) return;

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { id: true, status: true, startsAt: true, depositStatus: true, shopId: true },
  });
  if (!booking) throw new Error(`Booking ${bookingId} not found for deposit.`);
  if (booking.depositStatus === "VERIFIED") return;

  const feeCents = Number(session.metadata?.platformFeeCents ?? "0");
  const now = new Date();

  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      depositStatus: "VERIFIED",
      paymentMethod: "STRIPE",
      paymentRef:
        typeof session.payment_intent === "string" ? session.payment_intent : session.id,
      depositConfirmedAt: now,
      depositClaimedAt: now,
      depositTermsAcceptedAt: now,
      platformFeeCents: Number.isFinite(feeCents) ? feeCents : 0,
      // Only a booking that already has a time can be confirmed. An INQUIRY
      // that has been quoted but not yet scheduled still needs a slot picking,
      // and calling it CONFIRMED would show the client a held appointment that
      // does not exist.
      ...(booking.startsAt && booking.status !== "CANCELLED" ? { status: "CONFIRMED" as const } : {}),
    },
  });
}
