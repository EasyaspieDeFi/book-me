# book-me — brand identity

The identity exists to solve one problem the product has: **it must be visible enough
to spread, and quiet enough that an artist doesn't resent it sitting on their page.**

Every free page carries our badge (PLAN §4), and artists find the product by tapping it
on a peer's page. That badge is the whole growth loop. It also sits inside a page the
artist has themed themselves — lime on black, bubblegum pink, Y2K chrome. An identity
that fought those themes would be the first thing they paid to remove; an identity too
faint to read wouldn't spread at all. Everything below follows from that tension.

---

## 1. Positioning

|  |  |
|---|---|
| **What it is** | A booking funnel with a deposit attached, in an Instagram bio link. |
| **What it is not** | A link list (Linktree). Salon software (GlossGenius, Booksy, Squire). |
| **Who it's for** | Solo tattoo artists, hair stylists and nail techs. |
| **The promise** | Your slot is held. |
| **Tagline** | *It holds your place.* |

The tagline is deliberately about **time**, not about software. Every competitor sells
features; the thing an artist actually buys is a client who turns up. "Hold" is also the
literal mechanic — a Tier-0 deposit moves a booking from *awaiting deposit* to *held*.

### On the name

`book-me` is a placeholder that has earned its keep (PLAN §11 still lists naming as open).
It is verb-first, says what it does, and survives being spoken across a shop floor. Its
weakness is search and trademark: it is generic. **If it ever changes, the mark below
survives** — nothing in the identity depends on the letters.

Written form, always: lowercase, hyphenated, one word — `book-me`. Never *BookMe*,
*Book Me*, *book me*, or *Book-Me*. Handles are written `book.me/@yourname`.

---

## 2. The mark — "the stub"

A ticket with its tear line off-centre, drawn on a 24×24 grid as one closed path
(`MARK_PATH` in [lib/brand.ts](lib/brand.ts)).

**Why a ticket.** A ticket is a claim on a time that has not happened yet — which is
exactly what a deposit buys. It carries the right associations (a stub is proof you
paid; a torn stub is a slot spoken for) without belonging to any one trade. It is also
the only concept tested here that stayed neutral across all three: needles read tattoo,
scissors read hair, and a calendar square reads Calendly — the product this explicitly
is not.

**Why off-centre.** A centred tear reads as a folded card. Moving it to x=8.5 makes the
smaller compartment read as a stub, which is the whole idea, and it makes the silhouette
asymmetric — the cheapest way to be recognisable at 16px.

**Why the notches are load-bearing.** At favicon size the tear disappears first. The two
concave bites on the top and bottom edges are what separate the mark from every other
rounded rectangle in a tab strip, so they are cut into the path itself rather than drawn
as decoration. `Mark` drops the tear below 18px on purpose — at that size it stops
reading as a perforation and starts reading as dirt.

**Considered and rejected:**

| Idea | Why not |
|---|---|
| Bookmark / ribbon | Identical to the save icon in every UI kit. |
| The hyphen from the name, set in violet | Dies if the name changes; not a mark at icon size. |
| Needle, shears, or nail form | Picks one trade out of three. The product's own thesis is that it serves all three. |
| Calendar square with a filled cell | Reads as Calendly — the shape of the competitor, not of this. |

### Usage

- Draws in `currentColor`. Nothing in `Mark` picks a colour, which is what lets the same
  component sit on product chrome and inside a badge on an artist's own palette.
- Minimum size 14px. Below that, use nothing rather than a smaller mark.
- Clear space: half the mark's width on all sides.
- Never re-draw it. Four engines render this identity (browser, Satori, email HTML,
  print) and all four read from `lib/brand.ts`.
- Never rotate, outline-and-fill at once, add a gradient to it, or place it on a photo
  without a ground behind it.

---

## 3. Colour

Stencil violet, `#9b87ff`. The colour of a tattoo transfer, of the purple toner stylists
use to kill brass, and of the chrome nail techs reach for — one hue that is literally
true for all three trades, which is rarer than it sounds.

| Token | Value | Where |
|---|---|---|
| `--accent` | `155 135 255` | Product chrome: landing, signup, dashboard |
| `BRAND_VIOLET` | `#9b87ff` | The literal, for surfaces outside CSS (favicon, OG cards) |
| `VIOLET_ON_PAPER` | `#5f43cc` | Email only — the on-dark violet is 2.1:1 on white |
| `--canvas` … `--faint` | see [globals.css](app/globals.css) | The violet-biased dark ground |

