# book-me — Product Plan

Booking + bio-link platform for tattoo artists, hair stylists and nail techs. Sister project to
Staging-Totsuka, reusing its booking engine, landing builder, and domain reseller.

**Status:** 2026-08-11 — client-side flow complete end to end: bio page, booking
(instant + inquiry), Tier 0 deposit handoff, self-serve cancel/reschedule,
timezone display, OG cards, first-party analytics, rate limiting.

Artist side complete: signup provisions a shop from trade templates, magic-link
auth, dashboard, deposit confirmation, quoting, and settings for page, services,
hours and days off. Confirmation emails send on booking and on deposit confirm.

**Next:** photo upload (still the one thing an artist cannot do — see §8 and the
storage decision in §6), SMS reminders once 10DLC clears, and caching the public
page. Nothing blocks handing this to a friend except uploads and real email
credentials.

---

## 1. Thesis

The link in an artist's Instagram bio should be a booking funnel with a real deposit
attached, not a list of links. Linktree ($5-9) does nothing transactional. Salon
software (GlossGenius $24-48, Vagaro, Booksy ~$30, Squire $60+) is built around chairs,
POS, inventory, and payroll — weight that solo artists don't want and won't use.

The gap: a fast, mobile-first, Instagram-native page that takes an inquiry, collects a
deposit, and stops no-shows.

**Distribution:** every free page is a billboard. Artists look at each other's links
constantly, and artist-to-artist referral is strong in both trades. Conventions and
shop floors are the second loop.

**First users:** friends who are working tattoo artists, hair stylists and nail techs. Charge them
something token — free users won't tell you when it's bad.

---

## 2. Serving several trades

Booking mode is a property of the **service**, not the account:

```
Service {
  name
  durationMinutes
  priceMode:   FIXED | FROM | QUOTE
  bookingMode: INSTANT | INQUIRY
  deposit
}
```

This is more correct than a per-vertical fork, because the split was never clean:

- Tattoo needs INSTANT for flash days, touch-ups, piercings
- Hair needs INQUIRY for bridal, extensions consults, big color corrections

One artist runs both: *"Small flash — $150, book instantly"* beside *"Custom sleeve —
inquire."*

The trade choice at signup becomes **onboarding config only** — it seeds the service
menu, page sections, and inquiry fields. Template data, not a code fork.

### Why the core flows differ (design context)

- **Hair is instant-book.** Fixed menu, known durations, pick a slot. Calendly-shaped.
- **Tattoo is inquiry-first.** Idea + reference images + placement + size + budget →
  artist quotes → deposit link → *then* scheduling. Often multi-session.

Shipping pure slot-picking to a tattoo artist builds the wrong app.

---

## 3. Deposits — the whole ballgame

`Booking` in Staging-Totsuka has no payment field. This is the gap to build and the
business model.

### Two tiers, explicitly

**Tier 0 — Handoff (free, ships first)**

Artist saves their Cash App / Venmo / Zelle handle. Page renders a prefilled deep link
(`cash.app/$handle/150`, `venmo://paycharge?txn=pay&recipients=…&amount=…`). Booking
sits at `PENDING_DEPOSIT` until the artist taps "got it."

No webhook exists for these — ever. Manual reconciliation is inherent, not a bug.

Known hazards to surface honestly in the UI:
- **Fake payment screenshots are a common scam** on both Venmo and Cash App
- **Venmo personal accounts prohibit business use** — artists do get frozen for this.
  Business profiles exist (~1.9% + $0.10)
- P2P "non-refundable deposit" has no teeth; G&S-tagged payments can still be reversed

Tier 0 exists because Stripe KYC (SSN, bank, business details) is the single biggest
wall between a friend and a live page. It removes it entirely.

**Tier 1 — Verified (v1)**

Stripe Connect Express. Card, Apple Pay, Google Pay, **Cash App Pay** (Stripe supports
this as a payment method — verify current availability/pricing). Venmo is available via
PayPal/Braintree, not Stripe. Webhook auto-confirms the booking. Platform take rate
3-5%.

The upgrade sells itself the first time someone no-shows with a screenshot.

