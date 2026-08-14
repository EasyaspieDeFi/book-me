"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Wordmark } from "@/components/brand/Wordmark";

/**
 * The error boundary for everything under the root layout.
 *
 * Without this, an unhandled error in any server component renders Next's own
 * error screen — a stack trace in development, a bare unstyled "Application
 * error" in production. The person seeing it is usually a client who tapped an
 * artist's link from an Instagram bio, and what they conclude is that the
 * artist's booking page is broken.
 *
 * So this says as little as possible about us and as much as possible about
 * what they can do next. The reset button is not decoration: most failures here
 * are a dropped database connection or a cold start, and retrying genuinely
 * works.
 *
 * Deliberately NOT themed with the artist's colours. Theme data comes from the
 * page that just failed to load, so reaching for it here is how an error
 * boundary throws inside its own render.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The digest is the only handle on the real error: Next strips messages in
    // production and logs the full trace server-side under this id.
    console.error("[error boundary]", error.digest ?? "", error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 pb-16">
      <Wordmark className="mb-9 text-muted" />

      <p className="text-[11px] uppercase tracking-eyebrow text-faint">Something broke</p>

      <h1 className="mt-4 font-display text-[34px] leading-tight tracking-tight">
        That didn&rsquo;t load.
      </h1>

      <p className="mt-3 text-[15px] leading-relaxed text-muted">
        This one is on us, not you. Trying again usually works — nothing you were doing has been
        lost.
      </p>

      <div className="mt-8 flex flex-col gap-2.5">
        <button
          type="button"
          onClick={reset}
          className="flex h-12 items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink transition-opacity duration-200 ease-out active:opacity-85"
        >
          Try again
        </button>
        <Link
          href="/"
          className="flex h-12 items-center justify-center rounded-full border border-line text-[15px] font-medium transition-colors duration-200 ease-out active:border-muted"
        >
          Go home
        </Link>
      </div>

      {error.digest && (
        // Shown so a client can quote it in a message to the artist, who can
        // quote it to us. Useless to anyone else, and reveals nothing.
        <p className="mt-8 text-center text-[12px] text-faint">Reference: {error.digest}</p>
      )}
    </main>
  );
}
