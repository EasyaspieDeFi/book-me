import "server-only";
import Stripe from "stripe";

/**
 * Stripe, used for exactly one thing: charging for a domain.
 *
 * Booking deposits deliberately do NOT go through here — those are Tier 0
 * handoffs to Cash App, Venmo and Zelle, which is what the artists in this
 * market already use and what keeps the product usable by someone with no
 * business entity. A domain is different: the money leaves immediately at the
 * registrar, so it has to be captured before we spend it, by a processor that
 * can actually confirm settlement.
 *
 * Returns null rather than throwing when unconfigured, so the dashboard can
 * show "domains aren't switched on yet" instead of a 500.
 */

/**
 * Pinned deliberately.
 *
 * Left unset, the SDK sends whatever version it shipped with, so `npm update`
 * can change the shape of a webhook payload — on the one path in this codebase
 * that spends money and cannot be undone. Bump this on purpose, after reading
 * the changelog, never as a side effect of a dependency bump.
 */
const API_VERSION = "2026-07-29.dahlia" satisfies Stripe.StripeConfig["apiVersion"];

let client: Stripe | null = null;

export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  if (!client) client = new Stripe(key, { apiVersion: API_VERSION });
  return client;
}

export function stripeIsConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim() && process.env.STRIPE_WEBHOOK_SECRET?.trim());
}
