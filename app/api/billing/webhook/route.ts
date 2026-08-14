import { headers } from "next/headers";
import type Stripe from "stripe";
import { getStripe } from "@/lib/billing/stripe";
import {
  fulfillDomainCheckout,
  isDomainCheckoutEvent,
  isDomainCheckoutExpiredEvent,
  releaseExpiredDomainCheckout,
} from "@/lib/domains/fulfillment";
import { fulfillDepositCheckout, isDepositCheckoutEvent } from "@/lib/billing/deposit";
import { syncAccountStatus } from "@/lib/billing/connect";

/**
 * Stripe's callback — the only route in the app that acts on money.
 *
 * Signature verification is not optional here: this endpoint is public, and
 * without it anyone who learned a purchase id could POST a forged
 * `checkout.session.completed` and have us register a domain at our own
 * expense. `constructEvent` needs the EXACT bytes Stripe signed, which is why
 * the body is read with `req.text()` and never parsed first.
 *
 * Two kinds of event arrive here.
 *
 * - **Ours**: a domain purchase. The money is ours and the fulfilment spends it.
 * - **A connected account's**: a booking deposit, charged directly on the
 *   artist's account. The money is theirs; we only record that it arrived.
 *
 * Stripe can deliver those to one endpoint or two, and a dedicated Connect
 * endpoint gets its OWN signing secret. Both layouts are supported: the
 * platform secret is tried first, then the Connect secret if one is set. This
 * is not a fallback that weakens anything — each candidate is a full signature
 * check, and a payload signed by neither is still rejected.
 */

// Node, not edge: the Stripe SDK's crypto and Prisma both need it.
export const runtime = "nodejs";
// A webhook has nothing to cache, and a cached 200 would drop deliveries.
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const stripe = getStripe();

  // De-duplicated: with a single endpoint serving both, the two variables
  // usually hold the same secret and trying it twice proves nothing.
  const secrets = [
    ...new Set(
      [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_CONNECT_WEBHOOK_SECRET]
        .map((value) => value?.trim())
        .filter((value): value is string => Boolean(value))
    ),
  ];

  if (!stripe || secrets.length === 0) {
    return new Response("Billing is not configured", { status: 503 });
  }

  const signature = (await headers()).get("stripe-signature");
  if (!signature) return new Response("Missing signature", { status: 400 });

  const payload = await req.text();

  let event: Stripe.Event | null = null;
  for (const secret of secrets) {
    try {
      event = stripe.webhooks.constructEvent(payload, signature, secret);
      break;
    } catch {
      // Try the next candidate; reported below only if every one fails.
    }
  }

  if (!event) {
    // 400, deliberately: a bad signature is not something Stripe should retry.
    console.error("[stripe] signature verification failed against every configured secret");
    return new Response("Invalid signature", { status: 400 });
  }

  try {
    if (isDomainCheckoutEvent(event)) {
      await fulfillDomainCheckout(event);
    } else if (isDomainCheckoutExpiredEvent(event)) {
      await releaseExpiredDomainCheckout(event);
    } else if (isDepositCheckoutEvent(event)) {
      await fulfillDepositCheckout(event);
    } else if (event.type === "account.updated") {
      // Whether an artist can take cards is Stripe's answer, not ours, and it
      // changes without them touching anything — a document expires, a
      // verification deadline passes.
      await syncAccountStatus(event.data.object as Stripe.Account);
    }
    // Anything else is acknowledged, not processed. Stripe sends every
    // subscribed event type, and a 4xx for one we simply don't handle would
    // look like an outage on their dashboard.
  } catch (error) {
    // 500 asks Stripe to retry. The purchase row already carries the reason,
    // and fulfilment resumes rather than re-registering.
    console.error(`[stripe] handling failed for ${event.id} (${event.type})`, error);
    return new Response("Handler failed", { status: 500 });
  }

  return new Response(null, { status: 204 });
}
