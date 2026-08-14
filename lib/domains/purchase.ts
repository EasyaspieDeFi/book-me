import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getStripe } from "@/lib/billing/stripe";
import { checkAvailability, getQuote, openSrsIsConfigured } from "@/lib/registrar/opensrs";
import { registrantIsComplete } from "./registrant";
import { retailQuote } from "./pricing";
import { isReservedHostname, registrableDomain, validateHostname } from "./hostname";

/**
 * Taking the order.
 *
 * The sequence matters. We reserve the hostname in our own database BEFORE
 * sending anyone to Stripe, because the alternative is two artists paying for
 * the same name and one of them getting a refund and an apology. The row is
 * created as PENDING_PAYMENT and the unique index on `hostname` is what makes
 * the reservation real.
 *
 * Nothing here talks to the registrar in a way that spends money — availability
 * and pricing are reads. The single irreversible step lives in fulfillment.ts,
 * behind a settled payment.
 */

export type CheckoutResult = { ok: true; url: string } | { ok: false; error: string };

/** How long an unpaid reservation blocks a hostname before anyone may retry. */
const RESERVATION_MINUTES = 30;

export async function createDomainCheckout(input: {
  shopId: string;
  buyerUserId: string;
  pageId: string;
  hostname: string;
  origin: string;
}): Promise<CheckoutResult> {
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Card payments aren't switched on yet." };
  if (!openSrsIsConfigured()) return { ok: false, error: "Domains aren't switched on yet." };

  const validated = validateHostname(input.hostname);
  if (!validated.ok) return { ok: false, error: validated.error };

  const hostname = validated.hostname;
  const apex = registrableDomain(hostname);

  if (isReservedHostname(hostname)) {
    return { ok: false, error: "That domain isn't one you can buy here." };
  }

  const [shop, page] = await Promise.all([
    prisma.shop.findUnique({
      where: { id: input.shopId },
      include: { registrarProfile: true },
    }),
    // Scoping by shopId is the ownership check — a forged pageId cannot attach
    // someone else's page to this purchase.
    prisma.page.findFirst({
      where: { id: input.pageId, shopId: input.shopId },
      select: { id: true },
    }),
  ]);

  if (!shop) return { ok: false, error: "That isn't yours to change." };
  if (!page) return { ok: false, error: "Pick which page the domain should open." };

  if (!registrantIsComplete(shop.registrarProfile)) {
    return { ok: false, error: "Add your registration details first — ICANN requires them." };
  }

  const reserved = await reserveHostname({ hostname, shopId: input.shopId, pageId: page.id });
  if (!reserved.ok) return reserved;

  // Uncached: the registrar's cached answer is fine for a search box and not
  // fine one click before we charge for a name someone else may have just taken.
  const availability = await checkAvailability(apex, { noCache: true });
  if (availability.status !== "available") {
    return { ok: false, error: `${apex} isn't available — ${availability.message.toLowerCase()}` };
  }

  const quote = retailQuote(await getQuote(apex, 1));

  /**
   * One order per reservation.
   *
   * `customDomainId` is unique on DomainPurchase, so a second attempt at the
   * same hostname — a double-tapped Buy button, or abandoning Stripe and coming
   * back — cannot create a second row. Reusing the existing unpaid one is also
   * the honest model: it is the same order, re-quoted, not a new one.
   */
  const existingOrder = await prisma.domainPurchase.findUnique({
    where: { customDomainId: reserved.domainId },
    select: { id: true, checkoutStatus: true },
  });

  // Paid already. Sending them back to Stripe would charge twice for one
  // domain, and the thing that is stuck is fulfilment, not payment.
  if (existingOrder?.checkoutStatus === "COMPLETED") {
    return {
      ok: false,
      error: "You've already paid for that one — we're still setting it up. Check back shortly.",
    };
  }

  const orderFields = {
    shopId: input.shopId,
    buyerUserId: input.buyerUserId,
    pageId: page.id,
    hostname,
    registrationYears: quote.years,
    currency: quote.currency,
    quotedSubtotalCents: quote.subtotalCents,
    quotedIcannFeeCents: quote.icannFeeCents,
    markupCents: quote.markupCents,
    quotedTotalCents: quote.retailTotalCents,
  };

  const purchase = existingOrder
    ? await prisma.domainPurchase.update({
        where: { id: existingOrder.id },
        data: {
          ...orderFields,
          // Re-quoted, so the old session's amount is stale and must not be
          // payable. Clearing the id also frees the unique slot for the new one.
          checkoutStatus: "CREATED",
          stripeCheckoutSessionId: null,
          lastError: null,
        },
      })
    : await prisma.domainPurchase.create({
        data: { ...orderFields, customDomainId: reserved.domainId },
      });

  // Everything fulfilment needs, on the object Stripe hands back. The webhook
  // reads the purchase row by id and treats the rest as a cross-check.
  const metadata = {
    type: "domain_registration",
    domainPurchaseId: purchase.id,
    shopId: input.shopId,
    hostname,
  };

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: shop.registrarProfile?.email,
      line_items: [
        {
          // Inline price_data, not a catalogue Price: registry pricing differs
          // per TLD and changes without notice, so the amount is whatever was
          // quoted seconds ago and recorded on the purchase row.
          price_data: {
            currency: quote.currency.toLowerCase(),
            unit_amount: quote.retailTotalCents,
            product_data: {
              name: hostname,
              description: `Domain registration — ${quote.years} year, renews ${quote.years === 1 ? "annually" : "at term"}`,
            },
          },
          quantity: 1,
        },
      ],
      success_url: `${input.origin}/dashboard/domains?bought=${purchase.id}`,
      cancel_url: `${input.origin}/dashboard/domains?cancelled=${purchase.id}`,
      metadata,
      payment_intent_data: { metadata },
    });

    if (!session.url) throw new Error("Stripe returned a session with no URL.");

    await prisma.domainPurchase.update({
      where: { id: purchase.id },
      data: { stripeCheckoutSessionId: session.id },
    });

    return { ok: true, url: session.url };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn't start checkout.";

    await prisma.$transaction([
      prisma.domainPurchase.update({
        where: { id: purchase.id },
        data: { checkoutStatus: "FAILED", lastError: message },
      }),
      // Release the reservation. The artist never got as far as paying, and
      // holding the name hostage after our own failure is indefensible.
      prisma.customDomain.deleteMany({
        where: { id: reserved.domainId, status: "PENDING_PAYMENT" },
      }),
    ]);

    return { ok: false, error: "Couldn't start checkout. Try again in a moment." };
  }
}