> **Note:** Apple Pay is a card credential in a wrapper — it *is* processing, not an
> alternative to it. The P2P product is Apple Cash, which has no merchant API.

### Chargeback exposure

Capture explicit deposit terms at booking time, timestamped, stored on the booking.
Real liability under Connect.

---

## 4. Pricing

No $10 tier. $10 prices you against Linktree, so buyers evaluate you as a page with
links rather than as the software that stops no-shows. Margin is also thin at that
price: Stripe takes ~5.9% effective on a $10 ticket, SMS is real money (Twilio ~$0.008/msg
plus A2P 10DLC overhead; 40 appointments × confirm + 24h reminder + rebook nudge = 120+
messages), and a bundled `.tattoo` renewal (~$30-50/yr retail) eats a third of the year.
Cheap tiers also concentrate churn.

| Tier | Price | Contents |
|---|---|---|
| **Free** | $0 | Subdomain, portfolio, service menu, inquiries, instant booking, Tier-0 deposits, email confirms, badge on |
| **Pro** | ~$29 | Custom domain included, SMS reminders, client history, rebooking automation, verified deposits at lower take rate, badge off, analytics, voicemail transcription |
| **Shop** | ~$59-79 | Multiple artists, owner dashboard, per-chair calendars, payout splits |
| **AI** | metered | Credit-based add-on |

**Never gate:** the bio page, inquiries, or getting paid. Gating the growth loop or the
money kills adoption.

**Do gate:** things with real marginal cost (SMS, domains, AI) and things that signal
professionalism (badge removal, custom domain).

The "powered by" badge on free pages is the growth engine.

---

## 5. Client history is the moat

Not "CRM" — artists don't want a CRM, they want *my clients*.

**Hair: formula history.** The color formula used last visit. A stylist with two years
of formula notes cannot leave — switching means losing their formula book. Stickiest
feature in the product, and it's a text field.

**Tattoo:** session log, healed photos, aftercare sent, what's left on the sleeve.

Both are cheap and worth more than anything else on the list. Lead the Pro pitch with
them.

---

## 6. AI features

Ranked by value per dollar:

1. **Auto-quoting from reference images.** Client uploads reference + placement + size →
   AI drafts a quote range and session count for one-tap artist approval. Hair: photo →
   "full balayage + toner, ~3.5h, $280-340." One vision call, ~$0.01, directly
   accelerates money. This is the feature that sells the tier.
2. **Voicemail capture + transcription.** Call → greeting → record → transcribe →
   summarize into an inquiry card. ~$0.006/min (Whisper); a 60s voicemail is about a
   penny. Cheap enough to bundle into Pro. Fits the workflow — an artist mid-piece with
   gloves on can't answer a phone but can read a transcript. A recorded greeting stating
   the message is transcribed covers consent.
3. **Inquiry / DM triage.** Instagram DM automation requires the Messenger API for
   Instagram with app review and tight policy limits. Plan for it; don't assume it.

**Not** live conversational voice for now — $0.06-0.15/min all-in plus ~$1.15/mo per
Twilio number and ~$0.014/min inbound. Fifty 3-minute calls is $10-25/mo for one artist,
which can't live in any flat tier. Revisit if demand appears.

Keep the voice layer provider-agnostic — don't hard-couple to Grok.

If live calls ever ship: two-party consent states (CA, FL, IL, PA, WA, MA, others)
require disclosure at call start.

**Metering:** Staging-Totsuka's credit system ports over close to as-is —
`TokenAccount`, `TokenLedgerEntry`, `TokenAllocationRule`, `TokenMonthlyUsage`,
`AiUsageEvent`, plus `lib/tokens/`.

---

## 7. What to port from Staging-Totsuka

Fresh repo, port subsystem by subsystem. **Do not fork** — forking inherits committed
`.env` backups, a 44MB tmux log, 20+ handoff docs, and a 77-model schema that would take
weeks to delete down. **Do not build a shared monorepo** — it couples two products that
should diverge. Target ~20 models.