Three rules:

1. **`--accent` is not the brand colour on a public page.** An artist's theme overrides
   that variable — that is the point of the theme system. Anywhere the mark must read as
   *ours* rather than *theirs*, import `BRAND_VIOLET` directly.
2. **The badge inherits the artist's palette, deliberately.** It uses `text-faint`,
   `border-line` and a mark in *their* accent. The upgrade path is meant to be "pay to
   remove it", not "hate it".
3. **Violet is a signature, not a surface.** On a 1200×630 share card it is the mark and
   one rule. Never a violet background, never violet body text.

Semantic colours (`--good`, `--warn`, `--bad`) are deliberately off-hue from the accent
so a confirmation never reads as branding.

---

## 4. Type

| Role | Face | Notes |
|---|---|---|
| Display | Instrument Serif | High-contrast serif. Carries names, headlines, the tagline. |
| Body / UI | Inter | Anything a client has to read or tap. |
| Page themes | Space Grotesk, JetBrains Mono, Caveat, Bebas Neue | The artist's choice, not ours — see `FONT_PAIRS`. |

**The serif is the artist's register, not ours.** It sets their name at 42px on their
page. The product's own name is therefore set in Inter Medium at −0.02em, never in the
serif — the one exception is the tagline on the landing page and in the email footer,
where the serif signs off rather than competes.

Tighten the wordmark's tracking. At default spacing `book-me` reads as two words; the
hyphen is doing structural work.

---

## 5. Voice

Plain, second person, short sentences. The reader is standing in a shop with gloves on.

- **Say what a thing does, not what it is.** "Deposits that hold the slot", not
  "integrated payment solutions".
- **Use trade words** — flash, fills, colour correction, touch-up. Getting these wrong
  is the fastest way to be dismissed by the only people who matter.
- **Be honest about the sharp edges.** The landing page says out loud that nobody can
  verify a Cash App transfer and that fake screenshots are common. Artists have been
  burned by software that oversold; the credibility is worth more than the polish.
- **British spelling** (colour, centre) — consistent with the codebase.
- Never exclamation marks, emoji, "Awesome!", "Oops!", or "we're excited to".
- Never call it a CRM (PLAN §5). Say *my clients*.

Error copy names what happened and what to do: *"That sign-in link has expired or was
already used. Request a new one."*

---

## 6. Where it appears

| Surface | Treatment | File |
|---|---|---|
| Landing | Full volume — lockup, display serif, tagline sign-off | [app/page.tsx](app/page.tsx) |
| Signup / login / 404 | Lockup in `text-muted`, also the way back to the landing page | |
| Dashboard | Lockup at the foot only — the header carries the *shop's* name | [app/dashboard/page.tsx](app/dashboard/page.tsx) |
| Public page | The badge, in the artist's palette | [components/brand/PoweredBadge.tsx](components/brand/PoweredBadge.tsx) |
| Artist share card | Mark + name at footnote weight, below their photo and name | [app/[handle]/opengraph-image.tsx](app/%5Bhandle%5D/opengraph-image.tsx) |
| Product share card | Mark leads — there is no work to show yet | [app/opengraph-image.tsx](app/opengraph-image.tsx) |
| Favicon / home screen | Solid mark knocked out of violet | [app/icon.tsx](app/icon.tsx) |
| Email | Light ground, inline SVG, violet darkened for paper | [lib/email/brand.ts](lib/email/brand.ts) |
| Tab titles | `%s — book-me`, except client-facing pages, which use `absolute` | [app/layout.tsx](app/layout.tsx) |

**Deliberately unbranded:** the client-facing booking and manage-booking screens. A
client booking a tattoo is the artist's customer, not ours — our name appears once, in
the badge, and never in the tab title of a page an artist sends to a client.

---

## 7. Open

- The name itself (PLAN §11). The mark is independent of it.
- A light-ground variant of the product UI. Only email flips today, and it flips by hand.
- The badge is currently text plus mark. A stub-shaped badge — notches cut into the pill
  itself — was drawn and held back: it competes with `corners: sharp` themes.
