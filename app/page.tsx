import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { PhonePreview } from "@/components/marketing/PhonePreview";
import { Mark } from "@/components/brand/Mark";
import { Wordmark } from "@/components/brand/Wordmark";
import { BRAND } from "@/lib/brand";
import { TRADES, TRADE_ORDER } from "@/lib/trades";

/**
 * The landing page.
 *
 * This is not decoration: every public bio page carries a "Booked with book-me"
 * badge pointing here, and artists finding the product by tapping that badge on
 * a peer's page is the growth loop. Whoever lands here has just seen a real
 * artist's page, so the job is to show the product itself and get out of the
 * way — hence the phone preview above the fold rather than a paragraph about it.
 */

export const metadata: Metadata = {
  // Absolute, because the root layout's template would otherwise append the
  // name to a title that already opens with it.
  title: {
    absolute: "book-me — booking and deposits for tattoo artists, hair stylists and nail techs",
  },
  description:
    "One link for your Instagram bio. Show your work, take bookings, and collect deposits so people actually show up.",
};

const TRADE_PHOTOS: Record<string, string> = {
  TATTOO: "/stock/tattoo/2.jpg",
  HAIR: "/stock/hair/1.jpg",
  NAILS: "/stock/nails/1.jpg",
};

const STEPS = [
  {
    n: "01",
    title: "Make your page",
    body: "Pick your trade and a handle. Your services and opening hours arrive already filled in — starting points to edit, not rules.",
    image: "/stock/scene/2-wide.jpg",
  },
  {
    n: "02",
    title: "Add your work",
    body: "Upload straight from your camera roll. Photos are resized so the page stays fast, and the location data your phone attaches gets stripped.",
    image: "/stock/nails/2.jpg",
  },
  {
    n: "03",
    title: "Put it in your bio",
    body: "Clients pick a time, send a deposit to your own Cash App or Venmo, and get a link to reschedule without messaging you.",
    image: "/stock/scene/1-wide.jpg",
  },
];

