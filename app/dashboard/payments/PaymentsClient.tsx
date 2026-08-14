"use client";

import { useEffect, useState, useTransition } from "react";
import { openStripeDashboard, startConnectOnboarding, syncConnectStatus } from "./actions";

/**
 * The Stripe Connect panel.
 *
 * Three states worth distinguishing, because they need three different things
 * from the artist: not connected at all, connected but not yet able to charge
 * (Stripe still reviewing), and live.
 */
export function ConnectPanel({
  connected,
  chargesEnabled,
  payoutsEnabled,
  feeBps,
  checkOnLoad,
}: {
  connected: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  feeBps: number;
  /** True when they just came back from Stripe, so we re-check immediately. */
  checkOnLoad: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [checked, setChecked] = useState(false);

  // Stripe's account.updated webhook can land after the redirect, so the page
  // they return to would otherwise say "not connected" one second after they
  // finished connecting.
  useEffect(() => {
    if (!checkOnLoad || checked) return;
    setChecked(true);
    startTransition(async () => {
      await syncConnectStatus();
    });
  }, [checkOnLoad, checked]);

  const go = (action: () => Promise<{ ok: true; url: string } | { ok: false; error: string }>) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      // Stripe is a third-party host, so the redirect happens here rather than
      // in the server action.
      if (result.ok) window.location.href = result.url;
      else setError(result.error);
    });
  };

  if (!connected) {
    return (
      <div className="mt-4">
        <div className="rounded-2xl border border-line p-4">
          <p className="text-[15px] font-medium">Take deposits by card</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
            Card, Apple Pay and Google Pay. The deposit confirms the booking automatically, so
            nobody has to trust a screenshot. Money goes straight to your own Stripe account.
          </p>
          <p className="mt-2.5 text-[12.5px] leading-relaxed text-faint">
            Stripe will ask for your legal name, date of birth, address, bank details and the
            last four of your SSN — they have to, it&apos;s the law for handling card money.
            Takes about ten minutes.{" "}
            {feeBps > 0
              ? `We take ${(feeBps / 100).toFixed(feeBps % 100 === 0 ? 0 : 1)}% of each deposit, on top of Stripe's own fee.`
              : "We take nothing on top of Stripe's own fee."}
          </p>
        </div>

        {error && <p className="mt-3 text-[13px] text-red-400">{error}</p>}

        <button
          type="button"
          disabled={pending}
          onClick={() => go(startConnectOnboarding)}
          className="mt-4 h-11 w-full rounded-full bg-accent text-[14px] font-medium text-accent-ink disabled:opacity-40"
        >
          {pending ? "Opening Stripe…" : "Set up card payments"}
        </button>

        <p className="mt-3 text-[12.5px] text-faint">
          You don&apos;t have to. Cash App and Venmo keep working exactly as they do now.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-4">
      <div
        className={`rounded-2xl border p-4 ${chargesEnabled ? "border-muted" : "border-amber-500/40"}`}
      >
        <p className="text-[15px] font-medium">
          {chargesEnabled ? "Card payments are on" : "Stripe is still checking your details"}
        </p>

        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          {chargesEnabled
            ? "Clients can pay their deposit by card, and the booking confirms itself when they do."
            : "You've finished the form, but Stripe hasn't cleared the account yet. Clients won't see the card option until it does — this is usually minutes, sometimes a day."}
        </p>

        {chargesEnabled && !payoutsEnabled && (
          // Charging and getting paid out are separate switches at Stripe, and
          // an artist taking money they cannot withdraw needs telling.
          <p className="mt-2.5 text-[12.5px] leading-relaxed text-amber-400">
            Payouts to your bank aren&apos;t enabled yet — Stripe usually needs one more detail.
            Open Stripe to finish.
          </p>
        )}
      </div>

      {error && <p className="mt-3 text-[13px] text-red-400">{error}</p>}

      <div className="mt-4 flex flex-wrap gap-4">
        <button
          type="button"
          disabled={pending}
          onClick={() => go(openStripeDashboard)}
          className="text-[13px] text-muted underline underline-offset-4 disabled:opacity-40"
        >
          Open Stripe
        </button>

        {!chargesEnabled && (
          <>
            <button
              type="button"
              disabled={pending}
              onClick={() => go(startConnectOnboarding)}
              className="text-[13px] text-muted underline underline-offset-4 disabled:opacity-40"
            >
              Finish setting up
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setError(null);
                startTransition(async () => {
                  const result = await syncConnectStatus();
                  if (!result.ok) setError(result.error);
                });
              }}
              className="text-[13px] text-muted underline underline-offset-4 disabled:opacity-40"
            >
              {pending ? "Checking…" : "Check again"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
