/**
 * What the artist pays, versus what the domain costs us.
 *
 * Kept apart from the registrar client so the retail price is one pure function
 * over a wholesale quote — the number on the checkout button and the number in
 * the DomainPurchase row come from the same call, and there is exactly one
 * place to look when a receipt is questioned.
 */

export type WholesaleQuote = {
  domain: string;
  years: number;
  currency: string;
  subtotalCents: number;
  icannFeeCents: number;
  totalCents: number;
};

export type RetailQuote = WholesaleQuote & {
  /** Our margin, in cents, already included in `retailTotalCents`. */
  markupCents: number;
  retailTotalCents: number;
};

/**
 * Flat cents added per registration year, from DOMAIN_MARKUP_CENTS.
 *
 * The domain is sold à la carte WITH a margin — decided deliberately, against
 * PLAN.md §4's alternative of bundling it into Pro. The margin has to cover a
 * real cost, not just profit: Stripe takes roughly 2.9% + 30¢, which on a ~$15
 * registration is about 6% effective, and a domain that fails to register is a
 * support conversation rather than a refund button.
 *
 * Per YEAR, not per purchase — registry fees recur annually, so a margin priced
 * once would go negative the moment renewals land.
 *
 * The code default is still zero, and stays that way. Configuration is the
 * place a price gets chosen; a deployment that never set the variable has not
 * chosen one, and should charge cost rather than a number a library invented.
 * The intended live value is in .env.example.
 */
export function markupCentsPerYear(): number {
  const raw = Number(process.env.DOMAIN_MARKUP_CENTS ?? "0");
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.round(raw);
}

/** Applies the configured markup to a wholesale quote. */
export function retailQuote(quote: WholesaleQuote): RetailQuote {
  const markupCents = markupCentsPerYear() * Math.max(1, quote.years);
  return {
    ...quote,
    markupCents,
    retailTotalCents: quote.totalCents + markupCents,
  };
}