export default function Home() {
  return (
    <main className="min-h-dvh">
      <nav className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <Wordmark href={null} />
        <Link
          href="/login"
          className="text-[13px] text-muted transition-colors duration-200 ease-out hover:text-ink"
        >
          Sign in
        </Link>
      </nav>

      {/* ---------------------------------------------------------------- */}
      <section className="mx-auto max-w-5xl px-5 pt-8 md:pt-16">
        <div className="grid items-center gap-12 md:grid-cols-2 md:gap-10">
          <div className="rise">
            <p className="text-micro uppercase tracking-eyebrow text-accent">
              For {TRADE_ORDER.map((t) => TRADES[t].plural).join(" · ")}
            </p>

            <h1 className="mt-5 font-display text-display">
              One link in your bio that actually takes bookings.
            </h1>

            <p className="mt-5 max-w-[38ch] text-[17px] leading-relaxed text-muted">
              Show your work, hold the slot with a deposit, and stop running your calendar out of
              your DMs.
            </p>

            <div className="mt-8 flex flex-col gap-2.5 sm:flex-row">
              <Link
                href="/signup"
                className="flex h-12 items-center justify-center rounded-full bg-accent px-7 text-[15px] font-medium text-accent-ink shadow-lift transition-transform duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0"
              >
                Start your page — free
              </Link>
              <Link
                href="/@lucyink"
                className="flex h-12 items-center justify-center rounded-full border border-line px-7 text-[15px] font-medium transition-colors duration-200 ease-out hover:border-line-strong"
              >
                See a live page
              </Link>
            </div>

            <p className="mt-4 text-small text-faint">
              About a minute to set up. No card, no password required.
            </p>
          </div>

          <div className="rise rise-2">
            <PhonePreview
              photo="/stock/tattoo/1.jpg"
              name="Lucy Ink"
              tagline="Fine-line · Portland"
              grid={["/stock/tattoo/3.jpg", "/stock/tattoo/4.jpg", "/stock/tattoo/5.jpg"]}
            />
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="mx-auto mt-24 max-w-5xl px-5">
        <div className="grid gap-3 sm:grid-cols-3">
          {TRADE_ORDER.map((trade) => (
            <div
              key={trade}
              className="group relative aspect-[5/4] overflow-hidden rounded-card sm:aspect-[4/5]"
            >
              <Image
                src={TRADE_PHOTOS[trade]}
                alt=""
                fill
                sizes="(max-width: 640px) 100vw, 33vw"
                className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
              />
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/20 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-4">
                <p className="font-display text-[22px] leading-tight">{TRADES[trade].label}s</p>
                <p className="mt-1 text-small text-muted">{TRADES[trade].hint}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="mx-auto mt-28 max-w-3xl px-5">
        <h2 className="font-display text-title">How it works</h2>

        <ol className="mt-10 flex flex-col gap-14">
          {STEPS.map((step) => (
            <li key={step.n} className="grid items-center gap-6 sm:grid-cols-[1fr_1.1fr]">
              <div>
                <span className="tabular text-micro tracking-eyebrow text-accent">{step.n}</span>
                <h3 className="mt-2.5 font-display text-[24px] leading-tight">{step.title}</h3>
                <p className="mt-3 text-body leading-relaxed text-muted">{step.body}</p>
              </div>
              <div className="relative aspect-[3/2] overflow-hidden rounded-card">
                <Image
                  src={step.image}
                  alt=""
                  fill
                  sizes="(max-width: 640px) 100vw, 50vw"
                  className="object-cover"
                />
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="mx-auto mt-28 max-w-3xl px-5">
        <div className="rounded-card border border-line bg-surface/50 p-7 sm:p-10">
          <h2 className="font-display text-title">The money goes straight to you.</h2>
          <p className="mt-4 text-body leading-relaxed text-muted">
            Your client taps <span className="text-ink">Cash App</span> or{" "}
            <span className="text-ink">Venmo</span> and pays you directly, with the amount and a
            note already filled in. There&rsquo;s no payment company to apply to, no approval to
            wait on, and nothing held for a week. We never touch it.
          </p>

          <div className="mt-6 border-l-2 border-accent pl-4">
            <p className="text-[13.5px] leading-relaxed text-muted">
              <span className="text-ink">Being straight about how this works:</span> nobody can
              automatically verify a Cash App or Venmo transfer. So a booking sits as{" "}
              <em>awaiting deposit</em> until you tap <em>I received it</em>. That&rsquo;s
              deliberate — fake payment screenshots are common, and a system that just believed the
              client would be worse than useless.
            </p>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="mx-auto mt-28 max-w-3xl px-5 text-center">
        <h2 className="font-display text-title">Free while we&rsquo;re testing.</h2>
        <p className="mx-auto mt-4 max-w-[46ch] text-body leading-relaxed text-muted">
          Deposits go straight to your own account either way — there is no cut and no card on
          file. What we want is a handful of artists using it for real bookings and telling us
          where it&rsquo;s annoying.
        </p>

        <Link
          href="/signup"
          className="mt-9 inline-flex h-12 items-center justify-center rounded-full bg-accent px-8 text-[15px] font-medium text-accent-ink shadow-lift transition-transform duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0"
        >
          Start your page
        </Link>
      </section>

      <footer className="mx-auto mt-28 max-w-5xl px-5 pb-14">
        {/* The sign-off. The tagline is set in the display serif and stated
            once, at the end — it is a summary of the page above it, not a
            slogan the page has to open by proving. */}
        <p className="flex items-center justify-center gap-2.5 font-display text-[22px] italic text-muted">
          <Mark size={18} className="not-italic text-accent" />
          {BRAND.tagline}
        </p>

        <div className="mt-12 flex flex-col gap-3 border-t border-line pt-6 text-small text-faint sm:flex-row sm:items-center sm:justify-between">
          <span>
            {BRAND.name} — booking and deposits for{" "}
            {TRADE_ORDER.map((t) => TRADES[t].plural).join(", ")}.
          </span>
          <Link href="/login" className="transition-colors duration-200 hover:text-muted">
            Sign in
          </Link>
        </div>
      </footer>
    </main>
  );
}
