# Custom domains — switching it on

The code is complete and unit-tested. Nothing here is live until three services
are configured, and the dashboard says "Domain buying isn't switched on for this
deployment yet" until they are.

## What happens when an artist buys

1. They search in `/dashboard/domains`. We ask OpenSRS what's available and what
   it costs, add `DOMAIN_MARKUP_CENTS` per year, and show the retail price.
2. They tap Buy. We reserve the hostname in our own database **first** — the
   unique index on `CustomDomain.hostname` is what stops two artists paying for
   the same name — then create a Stripe Checkout Session priced from that quote.
3. Stripe redirects them back and calls `POST /api/billing/webhook`.
4. Fulfilment creates the Cloudflare zone, registers at OpenSRS against that
   zone's nameservers, points a proxied CNAME at the app, and marks the domain
   `ACTIVE`. Their page now serves on it.

The only irreversible step is the registration. It is guarded twice: the Stripe
event id is claimed to stop concurrent redeliveries, and `registrarReference` on
the purchase row means a retry resumes at DNS rather than buying a second year.

## Configuration

All of it lives in `.env` — see `.env.example` for the annotated list. Put your
own keys in; don't paste them into a chat or a commit.

**Stripe.** `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Start with test-mode
keys (`sk_test_…`). The webhook must be subscribed to two events:

- `checkout.session.completed` — provisions the domain
- `checkout.session.expired` — releases an abandoned hostname reservation

**OpenSRS.** `OPENSRS_USERNAME`, `OPENSRS_API_KEY`, and `OPENSRS_ENV`. `OPENSRS_ENV`
defaults to `ote`, the sandbox — only `live` spends real money. Registration is
additionally opt-in via `OPENSRS_ENABLE_REGISTRATION=1`, so a box holding live
credentials still cannot buy anything until that is deliberately set.

**Cloudflare.** `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The token needs
Zone:Edit and DNS:Edit at the **account** level, not scoped to one zone — we
create a new zone per purchased domain.

Note that the buy flow checks OpenSRS *and* Stripe together, so Stripe keys alone
won't let you exercise it end to end.

## Testing locally

Stripe cannot reach `localhost`, so forward its events with the Stripe CLI:

```bash
stripe listen --forward-to localhost:3000/api/billing/webhook
```

That prints a `whsec_…` — it is a **different secret** from the dashboard's, and
it is the one that has to be in `.env` while you test locally. Then, in another
terminal:

```bash
npm run dev
```

Buy a domain with Stripe's test card `4242 4242 4242 4242`, any future expiry,
any CVC. Watch the `stripe listen` terminal for the delivery and the app log for
fulfilment.

To exercise fulfilment failures without a card, resend a captured event:

```bash
stripe events resend <evt_id>
```

## Operational notes

**Renewals are not implemented.** Domains are registered for a year,
`registrationExpiresAt` is recorded, and nothing charges or renews at term. With
a margin now configured this is revenue with a deadline attached — it is the next
real piece of work.

**A failed registration keeps the money.** If the registrar refuses after payment
settles, the purchase row holds the registrar's own error text and the domain
shows as `FAILED` in the artist's dashboard with "You were charged for this one".
There is no automatic refund; that is a human decision, made in Stripe.

**Nothing is deleted on failure.** A domain that fails provisioning keeps its
reservation so the hostname cannot be resold while we work out what happened.

## What is not built

- Renewals and expiry warnings
- Transfer-in of a domain the artist already owns elsewhere (Staging-Totsuka has
  this; it was deliberately not ported — it has its own failure modes)
- Refund automation
- Bundling a domain into a subscription tier, which is what PLAN.md §4 originally
  proposed. Domains are sold à la carte with a per-year margin instead.