| Subsystem | Source | Reuse |
|---|---|---|
| Booking engine | `lib/booking/{slots,confirmation,access}.ts`; `Booking`, `BookingCalendar`, `AvailabilityRule`, `AvailabilityException` | ~80%. UTC-stored, timezone-aware, `manageToken` cancel/reschedule links. Already correct. |
| Public booking page | `app/book/[brokerSlug]/[calendarSlug]`, `app/book/manage/[token]` | Direct port |
| Landing builder | `components/landing/sections/` (32 sections), `contentJson` versioning, `renderSection.tsx`, OG image gen at `app/p/[slug]` | Keep the engine, swap the sections |
| Domain reseller | `lib/opensrs/client.ts`, `lib/domains/` (12 files), `lib/cloudflare/dns.ts` | Search → Stripe checkout → OpenSRS register → CF zone provision → assign to page. Rare capability; Linktree doesn't sell domains. |
| Multi-tenant | `lib/auth/tenantContext.ts`, `lib/db/tenantDb.ts` | Broker→LO maps onto Shop→Artist. Chair-renters are LOs. |
| Plumbing | Stripe, Twilio SMS, Resend, `LandingPageLead` UTM capture, `lib/security/rateLimit.ts`, PostHog | Direct |
| AI credits | `lib/tokens/`, token ledger models | Direct |

**Leave behind:** 1003/MISMO, credit, income calc, escrow, conditions, loan e-sign,
Chatwoot, LiveKit, Box/OneDrive, CrewAI.

### Schema notes

- `Booking` needs: `serviceId`, `depositStatus` (NONE | REQUESTED | CLAIMED | VERIFIED |
  WAIVED), `depositAmountCents`, `paymentMethod`, `paymentRef`
- Status expands to: INQUIRY | QUOTED | PENDING_DEPOSIT | CONFIRMED | COMPLETED |
  CANCELLED | NO_SHOW
- New: `Service`, `PayoutHandle`, `BookingAttachment` (reference images), `ClientNote`
- **Drop `@@unique([calendarId, startsAt, status])`** — it will fight processing-gap
  double-booking later (§9)

---

## 8. Instagram WebView is the binding constraint

Nearly all traffic arrives inside the Instagram in-app browser.

- Mobile-first or nothing; sub-1s on 4G
- **Verify Apple Pay / Google Pay actually work in that WebView before committing to
  them.** Known gotcha, deposit conversion lives or dies there, cheap to check now
- Handle format: `book.me/@lucyink` free → `lucyink.tattoo` paid. Natural upgrade ladder
- Portfolio first, booking second — both trades are visual

**Onboarding trick:** import their last N Instagram posts to seed the portfolio. 30
seconds to a real page beats an empty builder. Caveat — IG Basic Display API was
deprecated Dec 2024, so it's Graph API with a business account, or plain upload.

---

## 9. Explicitly deferred

Vertical-specific complexity that must not creep into v0:

- **Processing gaps** (hair) — booking a second client into the 45-min develop window of
  an existing appointment. Genuinely hard scheduling; see the unique-constraint note
- **Rebooking cadence** (hair) — the 6-week loop, biggest retention lever in the trade
- **Multi-session projects** (tattoo) — a sleeve across five sittings, one deposit
  spanning them
- **Consent forms + 18+ verification** (tattoo) — some states require retention
- **Patch tests** (hair color) — 48h prior, allergy liability, strict in UK/EU
- Live conversational voice (§6)
- Domain purchase — it's the upsell, not the wedge

---

## 10. v0 scope

For one friend, hand-held, 2-3 weeks:

- Bio page + portfolio grid
- Service menu with per-service INSTANT/INQUIRY mode
- Inquiry form with reference image upload
- Deposit request — **Tier 0 handoff only**
- SMS confirmation

No Stripe, no self-serve calendar beyond INSTANT services, no domain purchase, no AI.
Stripe lands in v1 after watching two friends actually run it.

---

## 11. Open questions

- Does $29 survive contact with the friends? Test before building the tier
- Which v0 features are load-bearing for that price
- Name and domain for the product itself

## 12. Risks

- Crowded market; solo operators churn when they stop working
- Chargebacks on "non-refundable" deposits — real exposure under Connect
- Friends pay nothing and won't volunteer that it's bad
- Instagram is both the distribution and the platform risk
