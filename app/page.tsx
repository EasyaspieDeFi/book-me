import type { Metadata } from "next";
import Link from "next/link";

/**
 * The landing page.
 *
 * This is not decoration: every public bio page carries a "Booked with book-me"
 * badge pointing here, and artists finding the product by tapping that badge on
 * a peer's page is the growth loop. Whoever lands here has just seen a real
 * artist's page, so the job is to get them to signup with as little between as
 * possible.
 */

export const metadata: Metadata = {
  title: "book-me — booking and deposits for tattoo artists, hair stylists and nail techs",
  description:
    "One link for your Instagram bio. Show your work, take bookings, and collect deposits so people actually show up.",
};

const POINTS = [
  {
    title: "Your work first",
    body: "A portfolio and a service menu on one fast page, built for the Instagram in-app browser.",
  },
  {
    title: "Deposits that hold the slot",
    body: "Cash App, Venmo or Zelle — no card processing to sign up for, no waiting on approval.",
  },
  {
    title: "Instant book or inquiry",
    body: "Flash and cuts book themselves. Custom pieces and colour corrections start a conversation.",
  },
  {
    title: "Fewer no-shows",
    body: "Clients confirm, reschedule and cancel themselves. You stop running your calendar out of your DMs.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-16 pt-16">
      <p className="text-[11px] uppercase tracking-eyebrow text-faint">book-me</p>

      <h1 className="mt-4 font-display text-[42px] leading-[1.05] tracking-tight">
        One link in your bio that actually takes bookings.
      </h1>

      <p className="mt-5 text-[16px] leading-relaxed text-muted">
        For tattoo artists, hair stylists and nail techs. Show your work, take a deposit, and stop
        chasing people in DMs.
      </p>

      <div className="mt-8 flex flex-col gap-2.5">
        <Link
          href="/signup"
          className="flex h-12 items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink transition-opacity duration-200 ease-out active:opacity-85"
        >
          Start your page — free
        </Link>
        <Link
          href="/login"
          className="flex h-12 items-center justify-center rounded-full border border-line text-[15px] font-medium transition-colors duration-200 ease-out active:border-muted"
        >
          Sign in
        </Link>
      </div>

      <ul className="mt-14 space-y-8">
        {POINTS.map((point) => (
          <li key={point.title}>
            <h2 className="text-[17px] font-medium tracking-tight">{point.title}</h2>
            <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{point.body}</p>
          </li>
        ))}
      </ul>

      <section className="mt-14 rounded-2xl border border-line p-5">
        <h2 className="text-[15px] font-medium">What it costs</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">
          Free to start: your page, your services, unlimited bookings, and deposits paid straight to
          your own Cash App or Venmo. We don&rsquo;t touch the money.
        </p>
      </section>

      <div className="mt-10">
        <Link
          href="/signup"
          className="flex h-12 items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink transition-opacity duration-200 ease-out active:opacity-85"
        >
          Start your page
        </Link>
      </div>

      <footer className="mt-14 text-center text-[12px] text-faint">
        Takes about a minute. No card, no password.
      </footer>
    </main>
  );
}
