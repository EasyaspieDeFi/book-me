"use client";

import { useState, useTransition } from "react";
import type { PayoutLink } from "@/lib/payout";
import { formatCents } from "@/lib/money";
import { claimDeposit, startCardDeposit } from "./actions";

const METHOD = {
  CASHAPP: "CASHAPP_HANDOFF",
  VENMO: "VENMO_HANDOFF",
  ZELLE: "ZELLE_HANDOFF",
} as const;

/**
 * The deposit step, in both tiers.
 *
 * Tier 1 (card) is offered first when the artist has connected Stripe, because
 * it is the only option that actually settles: the booking confirms itself the
 * moment the payment clears. Tier 0 handoff sits underneath it — the client
 * pays in their own app and then tells us they did, which is a claim and never
 * a confirmation, so the copy here never says "paid".
 *
 * Both are shown when both are available. An artist who has connected Stripe
 * usually still wants to accept Cash App from the regulars who always use it.
 */
export function DepositStep({
  token,
  amountCents,
  links,
  terms,
  claimed,
  cardEnabled,
}: {
  token: string;
  amountCents: number;
  links: PayoutLink[];
  terms: string | null;
  claimed: boolean;
  /** The artist has a Stripe account that can actually take a charge today. */
  cardEnabled: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [copied, setCopied] = useState<string | null>(null);

  if (claimed) {
    return (
      <div className="mt-8 rounded-2xl border border-line p-5">
        <h2 className="text-[15px] font-medium">Deposit sent</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          The artist will confirm it on their end and your booking will move to confirmed. If
          anything looks wrong, message them on Instagram.
        </p>
      </div>
    );
  }

  function claim(provider: keyof typeof METHOD) {
    setError(null);
    startTransition(async () => {
      const result = await claimDeposit(token, METHOD[provider]);
      if (!result.ok) setError(result.error);
    });
  }

  function payByCard() {
    setError(null);
    startTransition(async () => {
      const result = await startCardDeposit(token);
      // Stripe is a third-party host, so the redirect happens here.
      if (result.ok) window.location.href = result.url;
      else setError(result.error);
    });
  }

  return (
    <div className="mt-8 rounded-2xl border border-line p-5">
      <h2 className="text-[15px] font-medium">Send your {formatCents(amountCents)} deposit</h2>
      <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
        {cardEnabled
          ? "Paying by card holds your slot straight away. The other options need the artist to confirm first."
          : "This slot isn’t held until the artist confirms your deposit."}
      </p>
      {terms && <p className="mt-2 text-[12.5px] leading-relaxed text-faint">{terms}</p>}

      {cardEnabled && (
        <button
          type="button"
          disabled={pending}
          onClick={payByCard}
          className="mt-5 flex h-12 w-full items-center justify-between rounded-full bg-accent px-5 text-[15px] font-medium text-accent-ink disabled:opacity-40"
        >
          <span>{pending ? "Opening…" : "Pay by card"}</span>
          <span className="tabular text-[13px] opacity-70">
            {formatCents(amountCents)}
          </span>
        </button>
      )}

      {cardEnabled && links.length > 0 && (
        <p className="mt-5 text-[12.5px] uppercase tracking-eyebrow text-faint">Or</p>
      )}

      <div className="mt-5 space-y-2.5">
        {links.map((link) =>
          link.url ? (
            <a
              key={link.provider}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => claim(link.provider as keyof typeof METHOD)}
              // Demoted to an outline when card is available: two filled
              // buttons would give equal weight to the option that settles and
              // the one that needs the artist to go and check their phone.
              className={`flex h-12 items-center justify-between rounded-full px-5 text-[15px] font-medium ${
                cardEnabled ? "border border-line" : "bg-accent text-accent-ink"
              }`}
            >
              <span>Pay with {link.label}</span>
              <span className="tabular text-[13px] opacity-70">{link.handle}</span>
            </a>
          ) : (
            // Zelle has no payment URL — it only exists inside each bank's app,
            // so the best we can do is hand over the handle.
            <button
              key={link.provider}
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(link.handle);
                setCopied(link.provider);
                claim(link.provider as keyof typeof METHOD);
              }}
              className="flex h-12 w-full items-center justify-between rounded-full border border-line px-5 text-[15px] font-medium"
            >
              <span>{copied === link.provider ? "Copied" : `${link.label} — copy handle`}</span>
              <span className="tabular text-[13px] text-muted">{link.handle}</span>
            </button>
          )
        )}
      </div>

      {error && <p className="mt-4 text-[13.5px] text-red-400">{error}</p>}

      <button
        type="button"
        disabled={pending}
        onClick={() => claim("CASHAPP")}
        className="mt-5 w-full text-[13px] text-muted underline underline-offset-4 disabled:opacity-40"
      >
        {pending ? "Saving…" : "I already sent it"}
      </button>
    </div>
  );
}
