import "server-only";
import type Stripe from "stripe";
import { prisma } from "@/lib/db";
import { getStripe } from "./stripe";

/**
 * Stripe Connect — Tier 1 deposits.
 *
 * The artist connects (or creates) a Stripe account; clients then pay deposits
 * by card, Apple Pay or Google Pay, and a webhook confirms the booking without
 * anyone squinting at a screenshot. See PLAN.md §3 for why this is Tier 1 and
 * not the default: Stripe's KYC is the biggest wall between a friend and a live
 * page, so Tier 0 handoff stays available and this is opt-in.
 *
 * **Express accounts, direct charges.** The charge is created ON the artist's
 * account, so the artist is merchant of record: their name is on the client's
 * statement, the money lands in their balance, and they own any dispute. That
 * is the honest arrangement — a contested deposit is an argument about their
 * work — and it keeps a one-person platform out of chargeback liability for
 * services it did not perform.
 *
 * Everything here is a no-op when Stripe is unconfigured; the dashboard shows
 * the option as unavailable rather than erroring.
 */

export type ConnectStatus = {
  connected: boolean;
  /** Stripe will actually accept a charge. Onboarding can finish without this. */
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
};

/**
 * Our cut of a deposit, in basis points, from DEPOSIT_PLATFORM_FEE_BPS.
 *
 * Zero by default and zero today by decision — the rail ships before the take
 * rate does. PLAN.md §3 pencils in 3-5% (300-500 bps) and §4 promises Pro
 * members a lower rate, which is not buildable until subscriptions exist.
 * Whatever this returns is snapshotted onto the booking at charge time, so
 * changing it never rewrites what a past client was charged.
 */
export function platformFeeBps(): number {
  const raw = Number(process.env.DEPOSIT_PLATFORM_FEE_BPS ?? "0");
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  // Capped well below anything defensible. A fat-fingered "5000" in an env file
  // should not take half of somebody's deposit.
  return Math.min(Math.round(raw), 1000);
}

/** The application fee for a deposit, in whole cents. */
export function platformFeeCents(depositCents: number): number {
  const bps = platformFeeBps();
  if (bps === 0 || depositCents <= 0) return 0;
  // Floor, not round: never take more than the rate says.
  const fee = Math.floor((depositCents * bps) / 10_000);
  // Stripe rejects an application fee that meets or exceeds the charge.
  return Math.max(0, Math.min(fee, depositCents - 1));
}

/**
 * The artist's account id, creating one if this is their first time.
 *
 * Idempotent by way of the stored id — calling twice does not leave a stranded
 * second Express account that Stripe will keep emailing them about.
 */
export async function ensureConnectedAccount(shopId: string): Promise<
  { ok: true; accountId: string } | { ok: false; error: string }
> {
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Card payments aren't switched on yet." };

  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { id: true, name: true, stripeAccountId: true },
  });
  if (!shop) return { ok: false, error: "That isn't yours to change." };
  if (shop.stripeAccountId) return { ok: true, accountId: shop.stripeAccountId };

  try {
    const account = await stripe.accounts.create({
      type: "express",
      business_profile: {
        name: shop.name,
        // Stripe wants an MCC. 7299 is "miscellaneous personal services",
        // which is the closest honest fit for tattooing, hair and nails.
        mcc: "7299",
      },
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      // No statement descriptor set here: with direct charges the descriptor
      // comes from the artist's own account, which is correct — the client
      // should see the artist's name on their card statement, not ours.
      metadata: { shopId: shop.id },
    });

    await prisma.shop.update({
      where: { id: shop.id },
      data: { stripeAccountId: account.id },
    });

    return { ok: true, accountId: account.id };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Couldn't reach Stripe.",
    };
  }
}

/**
 * A one-time link into Stripe's hosted onboarding.
 *
 * Single-use and short-lived by Stripe's design, which is why `refreshUrl`
 * exists: an artist who leaves the tab open overnight lands back on our side
 * and gets a fresh link rather than a dead page.
 */
export async function createOnboardingLink(input: {
  accountId: string;
  returnUrl: string;
  refreshUrl: string;
}): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Card payments aren't switched on yet." };

  try {
    const link = await stripe.accountLinks.create({
      account: input.accountId,
      refresh_url: input.refreshUrl,
      return_url: input.returnUrl,
      type: "account_onboarding",
    });
    return { ok: true, url: link.url };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Couldn't reach Stripe.",
    };
  }
}

/**
 * A link into the artist's own Express dashboard, for payouts and receipts.
 *
 * Worth having: with direct charges the artist is merchant of record, so
 * "where is my money" and "a client is disputing this" are questions only
 * Stripe can answer, and we should not be relaying them.
 */
export async function createDashboardLink(
  accountId: string
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Card payments aren't switched on yet." };

  try {
    const link = await stripe.accounts.createLoginLink(accountId);
    return { ok: true, url: link.url };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Couldn't reach Stripe.",
    };
  }
}

/**
 * Copies Stripe's view of an account onto the shop.
 *
 * Always Stripe's answer, never ours. `charges_enabled` flips both ways without
 * the artist doing anything — a document expires, a verification deadline
 * passes — and a stale `true` here means clients get sent to a checkout that
 * cannot succeed.
 */
export async function syncAccountStatus(account: Stripe.Account): Promise<void> {
  const chargesEnabled = account.charges_enabled === true;

  await prisma.shop.updateMany({
    where: { stripeAccountId: account.id },
    data: {
      stripeChargesEnabled: chargesEnabled,
      stripePayoutsEnabled: account.payouts_enabled === true,
      // Stamped the first time charging becomes possible, and left alone after.
      ...(chargesEnabled ? { stripeConnectedAt: new Date() } : {}),
    },
  });
}

/** Pulls the current status from Stripe. Used when the artist returns from onboarding. */
export async function refreshAccountStatus(
  accountId: string
): Promise<ConnectStatus | null> {
  const stripe = getStripe();
  if (!stripe) return null;

  try {
    const account = await stripe.accounts.retrieve(accountId);
    await syncAccountStatus(account);
    return {
      connected: true,
      chargesEnabled: account.charges_enabled === true,
      payoutsEnabled: account.payouts_enabled === true,
    };
  } catch {
    return null;
  }
}

/** True when this shop can actually take a card right now. */
export function canTakeCardDeposits(shop: {
  stripeAccountId: string | null;
  stripeChargesEnabled: boolean;
}): boolean {
  return Boolean(shop.stripeAccountId) && shop.stripeChargesEnabled;
}