/**
 * Claims the hostname for this shop, or explains who holds it.
 *
 * A stale unpaid reservation is recycled: someone who opened checkout and
 * closed the tab should not park a name indefinitely. A reservation held by the
 * same shop is always reusable, so a second attempt after a failed card is not
 * blocked by the artist's own first attempt.
 */
async function reserveHostname(input: {
  hostname: string;
  shopId: string;
  pageId: string;
}): Promise<{ ok: true; domainId: string } | { ok: false; error: string }> {
  const existing = await prisma.customDomain.findUnique({
    where: { hostname: input.hostname },
    select: { id: true, shopId: true, status: true, createdAt: true },
  });

  if (existing) {
    if (existing.status === "ACTIVE" || existing.status === "REGISTERING") {
      return {
        ok: false,
        error:
          existing.shopId === input.shopId
            ? "You already own that one."
            : "That domain is already in use here.",
      };
    }

    const isOwn = existing.shopId === input.shopId;
    const isStale =
      existing.createdAt.getTime() < Date.now() - RESERVATION_MINUTES * 60_000;

    if (!isOwn && !isStale) {
      return { ok: false, error: "Someone is buying that one right now. Try again shortly." };
    }

    const domain = await prisma.customDomain.update({
      where: { id: existing.id },
      data: {
        shopId: input.shopId,
        pageId: input.pageId,
        status: "PENDING_PAYMENT",
        lastError: null,
      },
    });
    return { ok: true, domainId: domain.id };
  }

  try {
    const domain = await prisma.customDomain.create({
      data: {
        shopId: input.shopId,
        pageId: input.pageId,
        hostname: input.hostname,
        status: "PENDING_PAYMENT",
      },
    });
    return { ok: true, domainId: domain.id };
  } catch (error) {
    // Two checkouts for the same name in the same instant. The unique index is
    // the arbiter; the loser is told to try again rather than shown a stack.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: "Someone is buying that one right now. Try again shortly." };
    }
    throw error;
  }
}
