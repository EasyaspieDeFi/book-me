/**
 * Tier 0 deposit handoff: deep links into the client's own payment app.
 *
 * Nothing here can be verified. There is no webhook for a Cash App or Venmo
 * personal transfer, so a booking stays PENDING_DEPOSIT until the artist
 * confirms against their own phone. That limitation is the product's, not a
 * bug — see Booking.depositStatus.
 *
 * These are https links, not custom schemes (`venmo://`, `cashme://`). The
 * Instagram in-app browser frequently refuses to open custom schemes, and a
 * dead pay button is worse than an extra tap.
 */

export type PayoutProvider = "CASHAPP" | "VENMO" | "ZELLE";

export type PayoutLink = {
  provider: PayoutProvider;
  label: string;
  handle: string;
  /** null when the provider has no linkable payment URL — see Zelle below. */
  url: string | null;
  /** What to tell the client when there is no link to tap. */
  instruction: string | null;
};

/** Cents to a plain decimal string, as payment URLs expect ("25", "12.50"). */
function amountParam(cents: number): string {
  return (cents / 100).toFixed(2).replace(/\.00$/, "");
}

export function buildPayoutLink(params: {
  provider: PayoutProvider;
  handle: string;
  amountCents: number;
  note: string;
}): PayoutLink {
  const { provider, handle, amountCents, note } = params;
  const amount = amountParam(amountCents);

  switch (provider) {
    case "CASHAPP": {
      // cash.app/$cashtag/25 prefills the amount. Tolerate a handle with or
      // without the leading $.
      const tag = handle.startsWith("$") ? handle.slice(1) : handle;
      return {
        provider,
        label: "Cash App",
        handle: `$${tag}`,
        url: `https://cash.app/$${encodeURIComponent(tag)}/${amount}`,
        instruction: null,
      };
    }

    case "VENMO": {
      const user = handle.startsWith("@") ? handle.slice(1) : handle;
      const query = new URLSearchParams({ txn: "pay", amount, note });
      return {
        provider,
        label: "Venmo",
        handle: `@${user}`,
        url: `https://venmo.com/${encodeURIComponent(user)}?${query.toString()}`,
        instruction: null,
      };
    }

    case "ZELLE": {
      // Zelle has no public deep link or web payment URL — it lives inside each
      // bank's own app. The only honest option is to show the handle to copy.
      return {
        provider,
        label: "Zelle",
        handle,
        url: null,
        instruction: `Send ${formatAmount(amountCents)} to ${handle} in your banking app.`,
      };
    }
  }
}

function formatAmount(cents: number): string {
  const amount = amountParam(cents);
  return `$${amount}`;
}

/** The note that travels with the payment, so the artist can match it up. */
export function depositNote(params: { shopName: string; clientName: string }): string {
  return `Deposit — ${params.clientName} (${params.shopName})`;
}
