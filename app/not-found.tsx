import Link from "next/link";
import { Wordmark } from "@/components/brand/Wordmark";
import { BRAND } from "@/lib/brand";

/**
 * A mistyped handle is the most likely way to land here, and the person doing
 * it was trying to book someone. Give them a way forward rather than a dead
 * end — and since they were already looking for an artist's page, the signup
 * offer is worth making.
 */
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 pb-16">
      <Wordmark className="mb-9 text-muted" />

      <p className="text-[11px] uppercase tracking-eyebrow text-faint">Not found</p>

      <h1 className="mt-4 font-display text-[34px] leading-tight tracking-tight">
        That page isn&rsquo;t here.
      </h1>

      <p className="mt-3 text-[15px] leading-relaxed text-muted">
        The link may be wrong, or the artist may have taken their page down.
      </p>

      <div className="mt-8 flex flex-col gap-2.5">
        <Link
          href="/"
          className="flex h-12 items-center justify-center rounded-full border border-line text-[15px] font-medium transition-colors duration-200 ease-out active:border-muted"
        >
          What is {BRAND.name}?
        </Link>
        <Link
          href="/signup"
          className="flex h-12 items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink transition-opacity duration-200 ease-out active:opacity-85"
        >
          Start your own page
        </Link>
      </div>
    </main>
  );
}
