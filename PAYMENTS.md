# Deposits — the two tiers

Per PLAN.md §3. Both are live; each artist chooses, and most will want both.

## Tier 0 — handoff (default, no setup)

The artist saves a Cash App, Venmo or Zelle handle. The client taps a prefilled
deep link, pays in their own app, and then tells us they did. The booking sits at
`PENDING_DEPOSIT` with `depositStatus = CLAIMED` until the artist confirms it
against their own phone.

**This can never be verified automatically.** There is no webhook for a personal
Cash App or Venmo transfer, and fake payment screenshots are a known scam on
both. That is a property of the rail, not a gap in the code, and the UI says so
rather than implying the money arrived.

Tier 0 exists because Stripe's KYC — SSN, bank details, business questions — is
the single biggest wall between a friend and a live page. It removes the wall
entirely, at the cost of verification.

## Tier 1 — card (opt-in, Stripe Connect)

The artist connects a Stripe Express account at `/dashboard/payments`. Clients
then pay by card, Apple Pay or Google Pay, and `checkout.session.completed`
confirms the booking automatically. `depositStatus` goes straight to `VERIFIED`
and nobody has to adjudicate a screenshot.

**Direct charges.** The charge is created *on the artist's account*: they are
merchant of record, their name is on the client's statement, the money lands in
their balance, and they own any dispute. That is the honest arrangement — a
contested deposit is an argument about their work — and it keeps the platform
out of chargeback liability for services it did not perform.

Practical consequences:

- Refunds and disputes are handled in the artist's own Stripe dashboard, not by
  us. `/dashboard/payments` links straight into it.
- We never see the money. There is no platform balance to reconcile.
- `charges_enabled` is Stripe's answer, mirrored via `account.updated`. It flips
  both ways without the artist doing anything, so the card button is gated on
  the live value rather than on "they finished onboarding once".

## Take rate

`DEPOSIT_PLATFORM_FEE_BPS`, in basis points. **Currently 0** — the rail ships
before the take rate does. PLAN.md §3 pencils in 3–5%; §4 promises Pro members a
lower rate, which is not buildable until subscriptions exist.

Whatever is configured is snapshotted onto `Booking.platformFeeCents` at charge
time, so changing the rate never rewrites what a past client was charged. The
value is floored (never take more than the rate says), capped at 10% in code
against a fat-fingered env value, and can never meet or exceed the charge, which
Stripe would reject.

## Chargeback defence

`Booking.depositTermsText` is frozen at the moment the client starts a card
payment, and `depositTermsAcceptedAt` is stamped when it settles. The stored
text comes from `lib/booking/terms.ts` — the same constant the client is shown,
deliberately, because evidence that does not match what was displayed proves
nothing. The terms also appear on Stripe's own checkout page.

## Configuration

Uses the same `STRIPE_SECRET_KEY` as domain purchases; Connect must be enabled
on the account with Express available. Beyond the domain events, subscribe:

- `checkout.session.completed` **on connected accounts** — confirms the booking
- `account.updated` **on connected accounts** — tracks `charges_enabled`

If you configure a separate "events on connected accounts" endpoint, it gets its
own signing secret — put it in `STRIPE_CONNECT_WEBHOOK_SECRET`. With one
combined endpoint, leave that unset; `STRIPE_WEBHOOK_SECRET` covers both. The
webhook route tries every configured secret and rejects a payload signed by
none.

## Testing locally

```bash
stripe listen --forward-to localhost:3000/api/billing/webhook
```

Connect onboarding in test mode accepts Stripe's dummy identity data — use the
"skip" links Stripe offers on a test account rather than inventing an SSN. Pay
with `4242 4242 4242 4242`.

## What is not built

- Refunds from inside book-me. The artist does them in Stripe; we do not write
  the booking back to a refunded state.
- Pay-in-full at booking. The rail supports any amount; only the deposit path is
  wired.
- Cash App Pay as a Stripe payment method. PLAN.md §3 notes it is worth
  enabling — it needs turning on in the Stripe dashboard and verifying against
  Connect direct charges.
- Any take rate. See above.
