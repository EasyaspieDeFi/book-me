/**
 * Deposit terms.
 *
 * One constant, because two copies of this text is a chargeback waiting to
 * happen: what is stored on the booking as evidence has to be the exact string
 * the client was shown, or it proves nothing. PLAN.md §3 lists this under
 * chargeback exposure — with Tier 1 the money is real card money, and "they
 * agreed to it" only holds if we can produce what "it" said and when.
 *
 * Not server-only: the client component renders it and the server stores it.
 */

export const DEFAULT_DEPOSIT_TERMS =
  "Your deposit may not be refundable. Contact the artist with questions.";

/** The terms in force for a booking — the artist's own, or ours. */
export function depositTerms(stored: string | null | undefined): string {
  return stored?.trim() || DEFAULT_DEPOSIT_TERMS;
}
